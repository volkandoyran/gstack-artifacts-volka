// Cihazda (yalnızca bu tarayıcıda) saklanan ayarlar, izleme geçmişi ve favoriler.
import { signature } from './dedupe.js';

// ---------------------------------------------------------------- yedek dosyası doğrulama
// Yedek dosyası kullanıcıdan gelir ve içeriği uygulamaya (ör. oynatıcı çerçevesinin adresi)
// girer: yalnızca bilinen alanlar, doğru türde ve sınırlı boyutta alınır; adresler yalnızca http(s).
const isStr = (x, max = 2000) => typeof x === 'string' && x.length <= max;
const httpURL = (x) => {
  if (!isStr(x) || !x) return null;
  try { const u = new URL(x); return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.href : null; } catch { return null; }
};
const count = (x, max) => (Number.isFinite(x) && x >= 0 && x <= max ? x : 0);

/** Yedekten gelen video kaydını temizler; geçersizse null. */
export function cleanVideo(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  if (!isStr(v.providerID, 100) || !/^[\w.:-]+$/.test(v.providerID) || !isStr(v.remoteID, 300) || !v.remoteID || !isStr(v.title, 500)) return null;
  return {
    id: `${v.providerID}:${v.remoteID}`, providerID: v.providerID, remoteID: v.remoteID, title: v.title,
    thumbnail: httpURL(v.thumbnail), durationSec: Math.floor(count(v.durationSec, 1e6)), views: Math.floor(count(v.views, 1e13)),
    rating: count(v.rating, 100), addedAt: Number.isFinite(v.addedAt) ? v.addedAt : null,
    tags: Array.isArray(v.tags) ? v.tags.filter((t) => isStr(t, 80)).slice(0, 40) : [],
    embedURL: httpURL(v.embedURL), pageURL: httpURL(v.pageURL),
    maxHeight: Number.isInteger(v.maxHeight) && v.maxHeight > 0 && v.maxHeight <= 8640 ? v.maxHeight : null,
  };
}

function cleanSite(x) {
  if (!x || typeof x !== 'object') return null;
  const base = httpURL(x.baseURL);
  if (!base || !['tr', 'en'].includes(x.lang)) return null;
  const host = new URL(base).hostname.toLowerCase();
  return { id: `wp-${host}`, name: isStr(x.name, 60) && x.name.trim() ? x.name.trim() : host, baseURL: base.replace(/\/+$/, ''), lang: x.lang };
}

