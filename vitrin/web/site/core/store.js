// Cihazda (yalnızca bu tarayıcıda) saklanan ayarlar, izleme geçmişi ve favoriler.
import { signature } from './dedupe.js';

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
  };
}
