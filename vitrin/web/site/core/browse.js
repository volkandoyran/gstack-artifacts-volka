// Arama denetleyicisi: tüm kaynaklarda arar; sonuçları birleştirir, süzer, sıralar.
// Arayüzden bağımsızdır (Node'da test edilebilir); değişiklikleri onChange ile bildirir.
// Swift çekirdeğindeki BrowseModel ile aynı kurallar:
// - kaynak başına en fazla 2 eşzamanlı istek, kısa süreli önbellek (scheduler.js)
// - yeni arama başlayınca eski aramanın istekleri iptal edilir
// - sonuç vermeyen ya da hata veren kaynak-sorgu çifti sonraki sayfalarda tekrar sorulmaz
// - kaynak başına süre / sonuç / hata ölçülür (Ayarlar > Kaynak durumu)
import { CATEGORIES, bilingual } from './catalog.js';
import { DuplicateFilter } from './dedupe.js';
import { isAllowed, isAnimated, isGay, sanitize } from './safety.js';
import { planJobs, interleave, sortVideos, preferWith } from './planner.js';
import { describeError, RelayNeededError, TimeoutError } from './net.js';
import { runJobs, jobKey, SearchCache } from './scheduler.js';

const MAX_EMPTY_PAGES = 3;
/** Ana sayfada üstte gösterilen bu kadar video "gösterildi" sayılır; sonraki açılışta arkaya alınır. */
export const HOME_SHOWN_TOP = 12;
/** Tek bir isteğin en uzun süresi. Engelli bir site bağlantıyı asılı bırakırsa arama onu beklemez. */
export const REQUEST_TIMEOUT_MS = 12000;