export function createStore(storage) {
  // Okunan değerler bellekte tutulur: her kart çiziminde (favori, ilerleme) localStorage'ı yeniden
  // ayrıştırmamak için. Yazınca güncellenir; başka sekmede değişirse 'storage' olayıyla boşaltılır.
  const memo = new Map();
  const read = (key, fallback) => {
    if (memo.has(key)) return memo.get(key);
    let value = fallback;
    try { const raw = storage.getItem(key); if (raw != null) value = JSON.parse(raw); } catch { /* bozuk kayıt */ }
    memo.set(key, value);
    return value;
  };
  const write = (key, value) => {
    memo.set(key, value);
    try { storage.setItem(key, JSON.stringify(value)); } catch { /* dolu / kapalı */ }
  };
  if (typeof addEventListener === 'function') addEventListener('storage', () => memo.clear());

  const DEFAULTS = { ageConfirmed: false, dedupeLevel: 1, hideWatched: false, disabled: [], customSites: [], relayURL: '', unguarded: [] };
  const HISTORY_LIMIT = 4000, FAVORITE_LIMIT = 500, RECENT_LIMIT = 60, SEARCH_LIMIT = 8;

  let history = read('vitrin.history', []);
  let historySet = new Set(history);
  const keysFor = (v) => {
    const sig = signature(v.title, v.durationSec);
    return sig.tokens.size >= 2 ? [`id:${v.id}`, `sig:${sig.historyKey}`] : [`id:${v.id}`];
  };

  return {
    get settings() { return { ...DEFAULTS, ...read('vitrin.settings', {}) }; },
    update(patch) { write('vitrin.settings', { ...this.settings, ...patch }); },

    // İzleme geçmişi: aynı video başka siteden gelse de tanınır.
    markWatched(v) {
      for (const k of keysFor(v)) if (!historySet.has(k)) { historySet.add(k); history.push(k); }
      if (history.length > HISTORY_LIMIT) { history = history.slice(-HISTORY_LIMIT); historySet = new Set(history); }
      write('vitrin.history', history);
    },
    isWatched(v) { return keysFor(v).some((k) => historySet.has(k)); },
    get watchedCount() { return history.filter((k) => k.startsWith('id:')).length; },
    clearHistory() { history = []; historySet = new Set(); write('vitrin.history', []); write('vitrin.recent', []); },
    /** Temizlemeden önce alınır; "Geri al" ile aynen geri yüklenir. */
    historySnapshot() { return { history: history.slice(), recent: this.recent.slice() }; },
    restoreHistory(snap) {
      history = snap.history.slice(-HISTORY_LIMIT); historySet = new Set(history);
      write('vitrin.history', history); write('vitrin.recent', snap.recent.slice(0, RECENT_LIMIT));
    },

    // Son izlenenler ve kaldığı yer (Swift: RecentStore ile aynı kurallar)
    get recent() { return read('vitrin.recent', []); },
    /** Oynatma konumunu kaydeder; video listenin başına geçer. */
    saveProgress(v, position = 0, duration = 0) {
      const list = this.recent.filter((e) => e.video.id !== v.id);
      list.unshift({ video: v, position: Math.max(0, Math.floor(position)), duration: Math.max(0, Math.floor(duration || v.durationSec || 0)), at: Date.now() });
      write('vitrin.recent', list.slice(0, RECENT_LIMIT));
    },
    /** Kaldığı yer (saniye): yalnızca anlamlıysa (10 sn'den sonra, bitmeden 30 sn önce). */
    resumePosition(v) {
      const e = this.recent.find((x) => x.video.id === v.id);
      if (!e || e.position < 10) return 0;
      if (e.duration > 0 && e.position > e.duration - 30) return 0;
      return e.position;
    },
    /** 0...1 arası ilerleme (bilinmiyorsa 0). */
    progress(v) {
      const e = this.recent.find((x) => x.video.id === v.id);
      return e && e.duration > 0 ? Math.min(1, e.position / e.duration) : 0;
    },

    // Son aramalar (en yeni başta, büyük/küçük harf duyarsız tekil)
    get searches() { return read('vitrin.searches', []); },
    addSearch(text) {
      const t = String(text || '').trim().slice(0, 80);
      if (!t) return;
      const list = this.searches.filter((x) => x.toLocaleLowerCase('tr') !== t.toLocaleLowerCase('tr'));
      write('vitrin.searches', [t].concat(list).slice(0, SEARCH_LIMIT));
    },
    clearSearches() { write('vitrin.searches', []); },

    // Favoriler: videonun kendisi saklanır (liste çevrimdışı da görünsün diye).
    get favorites() { return read('vitrin.favorites', []); },
    isFavorite(v) { return this.favorites.some((f) => f.id === v.id); },
    toggleFavorite(v) {
      const list = this.favorites.slice();
      const i = list.findIndex((f) => f.id === v.id);
      if (i >= 0) list.splice(i, 1); else list.unshift(v);
      write('vitrin.favorites', list.slice(0, FAVORITE_LIMIT));
      return i < 0;
    },

    // ---------------------------------------------------------------- yedekleme
    // iOS, uzun süre açılmayan ana ekran uygulamalarının verisini silebilir: favoriler, geçmiş,
    // aramalar ve ayarlar tek bir JSON dosyasına yedeklenip geri yüklenebilir.
    exportData() {
      const { ageConfirmed, ...settings } = this.settings;
      void ageConfirmed;   // yaş onayı yedeğe girmez: her cihazda ayrıca onaylanır
      return { app: 'vitrin', version: 1, exportedAt: new Date().toISOString(),
        settings, favorites: this.favorites, recent: this.recent, history: history.slice(), searches: this.searches };
    },

    /** Yedeği mevcut verilerle birleştirir (listeler birleşir, ayarlar yedektekiyle değişir). Geçersizse hata fırlatır. */
    importData(data) {
      if (!data || typeof data !== 'object' || data.app !== 'vitrin' || data.version !== 1) throw new Error('Bu dosya bir Vitrin yedeği değil.');
      const arr = (x) => (Array.isArray(x) ? x : []);
      const added = { favorites: 0, recent: 0, history: 0, searches: 0 };

      const favs = this.favorites.slice();
      const favIds = new Set(favs.map((f) => f.id));
      for (const v of arr(data.favorites).slice(0, FAVORITE_LIMIT).map(cleanVideo)) {
        if (v && !favIds.has(v.id)) { favs.push(v); favIds.add(v.id); added.favorites++; }
      }
      write('vitrin.favorites', favs.slice(0, FAVORITE_LIMIT));

      const recent = this.recent.slice();
      const recentIds = new Set(recent.map((e) => e.video.id));
      for (const e of arr(data.recent).slice(0, RECENT_LIMIT)) {
        const v = e && cleanVideo(e.video);
        if (!v || recentIds.has(v.id)) continue;
        recent.push({ video: v, position: Math.floor(count(e.position, 1e6)), duration: Math.floor(count(e.duration, 1e6)), at: count(e.at, 1e14) });
        recentIds.add(v.id); added.recent++;
      }
      recent.sort((a, b) => b.at - a.at);
      write('vitrin.recent', recent.slice(0, RECENT_LIMIT));

      for (const k of arr(data.history).slice(-HISTORY_LIMIT)) {
        if (isStr(k, 600) && /^(id|sig):/.test(k) && !historySet.has(k)) { historySet.add(k); history.push(k); if (k.startsWith('id:')) added.history++; }
      }
      history = history.slice(-HISTORY_LIMIT); historySet = new Set(history);
      write('vitrin.history', history);

      const searches = this.searches.slice();
      for (const t of arr(data.searches)) {
        if (isStr(t, 80) && t.trim() && !searches.some((x) => x.toLocaleLowerCase('tr') === t.toLocaleLowerCase('tr'))) { searches.push(t.trim()); added.searches++; }
      }
      write('vitrin.searches', searches.slice(0, SEARCH_LIMIT));

      const st = data.settings && typeof data.settings === 'object' ? data.settings : {};
      const strings = (x, max) => arr(x).filter((y) => isStr(y, 100)).slice(0, max);
      const patch = {};
      if ([0, 1, 2].includes(st.dedupeLevel)) patch.dedupeLevel = st.dedupeLevel;
      if (typeof st.hideWatched === 'boolean') patch.hideWatched = st.hideWatched;
      if (Array.isArray(st.disabled)) patch.disabled = strings(st.disabled, 100);
      if (Array.isArray(st.unguarded)) patch.unguarded = strings(st.unguarded, 100);
      if (Array.isArray(st.customSites)) {
        const sites = new Map();
        for (const site of st.customSites.slice(0, 50).map(cleanSite)) if (site) sites.set(site.id, site);
        patch.customSites = [...sites.values()];
      }
      if (st.relayURL === '' || httpURL(st.relayURL)?.startsWith('https://')) patch.relayURL = st.relayURL;
      this.update(patch);
      return added;
    },
  };
}
