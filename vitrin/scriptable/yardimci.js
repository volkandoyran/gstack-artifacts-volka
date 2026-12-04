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