export function createBrowser({ net, store, getProviders, onChange = () => {}, cache = new SearchCache(), requestTimeoutMs = REQUEST_TIMEOUT_MS,
  random = Math.random }) {
  const state = {
    selected: new Set(), freeText: '', combine: 'all', sort: 'relevance',
    videos: [], failures: {}, loading: false, hiddenDuplicates: 0, hiddenWatched: 0,
    alternates: new Map(), skippedForRelay: [],
    /** kaynak adı -> { ms, count, error, cached, at } (bu aramanın tüm sayfaları boyunca) */
    sources: {},
    /** Yanıtı hâlâ beklenen kaynakların adları (canlı) */
    pending: [],
  };
  let page = 1, canLoadMore = true, seen = new Set(), generation = 0, emptyStreak = 0;
  let exhausted = new Set();          // jobKey -> artık sorulmayacak
  let strikes = new Map();            // jobKey -> art arda yeni video getirmeyen sayfa sayısı
  let dedupe = new DuplicateFilter(1);
  let controller = null;
  // Ana sayfa (arama ve kategori yokken) her açılışta tazelenir:
  // - kaynaklardan "en çok izlenen" yerine en yeni videolar istenir (popüler listeler günlerce aynı kalır)
  // - karışık sıra her yenilemede farklı bir kaynakla başlar
  // - önceki açılışlarda üstte gösterilen ve izlenen videolar arkaya alınır (silinmez)
  let rotation = 0, shownBefore = new Set();
  const isHome = () => state.selected.size === 0 && !state.freeText.trim();

  function freeTerms() {
    const text = state.freeText.trim();
    if (!text) return { en: [], tr: [] };
    const t = bilingual(text);
    return { en: sanitize(t.en), tr: sanitize(t.tr) };
  }

  /**
   * Sağlayıcıya verilen ağ nesnesi: aramanın iptal sinyalini iletir ve her isteğe süre sınırı koyar.
   */
  function scopedNet(signal) {
    const scoped = Object.create(net);
    scoped.text = (url, options = {}) => {
      const ctrl = new AbortController();
      let timedOut = false;
      const timer = setTimeout(() => { timedOut = true; ctrl.abort(); }, requestTimeoutMs);
      const forward = () => ctrl.abort();
      if (signal.aborted) ctrl.abort(); else signal.addEventListener('abort', forward, { once: true });
      return net.text(url, { ...options, signal: ctrl.signal })
        .catch((e) => { throw timedOut ? new TimeoutError(new URL(url).host) : e; })
        .finally(() => { clearTimeout(timer); signal.removeEventListener('abort', forward); });
    };
    scoped.json = async (url, options) => JSON.parse(await scoped.text(url, options));
    return scoped;
  }

  async function load(gen) {
    state.loading = true; onChange();
    const settings = store.settings;
    const all = getProviders().filter((p) => !settings.disabled.includes(p.id));
    // Aracı gerektiren kaynaklar aracı yoksa hata vermeden atlanır.
    const usable = all.filter((p) => !p.relayForSearch || net.hasRelay);
    state.skippedForRelay = all.filter((p) => !usable.includes(p)).map((p) => p.name);

    const home = isHome();
    const jobs = planJobs({
      providers: usable,
      selected: CATEGORIES.filter((c) => state.selected.has(c.id)),
      // "İlgili" sıralaması aramasız bir anlam taşımaz: ana sayfa en yenilerden beslenir.
      free: freeTerms(), combine: state.combine, sort: home && state.sort === 'relevance' ? 'newest' : state.sort, page,
    }).filter((job) => !exhausted.has(jobKey(job)));

    const signal = controller.signal;
    // Canlı durum: bir kaynağın tüm işleri bitince "bekleniyor" listesinden çıkar.
    const remaining = new Map();
    for (const job of jobs) remaining.set(job.provider.name, (remaining.get(job.provider.name) || 0) + 1);
    state.pending = [...remaining.keys()];
    onChange();
    const onResult = (i) => {
      const name = jobs[i].provider.name;
      remaining.set(name, remaining.get(name) - 1);
      if (remaining.get(name) <= 0 && gen === generation) { state.pending = state.pending.filter((n) => n !== name); onChange(); }
    };
    const results = await runJobs(jobs, { run: (job) => job.provider.search(job.query, scopedNet(signal)), cache, signal, onResult });
    if (gen !== generation) return;   // bu arada yeni arama başlamış (istekleri iptal edildi)
    state.pending = [];

    const errors = {};
    const sources = { ...state.sources };
    const buckets = results.map((r, i) => {
      const job = jobs[i];
      const name = job.provider.name;
      const s = sources[name] = { ...(sources[name] || { ms: 0, count: 0, error: null, cached: true }), at: Date.now() };
      // Sayılar arama boyunca toplanır; süre, ağdan gelen en yavaş yanıttır (önbellek süreyi değiştirmez).
      if (!r.cached) { s.ms = Math.max(s.ms, r.ms); s.cached = false; }
      s.count += r.videos.length;
      if (r.error && !(r.error instanceof RelayNeededError)) {
        s.error = errors[name] = describeError(r.error);
      }
      // Tükenen iş bir daha sorulmaz (yenilemede tekrar denenir): boş sayfa ya da hata hemen,
      // yalnızca başka sorguların zaten getirdiği videolar 2 sayfa üst üste gelirse tükenmiş sayılır.
      const key = jobKey(job);
      const hasNew = r.videos.some((v) => !seen.has(v.id));
      strikes.set(key, hasNew ? 0 : (strikes.get(key) || 0) + 1);
      if (r.error || !r.videos.length || strikes.get(key) >= 2) exhausted.add(key);
      return r.videos;
    });
    state.sources = sources;

    // 1) aynı kimlik  2) güvenlik  3) izlenenler  4) yinelenenler  5) sıralama
    // Ana sayfada karışık sıra her yenilemede farklı bir kaynakla başlar.
    const turned = home && buckets.length ? buckets.slice(rotation % buckets.length).concat(buckets.slice(0, rotation % buckets.length)) : buckets;
    const fresh = interleave(turned).filter((v) => !seen.has(v.id) && seen.add(v.id));
    let batch = fresh.filter((v) => isAllowed(v) && !isAnimated(v) && !isGay(v));
    if (settings.hideWatched) {
      const before = batch.length;
      batch = batch.filter((v) => !store.isWatched(v));
      state.hiddenWatched += before - batch.length;
    }
    batch = sortVideos(dedupe.admit(batch, preferWith(getProviders())), state.sort);
    if (home && state.sort === 'relevance') {
      // Daha önce üstte gösterilen ya da izlenen videolar arkaya (sıra korunarak); yeniler öne.
      const old = (v) => shownBefore.has(v.id) || store.isWatched(v);
      batch = batch.filter((v) => !old(v)).concat(batch.filter(old));
    }

    state.videos = state.videos.concat(batch);
    state.alternates = dedupe.alternates;
    state.hiddenDuplicates = dedupe.hiddenCount;
    Object.assign(state.failures, errors);
    canLoadMore = fresh.length > 0 && jobs.some((job) => !exhausted.has(jobKey(job)));

    // Sayfanın tamamı süzüldüyse kullanıcı kaydırmadan sonrakini getir.
    if (!batch.length && canLoadMore && emptyStreak < MAX_EMPTY_PAGES) {
      emptyStreak++; page++;
      return load(gen);
    }
    emptyStreak = 0;
    // İlk sayfa geldiğinde üstteki videolar "gösterildi" olarak kaydedilir (bir sonraki açılış için).
    if (home && page === 1 && state.videos.length) store.markShown?.(state.videos.slice(0, HOME_SHOWN_TOP).map((v) => v.id));
    state.loading = false; onChange();
  }

  return {
    state,
    get canLoadMore() { return canLoadMore; },
    refresh() {
      controller?.abort();
      controller = new AbortController();
      generation++; page = 1; seen = new Set(); canLoadMore = true; emptyStreak = 0; exhausted = new Set(); strikes = new Map();
      Object.assign(state, { videos: [], failures: {}, alternates: new Map(), hiddenDuplicates: 0, hiddenWatched: 0, sources: {} });
      dedupe = new DuplicateFilter(store.settings.dedupeLevel);
      // Her yenilemede farklı başlangıç kaynağı; önceki açılışlarda gösterilenlerin listesi o anki hâliyle
      // alınır (bu oturumda gösterilenler aynı oturumda arkaya atılmaz, liste yerinde kalır).
      rotation = Math.floor(random() * 1e6);
      shownBefore = new Set(store.shownHome || []);
      return load(generation);
    },
    loadMore() {
      if (!canLoadMore || state.loading) return Promise.resolve();
      page++;
      return load(generation);
    },
    /** Önbelleği boşaltıp baştan arar (kaynak durumu > yeniden dene). */
    reload() { cache.clear(); return this.refresh(); },
  };
}
