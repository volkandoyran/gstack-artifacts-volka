// Vitrin · iPhone (Scriptable). OTOMATİK ÜRETİLDİ: elle düzenleme, `node vitrin/scriptable/paketle.mjs` ile üret.
// Kurulum: vitrin/scriptable/YEREL-IPHONE.md
// icon-color: red; icon-glyph: play-circle;
// ── Scriptable ortamı için tamamlayıcılar ───────────────────────────────────────────────────
// Scriptable, JavaScriptCore'da çalışır: tarayıcıdaki URL, URLSearchParams, setTimeout,
// AbortController ve performance yoktur. Web çekirdeğinin (vitrin/web/site/core) kullandığı kadarı
// burada tanımlanır; ortamda zaten varsa dokunulmaz.

if (typeof globalThis.URLSearchParams !== 'function') {
  const coz = (s) => { try { return decodeURIComponent(String(s).replace(/\+/g, ' ')); } catch (e) { return String(s); } };
  const kodla = (s) => encodeURIComponent(String(s)).replace(/%20/g, '+').replace(/[!'()~]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  globalThis.URLSearchParams = class URLSearchParams {
    constructor(giris = '') {
      this._l = [];
      if (typeof giris === 'string') {
        giris.replace(/^\?/, '').split('&').filter(Boolean).forEach((p) => {
          const i = p.indexOf('=');
          this._l.push(i < 0 ? [coz(p), ''] : [coz(p.slice(0, i)), coz(p.slice(i + 1))]);
        });
      } else if (giris && typeof giris[Symbol.iterator] === 'function') {
        for (const [a, b] of giris) this._l.push([String(a), String(b)]);
      } else if (giris && typeof giris === 'object') {
        for (const a of Object.keys(giris)) this._l.push([a, String(giris[a])]);
      }
    }
    get(a) { const x = this._l.find(([b]) => b === a); return x ? x[1] : null; }
    getAll(a) { return this._l.filter(([b]) => b === a).map(([, v]) => v); }
    has(a) { return this._l.some(([b]) => b === a); }
    append(a, v) { this._l.push([String(a), String(v)]); }
    set(a, v) {
      const i = this._l.findIndex(([b]) => b === a);
      if (i < 0) { this._l.push([String(a), String(v)]); return; }
      this._l[i] = [String(a), String(v)];
      this._l = this._l.filter(([b], j) => b !== a || j === i);
    }
    delete(a) { this._l = this._l.filter(([b]) => b !== a); }
    forEach(f) { this._l.forEach(([a, v]) => f(v, a, this)); }
    entries() { return this._l.map((x) => [...x])[Symbol.iterator](); }
    [Symbol.iterator]() { return this.entries(); }
    toString() { return this._l.map(([a, v]) => `${kodla(a)}=${kodla(v)}`).join('&'); }
  };
}

if (typeof globalThis.URL !== 'function') {
  const VARSAYILAN_PORT = { 'http:': '80', 'https:': '443' };
  const AYIR = /^([a-z][a-z0-9+.-]*:)(?:\/\/(?:([^:@/?#]*)(?::([^@/?#]*))?@)?([^/?#]*))?([^?#]*)(\?[^#]*)?(#.*)?$/i;
  const temizYol = (yol) => {
    const cikti = [];
    for (const parca of yol.split('/')) {
      if (parca === '..') { if (cikti.length > 1) cikti.pop(); } else if (parca !== '.') cikti.push(parca);
    }
    let s = cikti.join('/');
    if (/\/\.\.?$/.test(yol)) s += '/';
    return s.startsWith('/') ? s : `/${s}`;
  };
  globalThis.URL = class URL {
    constructor(adres, taban) {
      let s = String(adres).trim();
      if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) {
        if (taban === undefined) throw new TypeError(`Geçersiz adres: ${s}`);
        const t = new URL(taban);
        if (s.startsWith('//')) s = t.protocol + s;
        else if (s.startsWith('/')) s = `${t.protocol}//${t.host}${s}`;
        else if (s.startsWith('?')) s = `${t.protocol}//${t.host}${t.pathname}${s}`;
        else if (s.startsWith('#')) s = `${t.protocol}//${t.host}${t.pathname}${t.search}${s}`;
        else s = `${t.protocol}//${t.host}${t.pathname.replace(/[^/]*$/, '')}${s}`;
      }
      const m = AYIR.exec(s);
      if (!m || (m[4] === undefined && /^https?:$/i.test(m[1]))) throw new TypeError(`Geçersiz adres: ${s}`);
      this._protocol = m[1].toLowerCase();
      this.username = m[2] ? decodeURIComponent(m[2]) : '';
      this.password = m[3] ? decodeURIComponent(m[3]) : '';
      const host = (m[4] || '').toLowerCase();
      const pm = /^(.*?)(?::(\d+))?$/.exec(host);
      this.hostname = pm[1];
      this._port = pm[2] && pm[2] !== VARSAYILAN_PORT[this._protocol] ? pm[2] : '';
      this.pathname = m[4] !== undefined ? temizYol(m[5] || '/') : (m[5] || '');
      this.searchParams = new URLSearchParams(m[6] || '');
      this._ham = m[6] && m[6].length > 1 ? m[6] : '';
      this.hash = m[7] && m[7].length > 1 ? m[7] : '';
      if (/^https?:$/.test(this._protocol) && !this.hostname) throw new TypeError(`Geçersiz adres: ${s}`);
    }
    get protocol() { return this._protocol; }
    set protocol(p) { const y = String(p).toLowerCase().replace(/:?$/, ':'); if (this._port === VARSAYILAN_PORT[y]) this._port = ''; this._protocol = y; }
    get port() { return this._port; }
    get host() { return this.hostname + (this._port ? `:${this._port}` : ''); }
    get origin() { return `${this._protocol}//${this.host}`; }
    get search() {
      const q = this.searchParams.toString();
      // Değiştirilmemişse adresteki sorgu olduğu gibi korunur (kodlamayı bozmamak için)
      if (this._ham && new URLSearchParams(this._ham).toString() === q) return this._ham;
      return q ? `?${q}` : '';
    }
    get href() {
      const yetki = this.username ? `${encodeURIComponent(this.username)}${this.password ? `:${encodeURIComponent(this.password)}` : ''}@` : '';
      return `${this._protocol}//${yetki}${this.host}${this.pathname}${this.search}${this.hash}`;
    }
    toString() { return this.href; }
    toJSON() { return this.href; }
  };
}

if (typeof globalThis.setTimeout !== 'function') {
  globalThis.setTimeout = (f, ms = 0, ...a) => Timer.schedule(Math.max(0, ms), false, () => f(...a));
  globalThis.clearTimeout = (t) => { if (t && typeof t.invalidate === 'function') t.invalidate(); };
}

if (typeof globalThis.performance === 'undefined') globalThis.performance = { now: () => Date.now() };

if (typeof globalThis.AbortController !== 'function') {
  class AbortSignal {
    constructor() { this.aborted = false; this.reason = undefined; this._d = []; this.onabort = null; }
    addEventListener(tur, f) { if (tur === 'abort') this._d.push(f); }
    removeEventListener(tur, f) { this._d = this._d.filter((x) => x !== f); }
    throwIfAborted() { if (this.aborted) throw this.reason; }
  }
  globalThis.AbortSignal = AbortSignal;
  globalThis.AbortController = class AbortController {
    constructor() { this.signal = new AbortSignal(); }
    abort(reason) {
      const s = this.signal;
      if (s.aborted) return;
      s.aborted = true;
      s.reason = reason ?? Object.assign(new Error('İptal edildi'), { name: 'AbortError' });
      const dinleyenler = s._d.slice();
      s._d = [];
      for (const f of dinleyenler) { try { f({ type: 'abort' }); } catch (e) { /* yoksay */ } }
      if (typeof s.onabort === 'function') { try { s.onabort({ type: 'abort' }); } catch (e) { /* yoksay */ } }
    }
  };
}

// ── SHA-256 (JavaScriptCore'da WebCrypto yok): şifrenin özeti için ──────────────────────────
function sha256Hex(metin) {
  const K = [0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2];
  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  // UTF-8 baytları
  const b = [];
  for (const ch of String(metin)) {
    let c = ch.codePointAt(0);
    if (c < 0x80) b.push(c);
    else if (c < 0x800) b.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) b.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else b.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  const bitUzunluk = b.length * 8;
  b.push(0x80);
  while (b.length % 64 !== 56) b.push(0);
  for (let i = 7; i >= 0; i--) b.push(i >= 4 ? 0 : (bitUzunluk >>> (i * 8)) & 255);
  const r = (x, n) => (x >>> n) | (x << (32 - n));
  const W = new Array(64);
  for (let o = 0; o < b.length; o += 64) {
    for (let i = 0; i < 16; i++) W[i] = (b[o + i * 4] << 24) | (b[o + i * 4 + 1] << 16) | (b[o + i * 4 + 2] << 8) | b[o + i * 4 + 3];
    for (let i = 16; i < 64; i++) {
      const s0 = r(W[i - 15], 7) ^ r(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = r(W[i - 2], 17) ^ r(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) | 0;
    }
    let [a, bb, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (r(e, 6) ^ r(e, 11) ^ r(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + W[i]) | 0;
      const t2 = ((r(a, 2) ^ r(a, 13) ^ r(a, 22)) + ((a & bb) ^ (a & c) ^ (bb & c))) | 0;
      h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = bb; bb = a; a = (t1 + t2) | 0;
    }
    [a, bb, c, d, e, f, g, h].forEach((x, i) => { H[i] = (H[i] + x) | 0; });
  }
  return H.map((x) => (x >>> 0).toString(16).padStart(8, '0')).join('');
}

// ════ web/site/core/text.js ════
const { asciiFold, wordTokens, htmlDecode, stripTags, secondsFromClock, secondsFromLoose, countFromCompact, clock, compact, parseUTC } = (() => {
// Metin yardımcıları (Swift çekirdeğindeki TextUtil / Fmt ile aynı davranış).

const TR_MAP = { 'İ': 'i', 'I': 'i', 'ı': 'i', 'Ş': 's', 'ş': 's', 'Ğ': 'g', 'ğ': 'g', 'Ü': 'u', 'ü': 'u', 'Ö': 'o', 'ö': 'o', 'Ç': 'c', 'ç': 'c' };

/** Karşılaştırma için sadeleştirme: küçük harf, Türkçe karakterler ve aksanlar ASCII'ye. */
function asciiFold(s) {
  return String(s)
    .replace(/[İIıŞşĞğÜüÖöÇç]/g, (c) => TR_MAP[c])
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase();
}

/** Harf/rakam dışındaki her şeyi ayırıcı sayarak kelimelere böler. */
function wordTokens(s) {
  return String(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

const NAMED = { '&quot;': '"', '&apos;': "'", '&lt;': '<', '&gt;': '>', '&nbsp;': ' ', '&hellip;': '…', '&ndash;': '–', '&mdash;': '—', '&amp;': '&' };

function htmlDecode(s) {
  if (!String(s).includes('&')) return String(s);
  return String(s)
    .replace(/&#(x?)([0-9a-f]+);/gi, (m, hex, code) => {
      const n = parseInt(code, hex ? 16 : 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : m;
    })
    .replace(/&(quot|apos|lt|gt|nbsp|hellip|ndash|mdash|amp);/g, (m) => NAMED[m]);
}

function stripTags(s) {
  return htmlDecode(String(s).replace(/<[^>]+>/g, ' '));
}

/** "12:34" veya "1:02:03" -> saniye */
function secondsFromClock(s) {
  if (!s) return 0;
  return String(s).split(':').map((p) => parseInt(p, 10)).filter((n) => !Number.isNaN(n)).reduce((a, n) => a * 60 + n, 0);
}

/** "12 min", "1 h 5 min", "6min", "45 sec" -> saniye */
function secondsFromLoose(s) {
  let total = 0;
  for (const m of String(s).toLowerCase().matchAll(/(\d+)\s*(h|min|sec)/g)) {
    const n = parseInt(m[1], 10);
    total += m[2] === 'h' ? n * 3600 : m[2] === 'min' ? n * 60 : n;
  }
  return total;
}

/** "7M", "876.1k", "18,093" -> sayı */
function countFromCompact(s) {
  const m = /([\d.,]+)\s*([kKmMbB])?/.exec(String(s));
  if (!m) return 0;
  const suffix = (m[2] || '').toLowerCase();
  const num = suffix ? m[1].replace(',', '.') : m[1].replace(/[.,]/g, '');
  const v = parseFloat(num) || 0;
  return Math.trunc(v * ({ k: 1e3, m: 1e6, b: 1e9 }[suffix] || 1));
}

function clock(sec) {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** Türkçe kısa sayı: 800, 1,5 B, 90 B, 1,2 Mn, 3 Mr (Swift: Fmt.compact ile aynı). */
function compact(n) {
  const fmt = (x, unit) => {
    const s = x >= 100 ? String(Math.round(x)) : (Math.round(x * 10) / 10).toFixed(1).replace(/\.0$/, '').replace('.', ',');
    return `${s} ${unit}`;
  };
  if (n >= 1e9) return fmt(n / 1e9, 'Mr');
  if (n >= 1e6) return fmt(n / 1e6, 'Mn');
  if (n >= 1e3) return fmt(n / 1e3, 'B');
  return String(Math.max(0, Math.trunc(n || 0)));
}

/** "2026-11-13 22:22:15" ya da "2026-11-14T10:10:22" (UTC) -> ms */
function parseUTC(s) {
  if (!s) return null;
  const t = Date.parse(String(s).slice(0, 19).replace(' ', 'T') + 'Z');
  return Number.isNaN(t) ? null : t;
}

return { asciiFold, wordTokens, htmlDecode, stripTags, secondsFromClock, secondsFromLoose, countFromCompact, clock, compact, parseUTC };
})();

// ════ web/site/core/safety.js ════
const { isBlocked, isAllowed, sanitize, isGay, isAnimated } = (() => {
// Reşit olmayanları çağrıştıran (ve hayvan içeren) içerikleri her zaman eler.
// Ayarlardan kapatılamaz. Hem sonuçlara hem arama terimlerine uygulanır.

// Desenler ASCII'ye sadeleştirilmiş metne uygulanır (ç->c, ş->s, ı->i …).
const ALWAYS = [
  /\b(loli|lolicon|lolita|shota|shotacon|underage|under[- ]?age|preteen|pre[- ]teen|jailbait|toddler|child|children|kids?|minors?|little girl|young girl|pedo\w*)\b/,
  /\b(1[0-7]|[1-9])\s*(yo|y\.?o\.?|yrs?\s*old|years?\s*old)\b/,
  /\b(cocuk\w*|kucuk kiz\w*|kucuk yas\w*|yasi kucuk|resit olmayan|liseli\w*|lise|ortaokul\w*|ilkokul\w*|ergen\w*|yeniyetme\w*)\b/,
  /\b(1[0-7]|[1-9])\s*yas\w*/,
  /\b(bestiality|zoophil\w*|zoo ?porn|hayvanla)\b/,
];
function isBlocked(text) {
  const t = asciiFold(text);
  return ALWAYS.some((re) => re.test(t));
}

function isAllowed(video) {
  return !isBlocked(video.title) && !(video.tags || []).some(isBlocked);
}

function sanitize(terms) {
  return terms.filter((t) => !isBlocked(t) && !isAnimated(t) && !isGay(t));
}

// Kullanıcı isteğiyle gay (erkek eşcinsel) içerik gösterilmez; ayarlardan kapatılamaz.
// Başlık ve etiketlere, arama terimlerine uygulanır. Kelime sınırlarıyla eşleşir
// ("homemade", "gayet" gibi kelimeler etkilenmez).
const GAY = /\b(gay|gays|gayporn|gay porn|gey|geyler|twinks?|homosexual\w*|homoerotic|escinsel\w*|ibne\w*|male on male|man on man|men on men|guy on guy|gay sex|bareback gay|gaysex)\b/;

function isGay(textOrVideo) {
  if (typeof textOrVideo === 'string') return GAY.test(asciiFold(textOrVideo));
  return isGay(textOrVideo.title || '') || (textOrVideo.tags || []).some((t) => isGay(t));
}

// Uygulama yalnızca gerçek (çizim olmayan) videoları gösterir: hentai / animasyon / çizgi
// etiketli sonuçlar gerçek video sitelerinden gelse bile listeden çıkarılır.
const ANIMATED = /\b(hentai\w*|anime|animated|animation|cartoons?|toons?|manga|doujin\w*|animasyon\w*|cizgi film\w*|cizgi)\b/;

function isAnimated(textOrVideo) {
  if (typeof textOrVideo === 'string') return ANIMATED.test(asciiFold(textOrVideo));
  return isAnimated(textOrVideo.title) || (textOrVideo.tags || []).some((t) => isAnimated(t));
}

return { isBlocked, isAllowed, sanitize, isGay, isAnimated };
})();

// ════ web/site/core/dedupe.js ════
const { DEDUPE_LEVELS, signature, DuplicateFilter } = (() => {
// Yinelenen video filtresi (Swift çekirdeğindeki DuplicateFilter ile aynı kurallar).

const DEDUPE_LEVELS = [
  { id: 0, title: 'Kapalı', detail: 'Aynı video farklı sitelerden tekrar tekrar görünebilir.' },
  { id: 1, title: 'Normal', detail: 'Başlığı neredeyse aynı ve süresi tutan videolar tek kart olur.' },
  { id: 2, title: 'Sıkı', detail: 'Başlığı kısmen benzeyen ve süresi tutan videolar da birleştirilir (nadiren farklı videoları da birleştirebilir).' },
];

const NOISE = new Set(['hd', 'fhd', 'uhd', '4k', '2k', '1080p', '720p', '480p', '360p', '60fps', 'full', 'video', 'videos', 'clip',
  'porn', 'porno', 'porna', 'sex', 'seks', 'sikis', 'xxx', 'izle', 'seyret', 'film', 'filmi', 'free', 'new',
  'the', 'a', 'an', 'and', 'of', 'in', 'on', 'with', 'to', 'for', 'her', 'his', 'by', 'at', 'is',
  've', 'ile', 'bir', 'bu', 'icin', 'com', 'www']);

/** Sadeleştirilmiş başlık kelimeleri + süre. */
function signature(title, duration = 0) {
  const tokens = new Set(wordTokens(asciiFold(title)).filter((w) => !NOISE.has(w) && (w.length > 1 || /\d/.test(w))));
  const d = Math.max(0, duration | 0);
  const key = [...tokens].sort().join(' ');
  return { tokens, key, duration: d, historyKey: `${key}|${d > 0 ? Math.floor((d + 2) / 5) : 0}` };
}

class DuplicateFilter {
  constructor(level = 1) {
    this.level = level;
    this.kept = [];               // { video, sig }
    this.byKey = new Map();       // key -> [index]
    this.byDuration = new Map();  // saniye -> [index]
    this.hiddenCount = 0;
    this.alternates = new Map();  // tutulan video kimliği -> [kopyalar]
  }

  tolerance(a, b) {
    const longer = Math.max(a, b);
    return this.level === 2 ? Math.max(5, Math.floor(longer * 0.03)) : Math.max(2, Math.floor(longer * 0.01));
  }

  isSame(a, b) {
    if (this.level === 0 || !a.tokens.size || !b.tokens.size) return false;
    const bothTimed = a.duration > 0 && b.duration > 0;
    const diff = Math.abs(a.duration - b.duration);
    let shared = 0;
    for (const t of a.tokens) if (b.tokens.has(t)) shared++;
    const jaccard = shared / (a.tokens.size + b.tokens.size - shared);

    if (a.key === b.key) {
      if (bothTimed) return diff <= this.tolerance(a.duration, b.duration);
      // Süre bilinmiyorsa yalnızca yeterince ayırt edici başlıklar eşleşir.
      return a.tokens.size >= (this.level === 2 ? 2 : 3);
    }
    if (!bothTimed || diff > this.tolerance(a.duration, b.duration) || shared < 2) return false;
    if (jaccard >= (this.level === 2 ? 0.5 : 0.75)) return true;
    return this.level === 2 && diff <= 1 && a.duration >= 120 && jaccard >= 0.3;
  }

  candidates(sig) {
    const out = new Set(this.byKey.get(sig.key) || []);
    if (sig.duration > 0) {
      const tol = this.tolerance(sig.duration, sig.duration) + 2;
      for (let d = Math.max(1, sig.duration - tol); d <= sig.duration + tol; d++) {
        for (const i of this.byDuration.get(d) || []) out.add(i);
      }
    }
    return [...out].sort((x, y) => x - y);
  }

  index(i) {
    const { sig } = this.kept[i];
    if (!this.byKey.has(sig.key)) this.byKey.set(sig.key, []);
    this.byKey.get(sig.key).push(i);
    if (sig.duration > 0) {
      if (!this.byDuration.has(sig.duration)) this.byDuration.set(sig.duration, []);
      this.byDuration.get(sig.duration).push(i);
    }
  }

  unindex(i) {
    const { sig } = this.kept[i];
    const drop = (map, k) => { const l = map.get(k); if (l) map.set(k, l.filter((x) => x !== i)); };
    drop(this.byKey, sig.key);
    if (sig.duration > 0) drop(this.byDuration, sig.duration);
  }

  /**
   * Yeni bir sonuç grubunu süzer. Daha önce gösterilenlerle ya da grubun kendi içinde yinelenenler
   * gizlenir; grup içindeki kopyalardan prefer(a, b) true dönen (a) tutulur.
   */
  admit(batch, prefer = () => false) {
    if (this.level === 0) return batch.slice();
    const start = this.kept.length;
    for (const video of batch) {
      const sig = signature(video.title, video.durationSec);
      const i = this.candidates(sig).find((c) => this.isSame(this.kept[c].sig, sig));
      if (i === undefined) {
        this.kept.push({ video, sig });
        this.index(this.kept.length - 1);
        continue;
      }
      this.hiddenCount++;
      const existing = this.kept[i].video;
      if (i >= start && prefer(video, existing)) {
        this.unindex(i);
        this.kept[i] = { video, sig };
        this.index(i);
        const moved = this.alternates.get(existing.id) || [];
        this.alternates.delete(existing.id);
        this.alternates.set(video.id, moved.concat([existing]));
      } else {
        this.alternates.set(existing.id, (this.alternates.get(existing.id) || []).concat([video]));
      }
    }
    return this.kept.slice(start).map((e) => e.video);
  }
}

return { DEDUPE_LEVELS, signature, DuplicateFilter };
})();

// ════ web/site/core/catalog.js ════
const { CATEGORIES, SORTS, stemIn, bilingual } = (() => {
// Kategoriler, sıralama ölçütleri ve TR <-> EN etiket sözlüğü.

const r = (title, en, tr) => ({ id: `r-${en}`, title, term: en, termTR: tr ?? title.toLowerCase() });

const CATEGORIES = [
  r('Türk', 'turkish', 'türk'), r('Türkçe altyazılı', 'turkish subtitles', 'türkçe altyazılı'),
  r('Amatör', 'amateur', 'amatör'), r('Ev yapımı', 'homemade', 'ev yapımı'),
  r('Sarışın', 'blonde', 'sarışın'), r('Esmer', 'brunette', 'esmer'), r('Kızıl', 'redhead', 'kızıl'),
  r('Olgun', 'milf', 'olgun'), r('Asyalı', 'asian', 'asyalı'), r('Japon', 'japanese', 'japon'),
  r('Latin', 'latina', 'latin'), r('Siyahi', 'ebony', 'zenci'), r('Lezbiyen', 'lesbian', 'lezbiyen'),
  r('Üçlü', 'threesome', 'grup'), r('POV', 'pov', 'pov'), r('Anal', 'anal', 'anal'),
  r('Oral', 'blowjob', 'oral'), r('Büyük göğüs', 'big tits', 'büyük memeli'), r('Masaj', 'massage', 'masaj'),
  r('Dış mekan', 'outdoor', 'dışarıda'), r('Çift', 'couple', 'çift'), r('Romantik', 'romantic', 'romantik'),
  r('Sert', 'rough', 'sert'), r('Solo', 'solo', 'mastürbasyon'), r('Konulu', 'story', 'konulu'),
  r('4K', '4k', 'full hd'),
];

const SORTS = [
  { id: 'relevance', title: 'İlgili' }, { id: 'newest', title: 'En yeni' },
  { id: 'mostViewed', title: 'En çok izlenen' }, { id: 'topRated', title: 'En yüksek puan' },
  { id: 'longest', title: 'En uzun' }, { id: 'shortest', title: 'En kısa' },
];

// (Türkçe, İngilizce)
const PAIRS = [
  ['türkçe altyazılı', 'turkish subtitles'], ['büyük göğüs', 'big tits'], ['büyük memeli', 'big tits'],
  ['ev yapımı', 'homemade'], ['dış mekan', 'outdoor'], ['gizli çekim', 'hidden cam'],
  ['üvey anne', 'stepmom'], ['üvey kardeş', 'stepsister'],
  ['sarışın', 'blonde'], ['esmer', 'brunette'], ['kızıl', 'redhead'], ['olgun', 'milf'],
  ['amatör', 'amateur'], ['türk', 'turkish'], ['asyalı', 'asian'], ['japon', 'japanese'],
  ['koreli', 'korean'], ['rus', 'russian'], ['latin', 'latina'], ['zenci', 'ebony'], ['siyahi', 'ebony'],
  ['lezbiyen', 'lesbian'], ['üçlü', 'threesome'], ['grup', 'group'], ['masaj', 'massage'],
  ['çift', 'couple'], ['romantik', 'romantic'], ['sert', 'rough'], ['oral', 'blowjob'],
  ['hemşire', 'nurse'], ['hizmetçi', 'maid'], ['sansürsüz', 'uncensored'],
  ['komedi', 'comedy'], ['fantastik', 'fantasy'], ['sekreter', 'secretary'], ['öğretmen', 'teacher'],
  ['duş', 'shower'], ['plaj', 'beach'], ['dövmeli', 'tattoo'], ['şişman', 'bbw'], ['tombul', 'chubby'],
  ['zayıf', 'skinny'], ['dışarıda', 'outdoor'], ['ofis', 'office'], ['konulu', 'story'],
  ['aldatma', 'cheating'], ['altyazılı', 'subtitles'], ['mastürbasyon', 'masturbation'],
  ['evli', 'married'], ['komşu', 'neighbor'], ['patron', 'boss'], ['doktor', 'doctor'],
];

const trToEn = new Map(), enToTr = new Map();
let maxWords = 1;
for (const [tr, en] of PAIRS) {
  const ft = asciiFold(tr), fe = asciiFold(en);
  if (!trToEn.has(ft)) trToEn.set(ft, en);
  if (!enToTr.has(fe)) enToTr.set(fe, tr);
  maxWords = Math.max(maxWords, wordTokens(ft).length, wordTokens(fe).length);
}

// Sözlükte bulunmayan tek kelimeler için ek temizleme: "sarışınlar" -> "sarışın", "masajda" -> "masaj",
// "blondes" -> "blonde". Kök en az 3 harf olmalı ve sözlükte bulunmalı (yanlış eşleşmeyi önler).
const TR_SUFFIXES = ['lerin', 'larin', 'leri', 'lari', 'deki', 'daki', 'ler', 'lar', 'den', 'dan', 'ten', 'tan',
  'de', 'da', 'te', 'ta', 'li', 'lu', 'in', 'un', 'i', 'u', 'e', 'a'];
const EN_SUFFIXES = ['s', 'es'];

/** Katlanmış kelimenin sözlükteki kökü (kendisi de olabilir) ya da null. */
function stemIn(word, table, suffixes) {
  if (table.has(word)) return word;
  for (const sfx of suffixes) {
    if (word.length - sfx.length >= 3 && word.endsWith(sfx) && table.has(word.slice(0, -sfx.length))) return word.slice(0, -sfx.length);
  }
  return null;
}

/** Serbest metni iki dile çevirir; sözlükte olmayan kelimeler iki listeye de olduğu gibi girer. */
function bilingual(text) {
  const original = wordTokens(String(text).toLowerCase());
  const folded = original.map(asciiFold);
  const en = [], tr = [];
  for (let i = 0; i < folded.length;) {
    let matched = false;
    for (let n = Math.min(maxWords, folded.length - i); n >= 1; n--) {
      const phrase = folded.slice(i, i + n).join(' ');
      const typed = original.slice(i, i + n).join(' ');
      if (trToEn.has(phrase)) { en.push(trToEn.get(phrase)); tr.push(typed); }
      else if (enToTr.has(phrase)) { en.push(typed); tr.push(enToTr.get(phrase)); }
      else if (n === 1 && stemIn(phrase, trToEn, TR_SUFFIXES)) {
        // Türkçe çekimli kelime: yabancı sitelere karşılığı, Türk sitelerine kökü gider.
        const stem = stemIn(phrase, trToEn, TR_SUFFIXES);
        en.push(trToEn.get(stem));
        tr.push(typed.length === phrase.length ? typed.slice(0, stem.length) : stem);
      } else if (n === 1 && stemIn(phrase, enToTr, EN_SUFFIXES)) {
        en.push(typed); tr.push(enToTr.get(stemIn(phrase, enToTr, EN_SUFFIXES)));
      } else continue;
      i += n; matched = true; break;
    }
    if (!matched) { en.push(original[i]); tr.push(original[i]); i++; }
  }
  return { en, tr };
}

return { CATEGORIES, SORTS, stemIn, bilingual };
})();

// ════ web/site/core/net.js ════
const { RelayNeededError, BlockedError, looksBlocked, TimeoutError, HttpError, createNet, describeErrorWeb } = (() => {
// Ağ katmanı. Web sürümü tarayıcıda çalıştığı için bir siteden veri okuyabilmesi o sitenin
// CORS izni vermesine bağlıdır. İzin vermeyen siteler için istekler "aracı"dan (relay) geçer:
// aracı, uygulamayla aynı adreste çalışan küçük bir Cloudflare Worker'dır (relay/worker.js).
// Videolar ve oynatıcılar aracıdan geçmez; doğrudan telefondan yüklenir. Tek istisna, dosyalarını
// yalnızca kendi oynatıcılarına veren Türk siteleridir (videoProxyURL).

class RelayNeededError extends Error {
  constructor() { super('Bu kaynak için aracı gerekli'); this.name = 'RelayNeededError'; }
}

/** Site, aracının (Cloudflare Worker) isteğini engelleme sayfasıyla yanıtladı. */
class BlockedError extends Error {
  constructor(host) { super(`${host} aracının isteğini engelliyor`); this.name = 'BlockedError'; this.host = host; }
}

/** Arama sonucu yerine gelen engel / yönlendirme sayfası mı? (ör. "Please visit …", JS ile yönlendirme) */
function looksBlocked(text) {
  const t = String(text).slice(0, 4000);
  return t.length < 4000 && (/please visit/i.test(t) || /location\W*\W*\[?["']?(rep|replace|href)/i.test(t) || /<title>\.?<\/title>/i.test(t));
}

/** Site belirlenen sürede yanıt vermedi (engelli sitelerde bağlantı çoğu zaman sonsuza dek asılı kalır). */
class TimeoutError extends Error {
  constructor(host) { super(`${host} zamanında yanıt vermedi`); this.name = 'TimeoutError'; this.host = host; }
}

class HttpError extends Error {
  constructor(status, host) { super(`${host} hata döndürdü (HTTP ${status})`); this.name = 'HttpError'; this.status = status; }
}

function createNet({ relayBase = null, fetchImpl = (...a) => fetch(...a) } = {}) {
  const net = {
    relayBase,
    get hasRelay() { return !!net.relayBase; },

    relayURL(url, referer) {
      return `${net.relayBase}?u=${encodeURIComponent(url)}` + (referer ? `&ref=${encodeURIComponent(referer)}` : '');
    },

    /** @returns {Promise<string>} yanıt gövdesi */
    async text(url, { relay = false, method = 'GET', form = null, json = null, referer = null, signal = null } = {}) {
      // Aracı aynı adresteyse oturum çerezi gider (site şifreliyse gerekir); sitelere hiçbir zaman.
      const init = { method, credentials: relay ? 'same-origin' : 'omit', referrerPolicy: 'no-referrer', headers: {} };
      if (signal) init.signal = signal;   // yeni arama başlayınca eski istekler iptal edilir
      if (form) {
        init.body = new URLSearchParams(form).toString();
        init.headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
      } else if (json) {
        init.body = JSON.stringify(json);
        init.headers['Content-Type'] = 'application/json';
      }
      let target = url;
      if (relay) {
        if (!net.relayBase) throw new RelayNeededError();
        target = net.relayURL(url, referer);
      }
      const res = await fetchImpl(target, init);
      if (!res.ok) throw new HttpError(res.status, new URL(url).host);
      return res.text();
    },

    async json(url, options) {
      const text = await net.text(url, options);
      try { return JSON.parse(text); } catch (e) {
        // JSON yerine HTML geldiyse bu çoğunlukla sitenin engel sayfasıdır, biçim değişikliği değil.
        if (/^\s*</.test(text)) throw new BlockedError(new URL(url).host);
        throw e;
      }
    },

    /** Görsel aracısının adresi (aracı yoksa null). */
    imageProxyURL(url) {
      if (!url || !net.relayBase) return null;
      return `${net.relayBase.replace(/\/r$/, '/img')}?u=${encodeURIComponent(url)}`;
    },

    /** Türk sitelerinin video aracısı (yalnızca o sitelerin video sunucuları; aracı yoksa null). */
    videoProxyURL(url, referer) {
      if (!url || !net.relayBase) return null;
      return `${net.relayBase.replace(/\/r$/, '/v')}?u=${encodeURIComponent(url)}&ref=${encodeURIComponent(referer)}`;
    },

    /** Şifresiz (http) görseller https sayfada yüklenemez; aracı varsa oradan geçirilir. */
    asset(url) {
      if (!url) return url;
      return url.startsWith('http://') && net.relayBase ? net.imageProxyURL(url) : url;
    },
  };
  return net;
}

/** Kullanıcıya gösterilecek Türkçe hata metni. */
function describeErrorWeb(e) {
  if (e instanceof RelayNeededError) return 'Bu kaynak tarayıcıdan doğrudan okunamıyor; aracı (relay) gerekli.';
  if (e instanceof HttpError) {
    return e.status === 403 || e.status === 451 ? `${e.message}. VPN/DNS açık mı?` : e.message;
  }
  if (e instanceof TimeoutError) return `${e.host} zamanında yanıt vermedi — site engelli olabilir. VPN/DNS açıkken tekrar dene.`;
  if (e?.name === 'AbortError') return 'İptal edildi.';
  if (e instanceof BlockedError) return `${e.host}, aracının (Cloudflare) isteğini engelliyor; bu kaynak web sürümünde şu an kullanılamıyor. iOS uygulamasında telefondan doğrudan çalışır.`;
  if (e instanceof SyntaxError) return 'Site yanıt biçimini değiştirmiş; kaynak güncellenmeli.';
  if (e instanceof TypeError) return 'Bağlantı kurulamadı — site engelli olabilir. VPN/DNS açıkken tekrar dene.';
  return e?.message || String(e);
}

return { RelayNeededError, BlockedError, looksBlocked, TimeoutError, HttpError, createNet, describeErrorWeb };
})();

// ════ web/site/core/providers.js ════
const { eporner, pornhub, redtube, jsonArrayAfter, parseMediaDefinitions, parseQualityList, parseXSearch, parseXStreams, xvideos, xnxx, secureURL, findPlayer, parseJetConfig, parseJetSources, parseWordPress, wordpress, DOEDA, DOEDA_ONE, customSite, builtInProviders } = (() => {
// Kaynak siteler. Her kaynak: { id, name, lang, relayForSearch, search(q, net), playback(v, net) }
// q = { terms: [..], sort, page }  (page 1'den başlar)
// playback -> { embed: url } (korumalı çerçevede açılır) ya da { video: url } (doğrudan <video>)


function video(v) {
  return {
    id: `${v.providerID}:${v.remoteID}`, title: '', thumbnail: null, durationSec: 0, views: 0, rating: 0,
    addedAt: null, tags: [], embedURL: null, pageURL: null, maxHeight: null, ...v,
  };
}

const first = (re, s) => { const m = re.exec(s); return m ? m[1] : null; };

// ---------------------------------------------------------------- Eporner (resmi JSON API, CORS açık)

const eporner = {
  // nativeQuality: web'de reklamsız doğrudan oynatma var mı (yinelenenlerde hangi kopyanın gösterileceğini belirler)
  id: 'eporner', name: 'Eporner', lang: 'en', relayForSearch: false, nativeQuality: false,
  parse(data) {
    return (data.videos || []).map((v) => video({
      providerID: 'eporner', remoteID: String(v.id), title: v.title,
      thumbnail: v.default_thumb?.src || null,
      durationSec: Number(v.length_sec) || 0, views: Number(v.views) || 0, rating: (parseFloat(v.rate) || 0) * 20,
      addedAt: parseUTC(v.added),
      tags: String(v.keywords || '').split(',').map((t) => t.trim()).filter(Boolean),
      embedURL: v.embed || null, pageURL: v.url || null,
    }));
  },
  async search(q, net) {
    const order = { newest: 'latest', mostViewed: 'most-popular', topRated: 'top-rated', longest: 'longest', shortest: 'shortest' }[q.sort] || 'most-popular';
    const p = new URLSearchParams({ query: q.terms.join(' ') || 'all', per_page: '30', page: String(q.page),
      thumbsize: 'big', order, gay: '0', lq: '1', format: 'json' });
    return this.parse(await net.json(`https://www.eporner.com/api/v2/video/search/?${p}`));
  },
  async playback(v) { return { embed: v.embedURL }; },
};

// ---------------------------------------------------------------- Pornhub / RedTube (webmaster JSON API)

function webmasterParse(data, providerID, embedFor) {
  return (data.videos || []).map((entry) => {
    const v = entry.video || entry;
    return video({
      providerID, remoteID: String(v.video_id), title: v.title,
      thumbnail: v.default_thumb || v.thumb || null,
      durationSec: secondsFromClock(v.duration), views: Number(v.views) || 0, rating: parseFloat(v.rating) || 0,
      addedAt: parseUTC(v.publish_date), tags: (v.tags || []).map((t) => t.tag_name),
      embedURL: v.embed_url || embedFor(v.video_id), pageURL: v.url || null,
    });
  });
}
const wmOrder = (s) => ({ newest: 'newest', topRated: 'rating' }[s] || 'mostviewed');

const pornhub = {
  id: 'pornhub', name: 'Pornhub', lang: 'en', relayForSearch: true, nativeQuality: false,
  parse: (data) => webmasterParse(data, 'pornhub', (id) => `https://www.pornhub.com/embed/${id}`),
  async search(q, net) {
    const p = new URLSearchParams({ search: q.terms.join(' '), ordering: wmOrder(q.sort), page: String(q.page), thumbsize: 'large_hd' });
    return this.parse(await net.json(`https://www.pornhub.com/webmasters/search?${p}`, { relay: true }));
  },
  async playback(v) { return { embed: v.embedURL }; },
};

const redtube = {
  id: 'redtube', name: 'RedTube', lang: 'en', relayForSearch: true, nativeQuality: true,
  parse: (data) => webmasterParse(data, 'redtube', (id) => `https://embed.redtube.com/?id=${id}`),
  async search(q, net) {
    const p = new URLSearchParams({ data: 'redtube.Videos.searchVideos', output: 'json', search: q.terms.join(' '),
      ordering: wmOrder(q.sort), page: String(q.page), thumbsize: 'big' });
    return this.parse(await net.json(`https://api.redtube.com/?${p}`, { relay: true }));
  },
  // Reklamsız: oynatıcı sayfasındaki kalite listesinden videonun kendisi. RedTube'un video adresleri
  // isteyen cihaza bağlı olmadığı için liste aracı üzerinden alınabilir. Olmazsa gömülü oynatıcı.
  async playback(v, net) {
    try {
      const html = await net.text(v.embedURL, { relay: true });
      const { remote } = parseMediaDefinitions(html, v.embedURL);
      let videos = [];
      for (const url of remote) videos = videos.concat(parseQualityList(await net.text(url, { relay: true, referer: v.embedURL })));
      if (videos.length) return { videos, fallback: v.embedURL };
    } catch { /* gömülüye düş */ }
    return { embed: v.embedURL };
  },
};

/** Oynatıcı sayfasındaki `"mediaDefinitions": [ … ]` dizisini (iç içe parantez ve tırnaklara dikkat ederek) çıkarır. */
function jsonArrayAfter(key, html) {
  const k = html.indexOf(key);
  if (k < 0) return null;
  const start = html.indexOf('[', k);
  if (start < 0) return null;
  let depth = 0, inString = false, escaped = false;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '[') depth++;
    else if (c === ']' && --depth === 0) return html.slice(start, i + 1);
  }
  return null;
}

/** Pornhub ailesi oynatıcı sayfası: doğrudan adresler ve ayrıca istenmesi gereken kalite listeleri. */
function parseMediaDefinitions(html, base) {
  let defs;
  try { defs = JSON.parse(jsonArrayAfter('"mediaDefinitions"', html) || '[]'); } catch { defs = []; }
  const direct = [], remote = [];
  for (const d of defs) {
    if (!d || typeof d.videoUrl !== 'string' || !d.videoUrl) continue;
    let url;
    try { url = new URL(d.videoUrl, base); } catch { continue; }
    const isRemote = d.remote === true || url.pathname.includes('get_media') || url.pathname.startsWith('/media/');
    if (isRemote) { if (d.format === 'mp4') remote.push(url.href); }
    else if (d.format === 'hls' || d.format === 'mp4') direct.push({ label: d.quality ? `${d.quality}p` : 'Otomatik', url: url.href, hls: d.format === 'hls', height: parseInt(d.quality, 10) || 0 });
  }
  return { direct, remote };
}

/** Kalite listesi yanıtı: `[{"format":"mp4","quality":"480","videoUrl":"https://…"}]` -> en iyisi başta */
function parseQualityList(text) {
  let list;
  try { list = JSON.parse(text); } catch { return []; }
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  return list
    .map((d) => ({ height: parseInt(d && d.quality, 10) || 0, url: d && d.videoUrl }))
    .filter((d) => typeof d.url === 'string' && d.url.startsWith('https://') && !seen.has(d.height) && seen.add(d.height))
    .sort((a, b) => b.height - a.height)
    .map((d) => ({ label: d.height ? `${d.height}p` : 'Otomatik', url: d.url, hls: /\.m3u8/i.test(d.url), height: d.height }));
}

// ---------------------------------------------------------------- XVideos / XNXX (arama sayfası HTML'i)

function parseXSearch(html, site) {
  const out = [];
  const starts = [...html.matchAll(/<div[^>]*\bid="video_[^"]*"[^>]*>/gi)];
  starts.forEach((m, i) => {
    const end = i + 1 < starts.length ? starts[i + 1].index : Math.min(html.length, m.index + 6000);
    const openTag = m[0], block = html.slice(m.index, end);
    const numericID = first(/data-id="(\d+)"/i, openTag);
    const eid = first(/data-eid="([0-9a-z]+)"/i, openTag);
    const href = first(/href="([^"]*\/video[.\-][^"]+)"/i, block);
    const title = htmlDecode(first(/<a[^>]*\btitle="([^"]+)"/i, block) || '');
    if (!numericID || !href || !title) return;
    let thumb = first(/<img[^>]*\bdata-src="(https?:\/\/[^"]+)"/i, block);
    if (!thumb) { const src = first(/<img[^>]*\bsrc="(https?:\/\/[^"]+)"/i, block); if (src && !src.includes('blank')) thumb = src; }
    const meta = stripTags(first(/<p class="metadata">([\s\S]*?)<\/p>/i, block) || '');
    const duration = secondsFromLoose(first(/class="duration">([^<]+)</i, block) || '') || secondsFromLoose(meta);
    const viewsText = first(/([\d.,]+\s*[kKmM]?)\s*Views/i, meta) || first(/^\s*([\d.,]+[kKmM]?)\s/, meta);
    const height = first(/>\s*(\d{3,4})p\s*</, block);
    out.push(video({
      providerID: site.id, remoteID: numericID, title,
      thumbnail: thumb ? htmlDecode(thumb) : null, durationSec: duration,
      views: viewsText ? countFromCompact(viewsText) : 0, rating: parseFloat(first(/(\d{1,3})\s*%/, meta) || '0') || 0,
      embedURL: `https://${site.host}/embedframe/${eid || numericID}`,
      pageURL: new URL(htmlDecode(href), `https://${site.host}/`).href,
      maxHeight: height ? parseInt(height, 10) : null,
    }));
  });
  return out;
}

/** XVideos/XNXX video sayfasından oynatılabilir akışlar: [{ label, url, hls }] (en iyisi başta). */
function parseXStreams(html) {
  const get = (name) => first(new RegExp(`html5player\\.${name}\\('([^']+)'\\)`), html);
  return [
    { label: 'Otomatik (HD)', url: get('setVideoHLS'), hls: true },
    { label: '360p', url: get('setVideoUrlHigh'), hls: false },
    { label: '240p', url: get('setVideoUrlLow'), hls: false },
  ].filter((x) => x.url && /^https:\/\//.test(x.url));
}

function xProvider(site) {
  return {
    id: site.id, name: site.name, lang: 'en', relayForSearch: true, nativeQuality: true,
    searchURL: site.searchURL,
    async search(q, net) {
      const url = site.searchURL(q.terms.join(' '), q.page, q.sort);
      if (!url) return [];
      const html = await net.text(url, { relay: true });
      const found = parseXSearch(html, site);
      if (!found.length && looksBlocked(html)) throw new BlockedError(site.host);
      return found;
    },
    // Video sayfası aracıdan okunur, akış adresi çıkarılır; video telefonun kendi
    // bağlantısından doğrudan oynatılır. Olmazsa sitenin gömülü oynatıcısına düşülür.
    async playback(v, net) {
      try {
        const videos = parseXStreams(await net.text(v.pageURL, { relay: true }));
        if (videos.length) return { videos, fallback: v.embedURL };
      } catch { /* gömülüye düş */ }
      return { embed: v.embedURL };
    },
  };
}

const xvideos = xProvider({
  id: 'xvideos', name: 'XVideos', host: 'www.xvideos.com',
  searchURL(terms, page, sort) {
    if (!terms) return page <= 1 ? 'https://www.xvideos.com/' : `https://www.xvideos.com/new/${page - 1}`;
    const p = new URLSearchParams({ k: terms, p: String(page - 1) });
    const s = { newest: 'uploaddate', topRated: 'rating', longest: 'length', mostViewed: 'views' }[sort];
    if (s) p.set('sort', s);
    return `https://www.xvideos.com/?${p}`;
  },
});

const xnxx = xProvider({
  id: 'xnxx', name: 'XNXX', host: 'www.xnxx.com',
  searchURL(terms, page) {
    if (!terms) return null;
    const q = terms.split(/\s+/).map(encodeURIComponent).join('+');
    return `https://www.xnxx.com/search/${q}` + (page > 1 ? `/${page - 1}` : '');
  },
});

// ---------------------------------------------------------------- WordPress siteleri (Doeda vb.)

const IGNORED_FRAME_HOSTS = ['exoclick.com', 'exosrv.com', 'juicyads.com', 'trafficjunky.net', 'trafficjunky.com', 'popads.net',
  'doubleclick.net', 'googlesyndication.com', 'facebook.com', 'twitter.com', 'google.com', 'googletagmanager.com',
  'youtube.com', 'histats.com', 'yandex.ru', 'adsterra.com', 'clickadu.com', 'propellerads.com', 'tsyndicate.com'];

// Yalnızca http sunan siteler (iOS'taki ATS istisnalarıyla aynı). Diğer http adresleri https'e yükseltilir:
// https sayfada http çerçeve/video "karışık içerik" olarak engellenir, iOS da genel http'ye izin vermez.
const HTTP_ONLY = ['doeda.com', 'customcdn.org'];
function secureURL(raw) {
  let u;
  try { u = new URL(raw); } catch { return raw; }
  const host = u.hostname.toLowerCase();
  if (u.protocol !== 'http:' || HTTP_ONLY.some((h) => host === h || host.endsWith('.' + h))) return u.href;
  u.protocol = 'https:';
  return u.href;
}

/** Yazı sayfasının HTML'inden oynatıcıyı bulur: { video } (doğrudan dosya) ya da { embed } (oynatıcı çerçevesi). */
function findPlayer(html, pageURL) {
  const direct = first(/<(?:video|source)[^>]*\bsrc="(https?:[^"]+\.(?:m3u8|mp4)[^"]*)"/i, html)
    || first(/"contentUrl"\s*:\s*"(https?:[^"]+\.(?:m3u8|mp4)[^"]*)"/i, html);
  if (direct) return { video: secureURL(htmlDecode(direct).replaceAll('\\/', '/')) };
  for (const m of html.matchAll(/<iframe[^>]*\b(?:data-lazy-src|data-src|src)="([^"]+)"/gi)) {
    let raw = htmlDecode(m[1]);
    if (raw.startsWith('//')) raw = 'https:' + raw;
    if (!/^https?:/i.test(raw) && !raw.startsWith('/')) continue;
    let u;
    try { u = new URL(raw, pageURL); } catch { continue; }
    const host = u.hostname.toLowerCase();
    if (IGNORED_FRAME_HOSTS.some((h) => host === h || host.endsWith('.' + h))) continue;
    return { embed: secureURL(u.href) };
  }
  return null;
}

/** Jet Player oynatıcı sayfası: kaynak servisinin adresi ve ilk denenecek kaynak. */
function parseJetConfig(html) {
  const base = (/baseURL\s*=\s*'(https?:\/\/[^']+)'/.exec(html) || [])[1] || null;
  const alternative = (/getPhiPlayer\(\s*hash\s*,\s*'([^']*)'/.exec(html) || [])[1] || null;
  return { base, alternative };
}

/** Jet Player kaynak yanıtı: {"source":[{"file":…,"label":"720p"}], "iframe":…, "status":…, "alternative":…} */
function parseJetSources(text) {
  let obj;
  try { obj = JSON.parse(text); } catch { return { videos: [], failed: true }; }
  const out = { videos: [], failed: String(obj.status) === 'false' || String(obj.status) === '0', alternative: obj.alternative || null, iframe: null };
  if (typeof obj.iframe === 'string' && obj.iframe) out.iframe = secureURL(obj.iframe.startsWith('//') ? 'https:' + obj.iframe : obj.iframe);
  const list = Array.isArray(obj.source) ? obj.source : typeof obj.source === 'string' ? [{ file: obj.source }] : [];
  const seen = new Set();
  for (const s of list) {
    let file = typeof s.file === 'string' ? s.file : '';
    if (file.startsWith('//')) file = 'https:' + file;
    if (!/^https?:\/\//.test(file)) continue;
    file = secureURL(file);
    const height = parseInt((/(\d{3,4})/.exec(String(s.label || '')) || [])[1] || '0', 10);
    if (seen.has(height)) continue;
    seen.add(height);
    out.videos.push({ label: height ? `${height}p` : 'Otomatik', url: file, hls: /\.m3u8/i.test(file), height });
  }
  out.videos.sort((a, b) => b.height - a.height);
  return out;
}

function parseWordPress(posts, site) {
  return posts.map((p) => {
    const title = stripTags(p.title?.rendered || '').trim();
    if (!title || !p.link) return null;
    const media = p._embedded?.['wp:featuredmedia']?.[0];
    const sizes = media?.media_details?.sizes || {};
    const thumb = sizes.medium_large?.source_url || sizes.large?.source_url || media?.source_url || sizes.medium?.source_url || null;
    const tags = (Array.isArray(p.class_list) ? p.class_list : [])
      .filter((c) => c.startsWith('category-') || c.startsWith('tag-'))
      .map((c) => c.slice(c.indexOf('-') + 1).replace(/-(\d+|x|p)$/, '').replaceAll('-', ' '));
    return video({
      providerID: site.id, remoteID: String(p.id), title, thumbnail: thumb,
      views: parseInt(p.views, 10) || 0, addedAt: parseUTC(p.date_gmt), tags, pageURL: p.link,
    });
  }).filter(Boolean);
}

function wordpress(site) {
  const insecure = site.baseURL.startsWith('http://');   // https sayfadan http okunamaz -> aracı
  return {
    id: site.id, name: site.name, lang: site.lang,
    relayForSearch: insecure, relayForPlayback: true, nativeQuality: true, site,
    searchURL(q) {
      const terms = q.terms.join(' ');
      const p = new URLSearchParams({ per_page: '20', page: String(q.page), _embed: 'wp:featuredmedia',
        _fields: 'id,date_gmt,link,title,views,class_list,_links,_embedded' });
      if (terms) { p.set('search', terms); p.set('orderby', q.sort === 'newest' ? 'date' : 'relevance'); }
      return `${site.baseURL}/wp-json/wp/v2/posts?${p}`;
    },
    async search(q, net) {
      try {
        return parseWordPress(await net.json(this.searchURL(q), { relay: insecure }), site);
      } catch (e) {
        if (e?.status === 400) return [];   // WordPress son sayfadan sonrasında 400 döndürür
        throw e;
      }
    },
    async playback(v, net) {
      const html = await net.text(v.pageURL, { relay: true });
      const player = findPlayer(html, v.pageURL);
      if (!player) throw new Error('Oynatılabilir kaynak bulunamadı.');
      if (player.video) return { videos: [{ label: 'Otomatik', url: player.video, hls: /\.m3u8/i.test(player.video) }] };
      // "Jet Player" (Doeda): dosya adresleri oynatıcının kendi kaynak servisinden alınır.
      const jet = /\/play\.php\?(?:.*&)?vid=([0-9a-z]+)/i.exec(player.embed);
      if (jet) {
        try {
          // Oynatıcı sayfası (bazıları yalnızca sitenin kendi sayfasından açılır) kaynak servisini ve ilk kaynağı söyler.
          let config = {};
          try { config = parseJetConfig(await net.text(player.embed, { relay: true, referer: v.pageURL })); } catch { /* varsayılanlar */ }
          const api = new URL('ajax_sources.php', config.base || player.embed).href;
          let alternative = config.alternative || 'ankacdn';
          for (let ord = 0; ord < 3; ord++) {
            const res = parseJetSources(await net.text(api, { relay: true, method: 'POST', referer: player.embed,
              form: { vid: jet[1], alternative, ord: String(ord) } }));
            if (res.iframe) return { embed: res.iframe };
            // Video dosyaları yalnızca oynatıcı sayfasından istenirse açılıyor (Referer); tarayıcı bunu
            // gönderemediği için dosya, bu iki sitenin video sunucularıyla sınırlı video aracısından geçer.
            const videos = res.videos.map((x) => ({ ...x, url: net.videoProxyURL(x.url, player.embed) })).filter((x) => x.url);
            if (videos.length) return { videos, fallback: player.embed };
            if (!res.failed || !res.alternative) break;
            alternative = res.alternative;
          }
        } catch { /* oynatıcı çerçevesine düş */ }
      }
      return player;
    },
  };
}

const DOEDA = { id: 'wp-doeda.com', name: 'Doeda', baseURL: 'http://www.doeda.com', lang: 'tr' };
const DOEDA_ONE = { id: 'wp-doeda.one', name: 'Doeda One', baseURL: 'https://www.doeda.one', lang: 'tr' };

/** Ayarlar'dan girilen alan adından site oluşturur. */
function customSite(name, address, lang = 'tr') {
  let a = String(address || '').trim();
  if (!a) return null;
  if (!/^https?:/i.test(a)) a = 'https://' + a;
  a = a.replace(/\/+$/, '');
  let host;
  try { host = new URL(a).hostname.toLowerCase(); } catch { return null; }
  if (!host.includes('.')) return null;
  return { id: `wp-${host}`, name: String(name || '').trim() || host, baseURL: a, lang };
}

function builtInProviders() {
  return [eporner, xvideos, xnxx, pornhub, redtube, wordpress(DOEDA), wordpress(DOEDA_ONE)];
}

return { eporner, pornhub, redtube, jsonArrayAfter, parseMediaDefinitions, parseQualityList, parseXSearch, parseXStreams, xvideos, xnxx, secureURL, findPlayer, parseJetConfig, parseJetSources, parseWordPress, wordpress, DOEDA, DOEDA_ONE, customSite, builtInProviders };
})();

// ════ web/site/core/planner.js ════
const { planJobs, interleave, sortVideos, preferWith, prefer } = (() => {
// Arama planı, birleştirme ve sıralama (Swift çekirdeğindeki SearchPlanner ile aynı).

/** Seçimlere göre hangi siteye hangi sorgunun gideceğini belirler. */
function planJobs({ providers, selected, free, combine, sort, page }) {
  const jobs = [];
  for (const provider of providers) {
    const tr = provider.lang === 'tr';
    const extra = tr ? free.tr : free.en;
    const terms = selected.map((c) => (tr ? c.termTR : c.term));
    const sets = !terms.length ? [extra] : combine === 'all' ? [terms.concat(extra)] : terms.map((t) => [t].concat(extra));
    for (const set of sets) jobs.push({ provider, query: { terms: set, sort, page } });
  }
  return jobs;
}

/** Her kaynaktan sırayla bir video alarak karıştırır. */
function interleave(buckets) {
  const merged = [];
  const longest = Math.max(0, ...buckets.map((b) => b.length));
  for (let i = 0; i < longest; i++) for (const b of buckets) if (i < b.length) merged.push(b[i]);
  return merged;
}

function sortVideos(list, sort) {
  const by = {
    newest: (a, b) => (b.addedAt || 0) - (a.addedAt || 0),
    mostViewed: (a, b) => b.views - a.views,
    topRated: (a, b) => b.rating - a.rating,
    longest: (a, b) => b.durationSec - a.durationSec,
    shortest: (a, b) => (a.durationSec || Infinity) - (b.durationSec || Infinity),   // süresi bilinmeyen sona
  }[sort];
  return by ? list.slice().sort(by) : list;
}

/**
 * Aynı videonun iki kopyasından hangisi gösterilsin? (Swift: SearchPlanner.prefer ile aynı sıra)
 * 1) bu cihazda reklamsız doğrudan oynatılabilen kaynak  2) daha yüksek çözünürlük  3) daha çok izlenen.
 * "Doğrudan oynatılabilir" platforma göre değişir: Eporner/Pornhub adresleri isteyen cihaza bağlı
 * olduğu için web sürümünde doğrudan oynatılamaz (nativeQuality=false), iOS'ta oynatılır.
 */
function preferWith(providers) {
  const native = new Set(providers.filter((p) => p.nativeQuality).map((p) => p.id));
  return (a, b) => {
    const na = native.has(a.providerID) ? 1 : 0, nb = native.has(b.providerID) ? 1 : 0;
    if (na !== nb) return na > nb;
    const ha = a.maxHeight || 0, hb = b.maxHeight || 0;
    return ha !== hb ? ha > hb : a.views > b.views;
  };
}

/** Sağlayıcı bilgisi olmadan: çözünürlük, sonra izlenme. */
const prefer = preferWith([]);

return { planJobs, interleave, sortVideos, preferWith, prefer };
})();

// ════ web/site/core/scheduler.js ════
const { PER_PROVIDER, CACHE_TTL_MS, jobKey, cacheKey, SearchCache, runJobs } = (() => {
// Arama işlerinin yürütülmesi (Swift çekirdeğindeki SearchRunner ile aynı kurallar):
// - Kaynak başına en fazla PER_PROVIDER eşzamanlı istek (bir site 5 kategoriyle 5 kez dövülmez)
// - Kısa süreli önbellek: aynı kaynağa aynı sorgu birkaç dakika içinde tekrar gitmez
// - Kaynak başına ölçüm: süre, sonuç sayısı, hata

const PER_PROVIDER = 2;
const CACHE_TTL_MS = 5 * 60 * 1000;
const CACHE_MAX = 150;

function jobKey(job) {
  return `${job.provider.id}|${job.query.terms.join(' ')}`;
}

function cacheKey(job) {
  return `${jobKey(job)}|${job.query.sort}|${job.query.page}`;
}

/** Süreli, boyutu sınırlı önbellek (en eski kayıt önce silinir). */
class SearchCache {
  constructor({ ttl = CACHE_TTL_MS, max = CACHE_MAX, now = () => Date.now() } = {}) {
    this.ttl = ttl; this.max = max; this.now = now; this.map = new Map();
  }
  get(key) {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    if (this.now() - hit.at > this.ttl) { this.map.delete(key); return undefined; }
    return hit.value;
  }
  set(key, value) {
    this.map.delete(key);
    this.map.set(key, { at: this.now(), value });
    while (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
  }
  clear() { this.map.clear(); }
}

/**
 * İşleri çalıştırır. Her iş için { videos, error, ms, cached } döndürür (iş sırasıyla).
 * Bir kaynağın hatası diğerlerini durdurmaz. `signal` iptal edilirse bekleyen işler başlamaz.
 */
async function runJobs(jobs, { run, cache = null, signal = null, perProvider = PER_PROVIDER, now = () => performance.now(), onResult = null }) {
  const results = new Array(jobs.length);
  const byProvider = new Map();
  jobs.forEach((job, i) => {
    const hit = cache?.get(cacheKey(job));
    if (hit) { results[i] = { videos: hit, error: null, ms: 0, cached: true }; onResult?.(i, results[i]); return; }
    if (!byProvider.has(job.provider.id)) byProvider.set(job.provider.id, []);
    byProvider.get(job.provider.id).push(i);
  });

  const worker = async (queue) => {
    while (queue.length) {
      const i = queue.shift();
      if (signal?.aborted) { results[i] = { videos: [], error: null, ms: 0, cancelled: true }; continue; }
      // Her iş bitince haber verilir: arayüz hangi kaynağın beklendiğini canlı gösterebilsin.
      const start = now();
      try {
        const videos = await run(jobs[i], signal);
        results[i] = { videos, error: null, ms: Math.round(now() - start), cached: false };
        cache?.set(cacheKey(jobs[i]), videos);
      } catch (error) {
        results[i] = { videos: [], error, ms: Math.round(now() - start), cached: false, cancelled: !!signal?.aborted };
      }
      if (!signal?.aborted) onResult?.(i, results[i]);
    }
  };
  const pools = [];
  for (const queue of byProvider.values()) {
    for (let k = 0; k < Math.min(perProvider, queue.length); k++) pools.push(worker(queue));
  }
  await Promise.all(pools);
  return results;
}

return { PER_PROVIDER, CACHE_TTL_MS, jobKey, cacheKey, SearchCache, runJobs };
})();

// ════ web/site/core/store.js ════
const { cleanVideo, createStore } = (() => {
// Cihazda (yalnızca bu tarayıcıda) saklanan ayarlar, izleme geçmişi ve favoriler.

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
function cleanVideo(v) {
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

function createStore(storage) {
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
  const SHOWN_LIMIT = 300;
  const COLLECTION_LIMIT = 50, COLLECTION_SIZE = 500, NAME_MAX = 40;
  const cleanName = (x) => String(x ?? '').replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
  const sameName = (a, b) => a.toLocaleLowerCase('tr') === b.toLocaleLowerCase('tr');
  const newId = () => `k${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const writeCollections = (list) => write('vitrin.collections', list);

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

    // Ana sayfada üstte gösterilen videolar: sonraki açılışta arkaya alınırlar (ana sayfa tazelenir).
    get shownHome() { return read('vitrin.shownHome', []); },
    markShown(ids) {
      const add = ids.filter((id) => typeof id === 'string');
      const list = add.concat(this.shownHome.filter((id) => !add.includes(id)));
      write('vitrin.shownHome', list.slice(0, SHOWN_LIMIT));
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

    // ---------------------------------------------------------------- özel koleksiyonlar
    // Kullanıcının adlandırdığı listeler: { id, name, videos: [video], createdAt }. Favoriler gibi
    // videonun kendisi saklanır (çevrimdışı da görünsün diye). Bir video birden çok koleksiyonda olabilir.
    get collections() { return read('vitrin.collections', []); },
    collection(id) { return this.collections.find((c) => c.id === id) || null; },
    /** Ad geçersizse ya da aynı adda koleksiyon varsa hata fırlatır. */
    createCollection(name) {
      const n = cleanName(name);
      const list = this.collections;
      if (!n) throw new Error('Koleksiyon adı boş olamaz.');
      if (list.some((c) => sameName(c.name, n))) throw new Error('Bu adda bir koleksiyon zaten var.');
      if (list.length >= COLLECTION_LIMIT) throw new Error(`En fazla ${COLLECTION_LIMIT} koleksiyon oluşturulabilir.`);
      const col = { id: newId(), name: n, videos: [], createdAt: Date.now() };
      writeCollections(list.concat([col]));
      return col;
    },
    renameCollection(id, name) {
      const n = cleanName(name);
      if (!n) throw new Error('Koleksiyon adı boş olamaz.');
      if (this.collections.some((c) => c.id !== id && sameName(c.name, n))) throw new Error('Bu adda bir koleksiyon zaten var.');
      writeCollections(this.collections.map((c) => (c.id === id ? { ...c, name: n } : c)));
    },
    /** Siler; "Geri al" için { col, index } döner. */
    deleteCollection(id) {
      const list = this.collections;
      const index = list.findIndex((c) => c.id === id);
      if (index < 0) return null;
      writeCollections(list.filter((c) => c.id !== id));
      return { col: list[index], index };
    },
    restoreCollection(snap) {
      if (!snap || this.collection(snap.col.id)) return;
      const list = this.collections.slice();
      list.splice(Math.min(snap.index, list.length), 0, snap.col);
      writeCollections(list);
    },
    inCollection(id, v) { return !!this.collection(id)?.videos.some((x) => x.id === v.id); },
    /** Videoyu koleksiyona ekler ya da çıkarır; eklendiyse true. */
    toggleInCollection(id, v) {
      let added = false;
      writeCollections(this.collections.map((c) => {
        if (c.id !== id) return c;
        const has = c.videos.some((x) => x.id === v.id);
        added = !has;
        return { ...c, videos: has ? c.videos.filter((x) => x.id !== v.id) : [v].concat(c.videos).slice(0, COLLECTION_SIZE) };
      }));
      return added;
    },
    /** Favorilerde ya da herhangi bir koleksiyonda duran tüm videolar (tekil); çevrimdışı kapaklar için. */
    get savedVideos() {
      const out = new Map();
      for (const v of this.favorites) out.set(v.id, v);
      for (const c of this.collections) for (const v of c.videos) if (!out.has(v.id)) out.set(v.id, v);
      return [...out.values()];
    },

    // ---------------------------------------------------------------- yedekleme
    // iOS, uzun süre açılmayan ana ekran uygulamalarının verisini silebilir: favoriler, geçmiş,
    // aramalar ve ayarlar tek bir JSON dosyasına yedeklenip geri yüklenebilir.
    exportData() {
      const { ageConfirmed, ...settings } = this.settings;
      void ageConfirmed;   // yaş onayı yedeğe girmez: her cihazda ayrıca onaylanır
      return { app: 'vitrin', version: 1, exportedAt: new Date().toISOString(),
        settings, favorites: this.favorites, collections: this.collections, recent: this.recent, history: history.slice(), searches: this.searches };
    },

    /** Yedeği mevcut verilerle birleştirir (listeler birleşir, ayarlar yedektekiyle değişir). Geçersizse hata fırlatır. */
    importData(data) {
      if (!data || typeof data !== 'object' || data.app !== 'vitrin' || data.version !== 1) throw new Error('Bu dosya bir Vitrin yedeği değil.');
      const arr = (x) => (Array.isArray(x) ? x : []);
      const added = { favorites: 0, collections: 0, recent: 0, history: 0, searches: 0 };

      const favs = this.favorites.slice();
      const favIds = new Set(favs.map((f) => f.id));
      for (const v of arr(data.favorites).slice(0, FAVORITE_LIMIT).map(cleanVideo)) {
        if (v && !favIds.has(v.id)) { favs.push(v); favIds.add(v.id); added.favorites++; }
      }
      write('vitrin.favorites', favs.slice(0, FAVORITE_LIMIT));

      // Koleksiyonlar ada göre birleşir: aynı adlı koleksiyona yalnızca eksik videolar eklenir.
      const cols = this.collections.map((c) => ({ ...c, videos: c.videos.slice() }));
      for (const x of arr(data.collections).slice(0, COLLECTION_LIMIT)) {
        const name = x && typeof x.name === 'string' ? cleanName(x.name.slice(0, 200)) : '';
        if (!name) continue;
        let col = cols.find((c) => sameName(c.name, name));
        if (!col) {
          if (cols.length >= COLLECTION_LIMIT) continue;
          col = { id: newId(), name, videos: [], createdAt: count(x.createdAt, 1e14) || Date.now() };
          cols.push(col); added.collections++;
        }
        const ids = new Set(col.videos.map((v) => v.id));
        for (const v of arr(x.videos).slice(0, COLLECTION_SIZE).map(cleanVideo)) {
          if (v && !ids.has(v.id) && col.videos.length < COLLECTION_SIZE) { col.videos.push(v); ids.add(v.id); }
        }
      }
      writeCollections(cols);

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

return { cleanVideo, createStore };
})();

// ════ web/site/core/browse.js ════
const { HOME_SHOWN_TOP, REQUEST_TIMEOUT_MS, createBrowser } = (() => {
// Arama denetleyicisi: tüm kaynaklarda arar; sonuçları birleştirir, süzer, sıralar.
// Arayüzden bağımsızdır (Node'da test edilebilir); değişiklikleri onChange ile bildirir.
// Swift çekirdeğindeki BrowseModel ile aynı kurallar:
// - kaynak başına en fazla 2 eşzamanlı istek, kısa süreli önbellek (scheduler.js)
// - yeni arama başlayınca eski aramanın istekleri iptal edilir
// - sonuç vermeyen ya da hata veren kaynak-sorgu çifti sonraki sayfalarda tekrar sorulmaz
// - kaynak başına süre / sonuç / hata ölçülür (Ayarlar > Kaynak durumu)






const MAX_EMPTY_PAGES = 3;
/** Ana sayfada üstte gösterilen bu kadar video "gösterildi" sayılır; sonraki açılışta arkaya alınır. */
const HOME_SHOWN_TOP = 12;
/** Tek bir isteğin en uzun süresi. Engelli bir site bağlantıyı asılı bırakırsa arama onu beklemez. */
const REQUEST_TIMEOUT_MS = 12000;

function createBrowser({ net, store, getProviders, onChange = () => {}, cache = new SearchCache(), requestTimeoutMs = REQUEST_TIMEOUT_MS,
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

return { HOME_SHOWN_TOP, REQUEST_TIMEOUT_MS, createBrowser };
})();

// Hata metinleri: telefonda aracı yok, istekler doğrudan gider.
function describeError(e) {
  if (e instanceof BlockedError) return `${e.host} arama sonucu yerine engel sayfası döndürdü. VPN/DNS açıkken ⟳ ile yenile.`;
  if (e instanceof RelayNeededError) return 'Bu kaynak şu an okunamıyor.';
  if (e instanceof HttpError || e instanceof TimeoutError || e instanceof SyntaxError || (e && e.name === 'AbortError')) return describeErrorWeb(e);
  const mesaj = String((e && e.message) || e || '');
  if (/[çğıöşüÇĞİÖŞÜ]/.test(mesaj)) return mesaj;   // kaynaklardan gelen Türkçe açıklama
  return `Bağlantı kurulamadı — site engelli olabilir. VPN/DNS açıkken tekrar dene.${mesaj ? ` (${mesaj})` : ''}`;
}
if (globalThis.__VITRIN_TEST) {
  globalThis.__VITRIN_CEKIRDEK = { URL, URLSearchParams, AbortController, sha256Hex, isGay, isAllowed, describeError, BlockedError };
}

// ── Vitrin · iPhone (Scriptable) ──────────────────────────────────────────────────────────
// Bu bölüm vitrin/scriptable/paketle.mjs ile web çekirdeğinin (vitrin/web/site/core: kaynaklar,
// güvenlik filtreleri, arama, yinelenen birleştirme, favoriler) ARKASINA eklenir. Çekirdek
// değiştirilmeden kullanılır; burada yalnızca arayüz, depolama ve ağ var.
//
// Sunucu yok: tüm istekler telefondan doğrudan gider (Scriptable'da tarayıcı kısıtı/CORS yoktur),
// bu yüzden web sürümünde Cloudflare'i engelleyen XVideos / XNXX / Eporner da burada çalışır.
// Her zaman süzülenler (ayardan kapatılamaz): reşit olmayanları çağrıştıran içerik, hayvan,
// çizim/hentai ve gay içerik.

const SURUM = 'iphone-2';
const GUNCELLEME_ADRESI = 'https://raw.githubusercontent.com/volkandoyran/gstack-artifacts-volka/refs/heads/claude/ios-content-aggregator-jq6lq9/vitrin/scriptable/Vitrin.js';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const DM = FileManager.local();
const KLASOR = DM.joinPath(DM.documentsDirectory(), 'vitrin');
const VERI_YOL = DM.joinPath(KLASOR, 'veri.json');
const SIFRE_ANAHTARI = 'vitrin.sifre';

// ── Depolama: web sürümündeki localStorage yerine tek bir JSON dosyası (yalnızca bu telefonda) ──
function dosyaDeposu() {
  let veri = {};
  try { if (DM.fileExists(VERI_YOL)) veri = JSON.parse(DM.readString(VERI_YOL)) || {}; } catch (e) { veri = {}; }
  const kaydet = () => {
    if (!DM.fileExists(KLASOR)) DM.createDirectory(KLASOR, true);
    DM.writeString(VERI_YOL, JSON.stringify(veri));
  };
  return {
    getItem: (k) => (Object.prototype.hasOwnProperty.call(veri, k) ? veri[k] : null),
    setItem(k, v) { veri[k] = String(v); kaydet(); },
    removeItem(k) { delete veri[k]; kaydet(); },
  };
}

// ── Ağ: telefondan doğrudan (aracı yok) ─────────────────────────────────────────────────────
const iptalHatasi = () => Object.assign(new Error('İptal edildi'), { name: 'AbortError' });

async function istek(adres, { method = 'GET', body = null, headers = {}, signal = null, sure = 15 } = {}) {
  if (signal && signal.aborted) throw iptalHatasi();
  const r = new Request(adres);
  r.method = method;
  r.headers = { 'User-Agent': UA, 'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8', ...headers };
  if (body != null) r.body = body;
  r.timeoutInterval = sure;
  const is = r.loadString().then((metin) => ({ durum: (r.response && r.response.statusCode) || 0, metin: metin == null ? '' : String(metin) }));
  if (!signal) return is;
  return new Promise((coz, reddet) => {
    const iptal = () => reddet(iptalHatasi());
    signal.addEventListener('abort', iptal);
    is.then((x) => { signal.removeEventListener('abort', iptal); coz(x); },
      (e) => { signal.removeEventListener('abort', iptal); reddet(e); });
  });
}

const net = {
  // Web çekirdeğinde "aracı var" demek "her siteye erişilebilir" demektir; burada istekler zaten
  // telefondan doğrudan gittiği için her kaynak kullanılabilir.
  relayBase: 'telefon',
  get hasRelay() { return true; },
  async text(adres, { method = 'GET', form = null, json = null, referer = null, signal = null } = {}) {
    const headers = {};
    let body = null;
    if (form) {
      body = new URLSearchParams(form).toString();
      headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
      headers['X-Requested-With'] = 'XMLHttpRequest';
    } else if (json) {
      body = JSON.stringify(json);
      headers['Content-Type'] = 'application/json';
    }
    if (referer) headers.Referer = referer;
    const r = await istek(adres, { method, body, headers, signal });
    if (r.durum && (r.durum < 200 || r.durum >= 300)) throw new HttpError(r.durum, new URL(adres).host);
    return r.metin;
  },
  async json(adres, secenek) {
    const metin = await net.text(adres, secenek);
    try { return JSON.parse(metin); } catch (e) {
      if (/^\s*</.test(metin)) throw new BlockedError(new URL(adres).host);
      throw e;
    }
  },
  imageProxyURL: () => null,
  videoProxyURL: (adres) => adres || null,
  asset: (adres) => adres,
};

// ── Çekirdek ────────────────────────────────────────────────────────────────────────────
const store = createStore(dosyaDeposu());
const getProviders = () => builtInProviders().concat(store.settings.customSites.map(wordpress));
const kaynakAdi = (id) => (getProviders().find((p) => p.id === id) || {}).name || id;
const gosterilebilir = (v) => v && isAllowed(v) && !isAnimated(v) && !isGay(v);
let durumZamanlayici = null;
const browser = createBrowser({
  net, store, getProviders,
  onChange: () => {
    // Canlı durum (bekleyen kaynaklar) en fazla 4 kez/sn güncellenir
    if (durumZamanlayici) return;
    durumZamanlayici = setTimeout(() => { durumZamanlayici = null; if (D.gorunum === 'kesfet') js(`durum(${JSON.stringify(durumMetni())})`); }, 250);
  },
});

// ── Görseller: Scriptable indirir, sayfaya data: adresi olarak konur ────────────────────────
// (Bazı görsel sunucuları telefonda engelli olabiliyor ya da http; WebView'in kendisi bağlanmaz.)
const GORSEL = new Map();
async function gorselGetir(adres) {
  if (!adres || !/^https?:\/\//i.test(adres)) return '';
  if (GORSEL.has(adres)) return GORSEL.get(adres);
  let sonuc = '';
  try {
    const r = new Request(adres);
    r.headers = { 'User-Agent': UA, Accept: 'image/*' };
    r.timeoutInterval = 20;
    const veri = await r.load();
    const kod = (r.response && r.response.statusCode) || 0;
    const tur = String((r.response && r.response.mimeType) || '').toLowerCase();
    const mime = /^image\/(jpeg|jpg|png|gif|webp)$/.test(tur) ? tur.replace('jpg', 'jpeg') : (!tur ? 'image/jpeg' : '');
    if (veri && mime && (!kod || (kod >= 200 && kod < 300))) sonuc = `data:${mime};base64,${veri.toBase64String()}`;
  } catch (e) { /* görsel yoksa yer tutucu kalır */ }
  if (sonuc) {
    GORSEL.set(adres, sonuc);
    if (GORSEL.size > 250) GORSEL.delete(GORSEL.keys().next().value);
  }
  return sonuc;
}
/** [[sıra, adres]] listesini 6'şar indirir; geldikçe 8'erli gruplar hâlinde sayfaya koyar. */
async function gorselleriYukle(liste) {
  const cizim = D.cizim;
  const kuyruk = liste.filter(([, a]) => a);
  let bekleyen = {};
  let sayi = 0;
  const bosalt = async () => {
    if (!sayi || cizim !== D.cizim) return;
    const m = bekleyen;
    bekleyen = {}; sayi = 0;
    await js(`gorsel(${JSON.stringify(m)})`);
  };
  await Promise.all(Array.from({ length: Math.min(6, kuyruk.length) }, async () => {
    while (kuyruk.length && cizim === D.cizim) {
      const [i, adres] = kuyruk.shift();
      const d = await gorselGetir(adres);
      if (d) { bekleyen[i] = d; sayi++; }
      if (sayi >= 8) await bosalt();
    }
  }));
  await bosalt();
}

// ── HTML ──────────────────────────────────────────────────────────────────────────────────
const k = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const git = (eylem, p = {}) => `cv://${eylem}?${Object.entries(p).map(([a, b]) => `${a}=${encodeURIComponent(b)}`).join('&')}`;

const STIL = `
:root{--bg:#101216;--s1:#171b22;--s2:#1d222b;--s3:#252c37;--text:#f4f5f7;--muted:#9ba4b2;--accent:#f05a67;--ok:#38b889;--warn:#e7a94b;--line:rgba(255,255,255,.08)}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;background:var(--bg);color:var(--text);font:15px/1.4 -apple-system,system-ui,sans-serif;-webkit-text-size-adjust:100%}
a{color:inherit;text-decoration:none}
header{position:sticky;top:0;z-index:5;background:rgba(16,18,22,.94);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);padding:calc(env(safe-area-inset-top) + 8px) 12px 8px;border-bottom:1px solid var(--line)}
.ust{display:flex;align-items:center;gap:8px}.logo{font-weight:800;font-size:1.2rem;flex:1;letter-spacing:-.02em}.logo b{color:var(--accent)}
.ikon{display:inline-flex;align-items:center;justify-content:center;min-width:40px;height:40px;border-radius:12px;background:var(--s2);font-size:1.05rem}
form{display:flex;gap:6px;margin-top:8px}
input[type=search]{flex:1;min-width:0;height:42px;padding:0 12px;border-radius:12px;border:1px solid var(--line);background:var(--s2);color:inherit;font:inherit;-webkit-appearance:none}
button,.btn{display:inline-flex;align-items:center;justify-content:center;min-height:42px;border:0;border-radius:12px;padding:0 16px;background:var(--accent);color:#16080a;font:inherit;font-weight:700}
.btn.ikincil{background:var(--s3);color:var(--text)}
.cipler{display:flex;gap:6px;overflow-x:auto;padding:8px 0 2px;scrollbar-width:none}.cipler::-webkit-scrollbar{display:none}
.cip{flex:none;display:inline-flex;align-items:center;min-height:34px;padding:0 12px;border-radius:999px;background:var(--s2);color:var(--muted);font-size:.85rem;border:1px solid var(--line)}
.cip.on{background:var(--accent);color:#16080a;border-color:transparent;font-weight:700}
.satir{display:flex;align-items:center;gap:8px;padding:8px 12px 0}
select{height:34px;border-radius:10px;background:var(--s2);color:var(--text);border:1px solid var(--line);font:inherit;font-size:.85rem;padding:0 8px}
.durum{color:var(--muted);font-size:.8rem;flex:1;min-width:0}
.hata{color:#ff8f99}
.izgara{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;padding:10px 12px}
@media (min-width:700px){.izgara{grid-template-columns:repeat(3,1fr)}}
.kart{position:relative;background:var(--s1);border-radius:14px;overflow:hidden;border:1px solid var(--line)}
.kapak{position:relative;display:block;aspect-ratio:16/9;background:var(--s2)}
.kapak img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:0;transition:opacity .25s}.kapak img.ok{opacity:1}
.sure{position:absolute;right:6px;bottom:6px;background:rgba(0,0,0,.75);border-radius:6px;padding:1px 6px;font-size:.72rem;font-weight:600}
.izlendi{position:absolute;left:6px;bottom:6px;background:rgba(0,0,0,.75);border-radius:6px;padding:1px 6px;font-size:.7rem;color:var(--muted)}
.bilgi{display:block;padding:8px 10px 10px}
.baslik{font-size:.85rem;font-weight:600;line-height:1.3;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.meta{color:var(--muted);font-size:.72rem;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fav{position:absolute;top:6px;right:6px;width:36px;height:36px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.55);font-size:1rem;color:#fff}
.fav.on{color:var(--accent)}
.bos{color:var(--muted);text-align:center;padding:48px 24px}
#daha{display:flex;justify-content:center;padding:6px 12px 20px}
.sekmeler{position:fixed;left:0;right:0;bottom:0;z-index:6;display:flex;background:rgba(23,27,34,.96);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);border-top:1px solid var(--line);padding-bottom:env(safe-area-inset-bottom)}
.sekmeler a{flex:1;display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 0 6px;color:var(--muted);font-size:.68rem}
.sekmeler a span{font-size:1.15rem}.sekmeler a.on{color:var(--accent)}
main{padding-bottom:calc(76px + env(safe-area-inset-bottom))}
#oynatici{position:fixed;inset:0;z-index:20;background:var(--bg);display:none;flex-direction:column;overflow-y:auto;padding-top:env(safe-area-inset-top)}
#oynatici.acik{display:flex}
.o-ust{display:flex;align-items:center;gap:8px;padding:8px 12px}.o-ust .baslik{flex:1;font-size:.95rem}
.ekran{position:relative;width:100%;aspect-ratio:16/9;background:#000}
.ekran video,.ekran iframe{position:absolute;inset:0;width:100%;height:100%;border:0;background:#000}
.ekran .not{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:16px;color:var(--muted)}
.o-govde{padding:10px 12px 40px}.o-govde h3{font-size:.72rem;color:var(--muted);text-transform:uppercase;letter-spacing:.06em;margin:16px 0 6px;font-weight:600}
.dugmeler{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}.dugmeler .btn{flex:1 1 auto;white-space:nowrap;font-size:.85rem;padding:0 12px}
.etiket{display:inline-block;margin:3px 3px 0 0;padding:4px 9px;border-radius:999px;background:var(--s2);font-size:.78rem;color:var(--muted)}
.ayar{padding:4px 12px 24px}.ayar h2{font-size:.75rem;color:var(--muted);text-transform:uppercase;letter-spacing:.06em;margin:20px 4px 8px;font-weight:600}
.grup{background:var(--s1);border:1px solid var(--line);border-radius:14px;overflow:hidden}
.grup a,.grup div.s{display:flex;align-items:center;gap:10px;min-height:50px;padding:10px 14px;border-top:1px solid var(--line)}
.grup > :first-child{border-top:0}.grup .t{flex:1;min-width:0}.grup small{display:block;color:var(--muted);font-size:.75rem;margin-top:2px}
.anahtar{flex:none;width:46px;height:28px;border-radius:999px;background:var(--s3);position:relative}
.anahtar::after{content:'';position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:left .15s}
.anahtar.on{background:var(--ok)}.anahtar.on::after{left:21px}
.deger{color:var(--muted);font-size:.85rem}.tehlike{color:#ff8f99}
.not-kutu{color:var(--muted);font-size:.78rem;padding:10px 4px}
.yeni{margin:10px 12px 0;padding:10px 12px;border-radius:12px;background:rgba(56,184,137,.12);border:1px solid rgba(56,184,137,.35);font-size:.85rem}
`;

// Sayfanın kendi küçük betiği: kart ekleme, görsel koyma, oynatıcı, sonsuz kaydırma.
// Scriptable ile tek bağı cv:// adresleridir (WebView bunları açmaz, Scriptable yakalar).
const BETIK = `
var bekliyor=false;
function $(i){return document.getElementById(i)}
function durum(t){var e=$('durum');if(e)e.innerHTML=t}
function ekle(html,d,daha){var g=$('izgara');if(g){if(html)g.insertAdjacentHTML('beforeend',html);}durum(d);var b=$('daha');if(b)b.style.display=daha?'flex':'none';bekliyor=false;gozle()}
function gorsel(m){for(var i in m){var e=$('g'+i);if(e){e.src=m[i];e.className='ok'}}}
function oynaticiAc(h){var o=$('oynatici');o.innerHTML=h;o.className='acik';o.scrollTop=0;document.body.style.overflow='hidden'}
function oynaticiKapat(){var o=$('oynatici');o.className='';o.innerHTML='';document.body.style.overflow=''}
function favIsaret(i,on){var e=$('f'+i);if(e){e.className='fav'+(on?' on':'');e.textContent=on?'♥':'♡'}}
function git(u){location.href=u}
var gozlemci=null;
function gozle(){var b=$('daha');if(!b||!('IntersectionObserver' in window))return;if(gozlemci)gozlemci.disconnect();
gozlemci=new IntersectionObserver(function(x){if(x[0].isIntersecting&&!bekliyor&&b.style.display!=='none'){bekliyor=true;git('cv://daha?')}},{rootMargin:'800px'});gozlemci.observe(b)}
document.addEventListener('DOMContentLoaded',gozle);
`;

function sayfa(govde) {
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; media-src https: http: blob:; frame-src https: http:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action cv:">
<meta name="referrer" content="no-referrer"><title>Vitrin</title><style>${STIL}</style><script>${BETIK}</script></head><body>${govde}</body></html>`;
}

const SEKMELER = [['kesfet', '▦', 'Keşfet'], ['favoriler', '♥', 'Favoriler'], ['gecmis', '◷', 'Geçmiş'], ['ayarlar', '⚙', 'Ayarlar']];
const sekmeler = () => `<nav class="sekmeler">${SEKMELER.map(([id, ik, ad]) => `<a class="${D.gorunum === id ? 'on' : ''}" href="${git('sekme', { s: id })}"><span>${ik}</span>${ad}</a>`).join('')}</nav>`;

function kart(v, i) {
  const fav = store.isFavorite(v);
  const meta = [kaynakAdi(v.providerID), v.views ? `${compact(v.views)} izlenme` : '', v.maxHeight >= 720 ? `${v.maxHeight}p` : '']
    .filter(Boolean).join(' · ');
  const ek = D.gorunum === 'kesfet' ? (browser.state.alternates.get(v.id) || []).length : 0;
  return `<div class="kart"><a class="kapak" href="${git('oynat', { i })}"><img id="g${i}" alt="">${v.durationSec ? `<span class="sure">${clock(v.durationSec)}</span>` : ''}${store.isWatched(v) ? '<span class="izlendi">İzlendi</span>' : ''}</a>
<a class="bilgi" href="${git('oynat', { i })}"><span class="baslik">${k(v.title)}</span><span class="meta">${k(meta)}${ek ? ` · +${ek} kaynak` : ''}</span></a>
<a class="fav${fav ? ' on' : ''}" id="f${i}" href="${git('favori', { i })}" aria-label="Favori">${fav ? '♥' : '♡'}</a></div>`;
}

function durumMetni() {
  const S = browser.state;
  const parcalar = [];
  if (S.loading && S.pending.length) parcalar.push(`Bekleniyor: ${k(S.pending.join(', '))}`);
  else if (S.loading) parcalar.push('Yükleniyor…');
  else parcalar.push(`${S.videos.length} video`);
  if (S.hiddenDuplicates) parcalar.push(`${S.hiddenDuplicates} yinelenen birleşti`);
  if (S.hiddenWatched) parcalar.push(`${S.hiddenWatched} izlenen gizli`);
  const hatalar = Object.entries(S.failures);
  let s = parcalar.join(' · ');
  if (hatalar.length) s += `<br><span class="hata">${hatalar.map(([ad, m]) => `${k(ad)}: ${k(m)}`).join('<br>')}</span>`;
  return s;
}

function kesfetHtml() {
  const S = browser.state;
  const cipler = CATEGORIES.map((c) => `<a class="cip${S.selected.has(c.id) ? ' on' : ''}" href="${git('kategori', { id: c.id })}">${k(c.title)}</a>`).join('');
  const siralama = SORTS.map((s) => `<option value="${s.id}"${S.sort === s.id ? ' selected' : ''}>${s.id === 'relevance' && browser.state.selected.size === 0 && !S.freeText.trim() ? 'Önerilen' : k(s.title)}</option>`).join('');
  const birlestir = S.selected.size > 1
    ? `<select onchange="git('cv://birlestir?m='+this.value)"><option value="all"${S.combine === 'all' ? ' selected' : ''}>Hepsi (VE)</option><option value="any"${S.combine === 'any' ? ' selected' : ''}>Herhangi (VEYA)</option></select>` : '';
  const yeni = D.yeniSurum ? `<a class="yeni" style="display:block" href="${git('guncelle')}">Yeni sürüm var (${k(D.yeniSurum)}). Güncellemek için dokun.</a>` : '';
  return sayfa(`<header><div class="ust"><a class="logo" href="${git('ana')}">Vit<b>rin</b></a>
<a class="ikon" href="${git('yenile')}" aria-label="Yenile">⟳</a><a class="ikon" href="${git('kapat')}" aria-label="Kapat">✕</a></div>
<form action="cv://ara" method="get"><input name="q" type="search" value="${k(S.freeText)}" placeholder="Ara (Türkçe ya da İngilizce)" autocorrect="off" autocapitalize="off" spellcheck="false"><button type="submit">Ara</button></form>
<div class="cipler">${cipler}</div></header>
<main>${yeni}<div class="satir"><span class="durum" id="durum">${durumMetni()}</span>${birlestir}<select onchange="git('cv://sirala?s='+this.value)">${siralama}</select></div>
<section class="izgara" id="izgara"></section><div id="daha" style="display:none"><a class="btn ikincil" href="${git('daha')}">Daha fazla</a></div></main>
${sekmeler()}<div id="oynatici"></div>`);
}

function listeHtml(baslik, liste, bosMetin) {
  return sayfa(`<header><div class="ust"><span class="logo">${k(baslik)}</span><a class="ikon" href="${git('kapat')}" aria-label="Kapat">✕</a></div></header>
<main>${liste.length ? `<section class="izgara" id="izgara">${liste.map(kart).join('')}</section>` : `<p class="bos">${k(bosMetin)}</p>`}</main>
${sekmeler()}<div id="oynatici"></div>`);
}

function ayarlarHtml() {
  const st = store.settings;
  const anahtar = (on) => `<span class="anahtar${on ? ' on' : ''}"></span>`;
  const kaynaklar = getProviders().map((p) => `<a href="${git('kaynak', { id: p.id })}"><span class="t">${k(p.name)}<small>${p.lang === 'tr' ? 'Türkçe' : 'Yabancı'}${p.site && st.customSites.some((x) => x.id === p.id) ? ' · senin eklediğin' : ''}</small></span>${anahtar(!st.disabled.includes(p.id))}</a>`).join('');
  const siteler = st.customSites.map((s) => `<a href="${git('siteSil', { id: s.id })}"><span class="t">${k(s.name)}<small>${k(s.baseURL)}</small></span><span class="deger tehlike">Sil</span></a>`).join('');
  const seviye = DEDUPE_LEVELS.find((x) => x.id === st.dedupeLevel) || DEDUPE_LEVELS[1];
  return sayfa(`<header><div class="ust"><span class="logo">Ayarlar</span><a class="ikon" href="${git('kapat')}" aria-label="Kapat">✕</a></div></header>
<main class="ayar">
<h2>Kaynaklar</h2><div class="grup">${kaynaklar}</div>
<h2>Kendi sitelerin (WordPress)</h2><div class="grup">${siteler}<a href="${git('siteEkle')}"><span class="t">Site ekle</span><span class="deger">＋</span></a></div>
<h2>Filtreler</h2><div class="grup">
<a href="${git('yinelenen')}"><span class="t">Yinelenenleri birleştir<small>${k(seviye.detail)}</small></span><span class="deger">${k(seviye.title)}</span></a>
<a href="${git('izlenenGizle')}"><span class="t">İzlediklerimi gizle</span>${anahtar(st.hideWatched)}</a>
<a href="${git('gecmisSil')}"><span class="t tehlike">İzleme geçmişini temizle<small>${store.watchedCount} video</small></span></a></div>
<h2>Uygulama</h2><div class="grup">
<a href="${git('sifreDegistir')}"><span class="t">Şifreyi değiştir</span></a>
<a href="${git('guncelle')}"><span class="t">Güncellemeleri denetle<small>Sürüm ${SURUM}${D.yeniSurum ? ` · yeni: ${k(D.yeniSurum)}` : ''}</small></span></a>
<a href="${git('hepsiniSil')}"><span class="t tehlike">Tüm verileri sil<small>Favoriler, geçmiş, ayarlar ve şifre</small></span></a></div>
<p class="not-kutu">Her şey bu telefonda çalışır; sunucu yok. Favoriler ve geçmiş yalnızca bu telefonda, şifrenin yalnızca özeti Anahtar Zinciri'nde saklanır.<br><br>
Reşit olmayanları çağrıştıran içerik, hayvan, çizim/hentai ve gay içerik her zaman süzülür; bu ayar kapatılamaz.<br><br>
Uygulama kendi DNS'ini ya da VPN'ini kullanmaz; telefonun ayarları neyse o geçerlidir. Bir kaynak hata veriyorsa VPN/DNS'i açıp ⟳ ile yenile.</p>
</main>${sekmeler()}`);
}

// ── Oynatıcı ───────────────────────────────────────────────────────────────────────────────
// Oynatıcı çerçevesinin (gömülü oynatıcı) yalnızca kendi sitesine gitmesine izin verilir; reklamların
// başka sitelere yönlendirmesi engellenir.
const izinliAlanlar = new Set();
const kok = (host) => String(host || '').toLowerCase().split('.').slice(-2).join('.');

function oynaticiHtml() {
  const O = D.oynatilan;
  const v = O.kaynaklar[O.kaynakNo];
  const kn = O.kaynak;
  const guvenli = (a) => (typeof a === 'string' && /^https?:\/\//i.test(a) ? a : '');
  let ekran;
  if (!kn) ekran = '<div class="not">Hazırlanıyor…</div>';
  else if (kn.hata) ekran = `<div class="not hata">${k(kn.hata)}</div>`;
  else if (kn.videos && !O.gomulu) {
    const s = kn.videos[O.kalite] || kn.videos[0];
    ekran = guvenli(s.url) ? `<video src="${k(s.url)}" controls playsinline autoplay preload="auto"></video>` : '<div class="not hata">Video adresi geçersiz.</div>';
  } else {
    const cerceve = guvenli(kn.embed || kn.fallback);
    ekran = cerceve ? `<iframe src="${k(cerceve)}" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen></iframe>` : '<div class="not hata">Oynatıcı adresi geçersiz.</div>';
  }
  const kaliteler = kn && kn.videos && !O.gomulu
    ? `<h3>Kalite</h3><div class="cipler">${kn.videos.map((x, j) => `<a class="cip${j === O.kalite ? ' on' : ''}" href="${git('kalite', { j })}">${k(x.label)}</a>`).join('')}</div>` : '';
  const kaynakSec = O.kaynaklar.length > 1
    ? `<h3>Kaynak</h3><div class="cipler">${O.kaynaklar.map((x, j) => `<a class="cip${j === O.kaynakNo ? ' on' : ''}" href="${git('kaynakSec', { j })}">${k(kaynakAdi(x.providerID))}</a>`).join('')}</div>` : '';
  const fav = store.isFavorite(O.kaynaklar[0]);
  const gomuluDugme = kn && kn.videos && (kn.fallback || O.gomulu)
    ? `<a class="btn ikincil" href="${git('gomulu')}">${O.gomulu ? 'Doğrudan oynat' : 'Sitenin oynatıcısı'}</a>` : '';
  const etiketler = (v.tags || []).slice(0, 16).map((t) => `<span class="etiket">${k(t)}</span>`).join('');
  return `<div class="o-ust"><a class="ikon" href="${git('oynaticiKapat')}" aria-label="Kapat">✕</a><span class="baslik">${k(v.title)}</span></div>
<div class="ekran">${ekran}</div>
<div class="o-govde"><div class="meta">${k(kaynakAdi(v.providerID))}${v.durationSec ? ` · ${clock(v.durationSec)}` : ''}${v.views ? ` · ${compact(v.views)} izlenme` : ''}</div>
<div class="dugmeler"><a class="btn${fav ? '' : ' ikincil'}" id="ofav" href="${git('oynaticiFavori')}">${fav ? '♥ Favoride' : '♡ Favori'}</a>${gomuluDugme}<a class="btn ikincil" href="${git('safari')}">Safari'de aç ↗</a></div>
${kaliteler}${kaynakSec}${etiketler ? `<h3>Etiketler</h3>${etiketler}` : ''}</div>`;
}

async function oynat(i, kaynakNo = 0) {
  const v0 = D.liste[i];
  if (!gosterilebilir(v0)) return;
  const kaynaklar = [v0].concat(D.gorunum === 'kesfet' ? (browser.state.alternates.get(v0.id) || []) : []).filter(gosterilebilir);
  const no = Math.min(kaynakNo, kaynaklar.length - 1);
  const O = D.oynatilan = { i, kaynaklar, kaynakNo: no, kaynak: null, kalite: 0, gomulu: false };
  await js(`oynaticiAc(${JSON.stringify(oynaticiHtml())})`);
  const v = kaynaklar[no];
  const p = getProviders().find((x) => x.id === v.providerID);
  let kaynak;
  try {
    kaynak = p ? await p.playback(v, net) : { hata: 'Bu kaynak artık yok.' };
    if (!kaynak || (!kaynak.videos && !kaynak.embed)) kaynak = { hata: 'Oynatılabilir video bulunamadı.' };
  } catch (e) { kaynak = { hata: describeError(e) }; }
  if (D.oynatilan !== O) return;   // bu arada kapatıldı ya da başka video açıldı
  O.kaynak = kaynak;
  for (const a of [kaynak.embed, kaynak.fallback]) { try { if (a) izinliAlanlar.add(kok(new URL(a).hostname)); } catch (e) { /* yoksay */ } }
  store.markWatched(v0);
  store.saveProgress(v0, 0, v0.durationSec);
  await js(`oynaticiAc(${JSON.stringify(oynaticiHtml())})`);
}

async function oynaticiYenile() {
  if (D.oynatilan) await js(`oynaticiAc(${JSON.stringify(oynaticiHtml())})`);
}

// ── Görünümler ───────────────────────────────────────────────────────────────────────────
const D = { gorunum: 'kesfet', liste: [], cizilen: 0, cizim: 0, oynatilan: null, yeniSurum: null };
const wv = new WebView();
let aramaNo = 0;

async function js(kod) {
  try { return await wv.evaluateJavaScript(kod, false); } catch (e) { return null; }
}

async function goster(html) {
  D.cizim++;
  D.oynatilan = null;
  await wv.loadHTML(html);
}

async function kesfetCiz() {
  D.gorunum = 'kesfet';
  await goster(kesfetHtml());
  D.cizilen = 0;
  await yeniKartlariEkle();
}

/** Keşfet listesine henüz çizilmemiş videoları ekler ve kapaklarını yükler. */
async function yeniKartlariEkle() {
  if (D.gorunum !== 'kesfet') return;
  const S = browser.state;
  const bas = D.cizilen;
  const yeni = S.videos.slice(bas);
  D.liste = S.videos;
  D.cizilen = S.videos.length;
  const daha = !S.loading && browser.canLoadMore;
  const bos = !S.loading && !S.videos.length ? '<p class="bos" style="grid-column:1/-1">Sonuç yok. Başka bir arama ya da kategori dene.</p>' : '';
  await js(`ekle(${JSON.stringify(yeni.map((v, j) => kart(v, bas + j)).join('') + bos)}, ${JSON.stringify(durumMetni())}, ${daha})`);
  gorselleriYukle(yeni.map((v, j) => [bas + j, v.thumbnail]));
}

async function aramaYap({ bastan = false } = {}) {
  const no = ++aramaNo;
  const is = bastan ? browser.reload() : browser.refresh();
  await kesfetCiz();   // boş ızgara + canlı durum
  await is;
  if (no !== aramaNo || D.gorunum !== 'kesfet') return;
  await yeniKartlariEkle();
}

async function dahaYukle() {
  if (D.gorunum !== 'kesfet' || browser.state.loading || !browser.canLoadMore) { await js('bekliyor=false'); return; }
  const no = aramaNo;
  await browser.loadMore();
  if (no !== aramaNo || D.gorunum !== 'kesfet') return;
  await yeniKartlariEkle();
}

async function listeCiz(gorunum) {
  D.gorunum = gorunum;
  const liste = (gorunum === 'favoriler' ? store.favorites : store.recent.map((e) => e.video)).filter(gosterilebilir);
  await goster(gorunum === 'favoriler'
    ? listeHtml('Favoriler', liste, 'Henüz favori yok. Kartlardaki ♡ ile eklenir.')
    : listeHtml('Geçmiş', liste, 'Henüz izlenen video yok.'));
  D.liste = liste;
  gorselleriYukle(liste.map((v, i) => [i, v.thumbnail]));
}

async function sekmeAc(s) {
  if (s === 'kesfet') {
    if (D.gorunum === 'kesfet') return aramaYap();   // Keşfet'e yeniden dokununca akış tazelenir
    return kesfetCiz();
  }
  if (s === 'ayarlar') { D.gorunum = 'ayarlar'; return goster(ayarlarHtml()); }
  return listeCiz(s);
}

// ── Uyarılar (Alert) ───────────────────────────────────────────────────────────────────────
async function sor(baslik, mesaj, eylemler, { tehlikeli = -1, vazgec = 'Vazgeç' } = {}) {
  const a = new Alert();
  a.title = baslik;
  a.message = mesaj;
  eylemler.forEach((e, i) => (i === tehlikeli ? a.addDestructiveAction(e) : a.addAction(e)));
  if (vazgec) a.addCancelAction(vazgec);
  return a.present();
}

async function siteEkle() {
  const a = new Alert();
  a.title = 'Site ekle';
  a.message = 'WordPress ile çalışan bir video sitesinin alan adını yaz (ör. ornek.com).';
  a.addTextField('Site adı (isteğe bağlı)', '');
  a.addTextField('Alan adı', '');
  a.addAction('Türkçe site');
  a.addAction('Yabancı site');
  a.addCancelAction('Vazgeç');
  const r = await a.present();
  if (r < 0) return;
  const site = customSite(a.textFieldValue(0), a.textFieldValue(1), r === 0 ? 'tr' : 'en');
  const st = store.settings;
  if (!site) { await sor('Eklenmedi', 'Alan adı geçersiz görünüyor.', ['Tamam'], { vazgec: null }); return; }
  if (getProviders().some((p) => p.id === site.id)) { await sor('Eklenmedi', 'Bu site zaten ekli.', ['Tamam'], { vazgec: null }); return; }
  store.update({ customSites: st.customSites.concat([site]) });
}

// ── Şifre ──────────────────────────────────────────────────────────────────────────────────
// Şifrenin kendisi hiçbir yerde saklanmaz: Anahtar Zinciri'nde yalnızca rastgele tuz + SHA-256 özeti.
const sifreKayitli = () => Keychain.contains(SIFRE_ANAHTARI);
const ozet = (sifre, tuz) => sha256Hex(`vitrin:${tuz}:${sifre}`);
function sabitKarsilastir(a, b) {
  if (a.length !== b.length) return false;
  let f = 0;
  for (let i = 0; i < a.length; i++) f |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return f === 0;
}
function sifreDogru(sifre) {
  try {
    const { tuz, ozet: kayitli } = JSON.parse(Keychain.get(SIFRE_ANAHTARI));
    return sabitKarsilastir(ozet(sifre, tuz), kayitli);
  } catch (e) { return false; }
}

async function sifreBelirle({ zorunlu = true } = {}) {
  for (;;) {
    const a = new Alert();
    a.title = zorunlu ? 'Şifre belirle' : 'Yeni şifre';
    a.message = 'Vitrin her açılışta bu şifreyi sorar. Şifre yalnızca bu telefonda, özet olarak saklanır. En az 4 karakter.';
    a.addSecureTextField('Şifre', '');
    a.addSecureTextField('Şifre (tekrar)', '');
    a.addAction('Kaydet');
    if (!zorunlu) a.addCancelAction('Vazgeç');
    const r = await a.present();
    if (r < 0) return false;
    const s1 = a.textFieldValue(0), s2 = a.textFieldValue(1);
    if (s1.length < 4) { await sor('Şifre kısa', 'En az 4 karakter olmalı.', ['Tamam'], { vazgec: null }); continue; }
    if (s1 !== s2) { await sor('Şifreler aynı değil', 'İki kez aynı şifreyi yaz.', ['Tamam'], { vazgec: null }); continue; }
    const tuz = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256).toString(16).padStart(2, '0')).join('');
    Keychain.set(SIFRE_ANAHTARI, JSON.stringify({ tuz, ozet: ozet(s1, tuz) }));
    return true;
  }
}

/** Kilidi açar; açılamazsa false (uygulama kapanır). */
async function kilitAc() {
  if (!sifreKayitli()) return sifreBelirle();
  for (let deneme = 1; ; deneme++) {
    const a = new Alert();
    a.title = 'Vitrin';
    a.message = deneme > 1 ? 'Şifre yanlış. Tekrar dene.' : 'Devam etmek için şifreni gir.';
    a.addSecureTextField('Şifre', '');
    a.addAction('Giriş');
    a.addDestructiveAction('Şifremi unuttum');
    a.addCancelAction('Kapat');
    const r = await a.present();
    if (r < 0) return false;
    if (r === 1) {
      const o = await sor('Şifremi unuttum', 'Şifre geri getirilemez. Sıfırlamak için favoriler, geçmiş ve ayarlar dahil tüm veriler silinir.', ['Her şeyi sil ve sıfırla'], { tehlikeli: 0 });
      if (o === 0) { verileriSil(); return sifreBelirle(); }
      continue;
    }
    if (sifreDogru(a.textFieldValue(0))) return true;
    await new Promise((coz) => setTimeout(coz, 1000));   // tahmin denemelerini yavaşlatır
  }
}

function verileriSil() {
  if (DM.fileExists(VERI_YOL)) DM.remove(VERI_YOL);
  if (Keychain.contains(SIFRE_ANAHTARI)) Keychain.remove(SIFRE_ANAHTARI);
}

// ── Güncelleme: betik kendi yeni sürümünü GitHub'dan indirip kendi dosyasının yerine yazar ─────
async function surumDenetle() {
  try {
    const r = await istek(`${GUNCELLEME_ADRESI}?t=${Date.now()}`, { sure: 15 });
    const m = /const SURUM = '([^']+)'/.exec(r.metin || '');
    // Yalnızca eksiksiz inen dosya kabul edilir (yarım dosya betiği bozar)
    const tam = String(r.metin).trim().endsWith('await calistir();');
    if (r.durum === 200 && m && tam && m[1] !== SURUM) return { surum: m[1], kod: r.metin };
  } catch (e) { /* bağlantı yok */ }
  return null;
}

async function guncelle() {
  const yeni = await surumDenetle();
  if (!yeni) { await sor('Güncel', `Vitrin güncel (sürüm ${SURUM}).`, ['Tamam'], { vazgec: null }); return false; }
  const r = await sor('Yeni sürüm', `Sürüm ${yeni.surum} indirilsin mi? Favorilerin ve ayarların silinmez.`, ['Güncelle']);
  if (r !== 0) return false;
  let yazildi = false;
  let fm = FileManager.local();
  try { const ic = FileManager.iCloud(); if (ic.isFileStoredIniCloud(module.filename)) fm = ic; } catch (e) { /* iCloud kapalı */ }
  try { fm.writeString(module.filename, yeni.kod); yazildi = true; } catch (e) { /* yazılamadı */ }
  await sor(yazildi ? 'Güncellendi' : 'Güncellenemedi',
    yazildi ? 'Vitrin\'i kapatıp yeniden aç.' : 'Dosya yazılamadı. Kurulum adımlarıyla elle güncelleyebilirsin (YEREL-IPHONE.md).', ['Tamam'], { vazgec: null });
  return yazildi;
}

// ── Eylemler (sayfadaki cv:// adresleri) ───────────────────────────────────────────────────
async function eylem(adres) {
  const u = new URL(adres.replace(/^cv:\/\//, 'https://vitrin.yerel/'));
  const ad = u.pathname.replace(/^\/+/, '');
  const p = (x) => u.searchParams.get(x);
  const S = browser.state;
  try {
    switch (ad) {
      case 'kapat': await kapat(); return;
      case 'sekme': await sekmeAc(p('s')); return;
      case 'ana':
        S.selected = new Set(); S.freeText = ''; S.sort = 'relevance';
        await aramaYap(); return;
      case 'yenile': await aramaYap({ bastan: true }); return;
      case 'ara': {
        const q = (p('q') || '').trim().slice(0, 120);
        S.freeText = q;
        if (q) store.addSearch(q);
        await aramaYap(); return;
      }
      case 'kategori': {
        const id = p('id');
        if (S.selected.has(id)) S.selected.delete(id); else if (CATEGORIES.some((c) => c.id === id)) S.selected.add(id);
        await aramaYap(); return;
      }
      case 'sirala': if (SORTS.some((s) => s.id === p('s'))) { S.sort = p('s'); await aramaYap(); } return;
      case 'birlestir': S.combine = p('m') === 'any' ? 'any' : 'all'; await aramaYap(); return;
      case 'daha': await dahaYukle(); return;
      case 'oynat': await oynat(parseInt(p('i'), 10) || 0); return;
      case 'favori': {
        const i = parseInt(p('i'), 10) || 0;
        const v = D.liste[i];
        if (!v) return;
        const on = store.toggleFavorite(v);
        await js(`favIsaret(${i}, ${on})`);
        return;
      }
      case 'oynaticiKapat': D.oynatilan = null; await js('oynaticiKapat()'); return;
      case 'oynaticiFavori': if (D.oynatilan) { const on = store.toggleFavorite(D.oynatilan.kaynaklar[0]); await js(`favIsaret(${D.oynatilan.i}, ${on})`); await oynaticiYenile(); } return;
      case 'kalite': if (D.oynatilan) { D.oynatilan.kalite = parseInt(p('j'), 10) || 0; D.oynatilan.gomulu = false; await oynaticiYenile(); } return;
      case 'gomulu': if (D.oynatilan) { D.oynatilan.gomulu = !D.oynatilan.gomulu; await oynaticiYenile(); } return;
      case 'kaynakSec': if (D.oynatilan) await oynat(D.oynatilan.i, parseInt(p('j'), 10) || 0); return;
      case 'safari': {
        const v = D.oynatilan && D.oynatilan.kaynaklar[D.oynatilan.kaynakNo];
        const hedef = v && (v.pageURL || v.embedURL);
        if (hedef && /^https?:\/\//.test(hedef)) Safari.openInApp(hedef, false);
        return;
      }
      // Ayarlar
      case 'kaynak': {
        const id = p('id');
        const kapali = store.settings.disabled;
        store.update({ disabled: kapali.includes(id) ? kapali.filter((x) => x !== id) : kapali.concat([id]) });
        break;
      }
      case 'siteEkle': await siteEkle(); break;
      case 'siteSil': {
        const site = store.settings.customSites.find((s) => s.id === p('id'));
        if (site && await sor(`“${site.name}” silinsin mi?`, site.baseURL, ['Sil'], { tehlikeli: 0 }) === 0) {
          store.update({ customSites: store.settings.customSites.filter((s) => s.id !== site.id) });
        }
        break;
      }
      case 'yinelenen': store.update({ dedupeLevel: (store.settings.dedupeLevel + 1) % DEDUPE_LEVELS.length }); break;
      case 'izlenenGizle': store.update({ hideWatched: !store.settings.hideWatched }); break;
      case 'gecmisSil':
        if (await sor('İzleme geçmişi silinsin mi?', 'İzlenen işaretleri ve Geçmiş listesi temizlenir.', ['Temizle'], { tehlikeli: 0 }) === 0) store.clearHistory();
        break;
      case 'sifreDegistir': if (await sifreBelirle({ zorunlu: false })) await sor('Şifre değişti', 'Bir sonraki açılışta yeni şifre sorulur.', ['Tamam'], { vazgec: null }); break;
      case 'guncelle': if (await guncelle()) { await kapat(); return; } break;
      case 'hepsiniSil':
        if (await sor('Tüm veriler silinsin mi?', 'Favoriler, geçmiş, ayarlar ve şifre silinir. Geri alınamaz.', ['Hepsini sil'], { tehlikeli: 0 }) === 0) {
          verileriSil();
          await kapat();
          return;
        }
        break;
      default: return;
    }
    if (D.gorunum === 'ayarlar') await goster(ayarlarHtml());
  } catch (e) {
    logError(e);
  }
}

wv.shouldAllowRequest = (req) => {
  const adres = String((req && req.url) || '');
  if (adres.startsWith('cv:')) { eylem(adres); return false; }
  if (adres === 'about:blank' || adres.startsWith('data:') || adres.startsWith('about:srcdoc')) return true;
  // Oynatıcı çerçevesi: yalnızca oynatılan videonun sitesi (reklam yönlendirmeleri engellenir)
  try {
    const u = new URL(adres);
    return /^https?:$/.test(u.protocol) && izinliAlanlar.has(kok(u.hostname));
  } catch (e) { return false; }
};

let kapanis = null;
async function kapat() {
  D.oynatilan = null;
  await wv.loadHTML(sayfa('<p class="bos" style="padding-top:30vh">Vitrin kapandı. Sol üstten pencereyi kapatabilirsin.</p>'));
  Script.complete();
  if (kapanis) kapanis();
}

async function calistir() {
  if (!await kilitAc()) { Script.complete(); return; }
  await wv.loadHTML(sayfa('<p class="bos" style="padding-top:30vh">Yükleniyor…</p>'));
  const acik = wv.present(true);
  const bitti = new Promise((coz) => { kapanis = coz; });
  // Yeni sürüm denetimi arka planda (en fazla günde bir)
  const son = Number(Keychain.contains('vitrin.surumDenetimi') ? Keychain.get('vitrin.surumDenetimi') : 0) || 0;
  if (Date.now() - son > 864e5) {
    surumDenetle().then((y) => {
      Keychain.set('vitrin.surumDenetimi', String(Date.now()));
      if (y) { D.yeniSurum = y.surum; }
    });
  }
  await aramaYap();
  await Promise.race([acik, bitti]);
  Script.complete();
}

await calistir();
