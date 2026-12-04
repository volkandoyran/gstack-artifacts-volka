// Ağ katmanı. Web sürümü tarayıcıda çalıştığı için bir siteden veri okuyabilmesi o sitenin
// CORS izni vermesine bağlıdır. İzin vermeyen siteler için istekler "aracı"dan (relay) geçer:
// aracı, uygulamayla aynı adreste çalışan küçük bir Cloudflare Worker'dır (relay/worker.js).
// Videolar ve oynatıcılar aracıdan geçmez; doğrudan telefondan yüklenir. Tek istisna, dosyalarını
// yalnızca kendi oynatıcılarına veren Türk siteleridir (videoProxyURL).

export class RelayNeededError extends Error {
  constructor() { super('Bu kaynak için aracı gerekli'); this.name = 'RelayNeededError'; }
}

/** Site, aracının (Cloudflare Worker) isteğini engelleme sayfasıyla yanıtladı. */
export class BlockedError extends Error {
  constructor(host) { super(`${host} aracının isteğini engelliyor`); this.name = 'BlockedError'; this.host = host; }
}

/** Arama sonucu yerine gelen engel / yönlendirme sayfası mı? (ör. "Please visit …", JS ile yönlendirme) */
export function looksBlocked(text) {
  const t = String(text).slice(0, 4000);
  return t.length < 4000 && (/please visit/i.test(t) || /location\W*\W*\[?["']?(rep|replace|href)/i.test(t) || /<title>\.?<\/title>/i.test(t));
}

/** Site belirlenen sürede yanıt vermedi (engelli sitelerde bağlantı çoğu zaman sonsuza dek asılı kalır). */
export class TimeoutError extends Error {
  constructor(host) { super(`${host} zamanında yanıt vermedi`); this.name = 'TimeoutError'; this.host = host; }
}

export class HttpError extends Error {
  constructor(status, host) { super(`${host} hata döndürdü (HTTP ${status})`); this.name = 'HttpError'; this.status = status; }
}

export function createNet({ relayBase = null, fetchImpl = (...a) => fetch(...a) } = {}) {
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
export function describeError(e) {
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
