// Vitrin — Cloudflare Worker: (1) web uygulamasının dosyalarını sunar, (2) kurulum profilini üretir,
// (3) "aracı" (relay) görevi görür: tarayıcının CORS yüzünden doğrudan okuyamadığı arama
// sayfalarını/API'lerini uygulama adına getirir.
//
// Güvenlik modeli: aracı yalnızca izin listesindeki alan adlarına gider. Bu denetim yalnızca ilk
// adrese değil, her HTTP yönlendirmesine de yeniden uygulanır (yönlendirmeleri fetch değil biz izleriz).
// CORS yalnızca tarayıcıların başka sitelerden yanıtı okumasını engeller; asıl koruma izin listesidir.
// Hiçbir şey saklanmaz, kayıt tutulmaz.
import { buildProfile, buildDnsProfile } from './profile.js';
import { buildSource } from './ipa.js';

const BUILT_IN_HOSTS = [
  'www.pornhub.com', 'api.redtube.com', 'embed.redtube.com', 'www.xvideos.com', 'www.xnxx.com', 'www.eporner.com',
  'www.doeda.com', 'doeda.com', 'doe.customcdn.org', 'www.doeda.one', 'doeda.one',
  // Doeda'nın oynatıcısı (Jet Player): yalnızca video adreslerini veren kaynak servisi için
  'www.canlitvnews3.xyz', 'canlitvnews3.xyz', 'jetplayer.net', 'www.jetplayer.net',
];
// Yalnızca http sunan siteler. Diğer her yere yalnızca https ile gidilir ve https -> http yönlendirmesi reddedilir.
const HTTP_ONLY_SUFFIXES = ['doeda.com', 'customcdn.org'];

const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const SECURITY = { 'X-Robots-Tag': 'noindex, nofollow, noarchive', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
// Uygulamanın kendi sayfaları: yalnızca kendi betikleri çalışır, başka siteler çerçeveye alamaz.
// Görseller, videolar ve oynatıcı çerçeveleri sitelerden doğrudan (https) yüklenir; Eporner ve
// Doeda One API'leri doğrudan okunur (connect-src https:).
export const APP_CSP = [
  "default-src 'self'", "script-src 'self'", "style-src 'self'",
  "img-src 'self' https: data: blob:", "media-src 'self' https: blob:", "frame-src https:",
  "connect-src 'self' https:", "worker-src 'self'", "manifest-src 'self'",
  "object-src 'none'", "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join('; ');
// Aracıdan geçen yabancı içerik (HTML, SVG …) bu sitenin adresinde açılsa bile betik çalıştıramaz.
const PROXIED = { ...SECURITY, 'Content-Security-Policy': "default-src 'none'; sandbox" };

export const LIMITS = {
  timeoutMs: 15000,            // /r ve /img: istek + yanıt gövdesi için toplam süre
  videoTimeoutMs: 20000,       // /v: yalnızca yanıt başlıkları gelene kadar (video akışı kesilmesin)
  maxRedirects: 5,
  maxPostBytes: 64 * 1024,     // Jet Player kaynak isteği birkaç yüz bayttır
  maxRelayBytes: 8 * 1024 * 1024,
  maxImageBytes: 10 * 1024 * 1024,
};

const list = (s) => String(s || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
const hostIn = (host, suffixes) => suffixes.some((s) => host === s || host.endsWith('.' + s));
const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY, ...headers } });

class RelayError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

// ---------------------------------------------------------------- adres denetimi

/** Yerel ağ / bulut metadata / IP adresi gibi asla gidilmemesi gereken ana bilgisayar adları. */
export function isPrivateHost(host) {
  const h = host.toLowerCase().replace(/\.$/, '');
  if (h.startsWith('[') || h.includes(':')) return true;                  // IPv6 sabit adres
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return true;                       // IPv4 sabit adres (URL bunları zaten normalleştirir)
  if (!h.includes('.')) return true;                                        // localhost, intranet adları
  return /(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain|home\.arpa)$/.test(h)
    || h === 'metadata.google.internal';
}

/**
 * Bir hedef adresi politika ile denetler; sorun varsa Türkçe açıklama, yoksa null döndürür.
 * policy = { allows(host), httpOK(host) }
 */
export function checkTarget(url, policy) {
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return 'Yalnızca http/https adresleri.';
  if (url.username || url.password) return 'Kullanıcı adı/parola içeren adreslere izin verilmez.';
  if (url.port !== '') return 'Standart dışı portlara izin verilmez.';
  const host = url.hostname.toLowerCase();
  if (isPrivateHost(host)) return 'Yerel ağ ve IP adreslerine izin verilmez.';
  if (!policy.allows(host)) return `Bu alan adına izin verilmiyor: ${host}`;
  if (url.protocol === 'http:' && !policy.httpOK(host)) return `${host} için yalnızca https kullanılabilir.`;
  return null;
}

/**
 * Yönlendirmeleri tek tek izleyerek getirir: her adımda hedef yeniden denetlenir, en fazla
 * LIMITS.maxRedirects yönlendirme, döngü yok, https -> http yalnızca http sitelerine.
 * 301/302 (POST) ve 303 yönlendirmelerinde tarayıcılar gibi GET'e geçilir ve gövde bırakılır;
 * 307/308 metodu ve gövdeyi korur.
 * Dönen yanıtın gövdesi okunmalı ya da iptal edilmelidir; `done()` zamanlayıcıyı temizler.
 */
export async function guardedFetch(start, init, { policy, upstreamFetch, timeoutMs, maxRedirects = LIMITS.maxRedirects }) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const done = () => clearTimeout(timer);
  let url = start, method = init.method || 'GET', body = init.body;
  const headers = { ...init.headers };
  const visited = new Set();
  try {
    for (let hop = 0; ; hop++) {
      const problem = checkTarget(url, policy);
      if (problem) throw new RelayError(403, problem);
      const key = `${method} ${url.href}`;
      if (visited.has(key)) throw new RelayError(508, 'Yönlendirme döngüsü.');
      visited.add(key);

      const res = await upstreamFetch(url.href, { ...init, method, headers, body, redirect: 'manual', signal: controller.signal });
      const location = [301, 302, 303, 307, 308].includes(res.status) ? res.headers.get('Location') : null;
      if (!location) return { res, done };
      res.body?.cancel().catch(() => {});

      if (hop >= maxRedirects) throw new RelayError(502, 'Çok fazla yönlendirme.');
      let next;
      try { next = new URL(location, url); } catch { throw new RelayError(502, 'Kaynak geçersiz bir yönlendirme döndürdü.'); }
      if (url.protocol === 'https:' && next.protocol === 'http:' && !policy.httpOK(next.hostname.toLowerCase())) {
        throw new RelayError(403, 'Güvenli bağlantıdan güvensiz bağlantıya yönlendirme reddedildi.');
      }
      if ((res.status === 303 && method !== 'HEAD') || ((res.status === 301 || res.status === 302) && method === 'POST')) {
        method = 'GET'; body = undefined;
        delete headers['Content-Type']; delete headers['X-Requested-With'];
      }
      url = next;
    }
  } catch (e) {
    done();
    if (e instanceof RelayError) throw e;
    if (controller.signal.aborted) throw new RelayError(504, `${start.hostname} zamanında yanıt vermedi.`);
    throw new RelayError(502, `${start.hostname} adresine ulaşılamadı.`);
  }
}

/** Yanıt gövdesini en fazla `max` bayt geçirecek şekilde sarar; bittiğinde `onEnd` çağrılır. */
function limitedBody(res, max, onEnd) {
  const declared = Number(res.headers.get('Content-Length'));
  if (declared > max) {
    res.body?.cancel().catch(() => {});
    onEnd();
    throw new RelayError(502, 'Kaynağın yanıtı çok büyük.');
  }
  if (!res.body) { onEnd(); return null; }
  let total = 0;
  return res.body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      total += chunk.byteLength;
      if (total > max) { onEnd(); controller.error(new Error('Yanıt sınırı aşıldı')); }
      else controller.enqueue(chunk);
    },
    flush() { onEnd(); },
  }));
}

/** İstek gövdesini en fazla `max` bayt okur (fazlası 413). */
async function readLimited(request, max) {
  if (Number(request.headers.get('Content-Length')) > max) throw new RelayError(413, 'İstek gövdesi çok büyük.');
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) { await reader.cancel().catch(() => {}); throw new RelayError(413, 'İstek gövdesi çok büyük.'); }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.byteLength; }
  return out;
}

function parseTarget(raw) {
  try { return new URL(raw || ''); } catch { throw new RelayError(400, 'Geçersiz adres.'); }
}

function validReferer(raw) {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    return /^https?:$/.test(u.protocol) && !u.username && !u.password ? u.href : null;
  } catch { return null; }
}

// ---------------------------------------------------------------- CORS

/**
 * İzin verilen kaynak için CORS başlıkları; yabancı bir siteden gelen tarayıcı isteği için null.
 * Origin göndermeyen tarayıcı istekleri (ör. başka sitedeki <img>/<script>) Sec-Fetch-Site ile ayırt edilir.
 */
function corsHeaders(request, env) {
  const origin = request.headers.get('Origin');
  const site = request.headers.get('Sec-Fetch-Site');
  if (!origin) return site === 'cross-site' || site === 'same-site' ? null : { 'Vary': 'Origin' };
  const self = new URL(request.url).origin;
  if (origin !== self && !list(env.ALLOWED_ORIGINS).includes(origin.toLowerCase())) return null;   // yabancı site
  return { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin' };
}

// ---------------------------------------------------------------- /r : arama sayfaları ve API'ler

export async function relay(request, env, upstreamFetch = fetch, limits = LIMITS) {
  const url = new URL(request.url);
  const cors = corsHeaders(request, env);
  if (cors === null) return json({ error: 'Bu adresten kullanılamaz.' }, 403, { 'Vary': 'Origin' });
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' } });
  }
  if (url.searchParams.has('ping')) return json({ vitrin: 'relay' }, 200, cors);
  if (request.method !== 'GET' && request.method !== 'POST') return json({ error: 'Yalnızca GET/POST.' }, 405, { ...cors, 'Allow': 'GET, POST, OPTIONS' });

  const allowed = BUILT_IN_HOSTS.concat(list(env.EXTRA_HOSTS));
  const extra = list(env.EXTRA_HOSTS);
  const policy = {
    allows: (host) => allowed.includes(host),
    // Kullanıcının eklediği siteler http olabilir; bu onun sorumluluğundadır.
    httpOK: (host) => hostIn(host, HTTP_ONLY_SUFFIXES) || extra.includes(host),
  };
  try {
    const target = parseTarget(url.searchParams.get('u'));
    const problem = checkTarget(target, policy);
    if (problem) throw new RelayError(403, `Aracı: ${problem}`);

    const headers = { 'User-Agent': UA, 'Accept': '*/*', 'Accept-Language': 'en-US,en;q=0.9,tr;q=0.8' };
    const ref = validReferer(url.searchParams.get('ref'));
    if (ref) headers['Referer'] = ref;
    const init = { method: request.method, headers };
    if (request.method === 'POST') {
      headers['Content-Type'] = request.headers.get('Content-Type') || 'application/x-www-form-urlencoded';
      headers['X-Requested-With'] = 'XMLHttpRequest';
      init.body = await readLimited(request, limits.maxPostBytes);
    }

    const { res, done } = await guardedFetch(target, init, { policy, upstreamFetch, timeoutMs: limits.timeoutMs, maxRedirects: limits.maxRedirects });
    const type = res.headers.get('Content-Type') || 'application/octet-stream';
    if (/^(video|audio)\//i.test(type) || /mpegurl/i.test(type)) {
      res.body?.cancel().catch(() => {});
      done();
      throw new RelayError(415, 'Videolar aracıdan geçmez.');
    }
    const nullBody = [204, 205, 304].includes(res.status);
    if (nullBody) { res.body?.cancel().catch(() => {}); done(); }
    return new Response(nullBody ? null : limitedBody(res, limits.maxRelayBytes, done), {
      status: res.status,
      headers: { 'Content-Type': type, 'Cache-Control': 'private, max-age=60', 'Cross-Origin-Resource-Policy': 'same-origin', ...PROXIED, ...cors },
    });
  } catch (e) {
    if (e instanceof RelayError) return json({ error: e.message }, e.status, cors);
    return json({ error: 'Aracı isteği işleyemedi.' }, 500, cors);
  }
}

// ---------------------------------------------------------------- /img : video kapakları

// Görsel sunucuları bazı ülkelerde/ağlarda erişime kapalı olduğundan, telefon görseli doğrudan
// alamazsa uygulama onu buradan ister. Yalnızca aşağıdaki alan adlarından (ve alt alan adlarından)
// yalnızca raster resimler geçer; Cloudflare'de bir gün önbellekte tutulur.
const IMAGE_HOST_SUFFIXES = [
  'phncdn.com', 'rdtcdn.com', 'xvideos-cdn.com', 'xnxx-cdn.com', 'eporner.com',
  'doeda.com', 'doeda.one', 'customcdn.org',
];
const IMAGE_REFERERS = { 'phncdn.com': 'https://www.pornhub.com/', 'rdtcdn.com': 'https://www.redtube.com/',
  'xvideos-cdn.com': 'https://www.xvideos.com/', 'xnxx-cdn.com': 'https://www.xnxx.com/', 'eporner.com': 'https://www.eporner.com/' };
const RASTER = /^image\/(jpeg|jpg|pjpeg|png|webp|avif|gif)\b/i;   // SVG betik taşıyabilir: geçmez

// Görseller ve videolar yalnızca bu sitenin sayfalarına gömülebilsin (başka siteler aracıyı kullanamasın).
const embedPolicy = (env) => (list(env.ALLOWED_ORIGINS).length ? 'cross-origin' : 'same-origin');

export async function imageProxy(request, env, upstreamFetch = fetch, limits = LIMITS) {
  if (request.method !== 'GET') return json({ error: 'Yalnızca GET.' }, 405, { 'Allow': 'GET' });
  const suffixes = IMAGE_HOST_SUFFIXES.concat(list(env.EXTRA_HOSTS));
  const extra = list(env.EXTRA_HOSTS);
  const policy = {
    allows: (host) => hostIn(host, suffixes),
    httpOK: (host) => hostIn(host, HTTP_ONLY_SUFFIXES) || hostIn(host, extra),
  };
  try {
    const target = parseTarget(new URL(request.url).searchParams.get('u'));
    const problem = checkTarget(target, policy);
    if (problem) throw new RelayError(403, `Görsel aracısı: ${problem}`);
    const match = suffixes.find((s) => hostIn(target.hostname.toLowerCase(), [s]));
    const headers = { 'User-Agent': UA, 'Accept': 'image/avif,image/webp,image/*;q=0.8' };
    if (IMAGE_REFERERS[match]) headers['Referer'] = IMAGE_REFERERS[match];

    const { res, done } = await guardedFetch(target, { headers, cf: { cacheTtl: 86400, cacheEverything: true } },
      { policy, upstreamFetch, timeoutMs: limits.timeoutMs, maxRedirects: limits.maxRedirects });
    if (!res.ok) {
      res.body?.cancel().catch(() => {});
      done();
      return new Response(null, { status: res.status >= 400 ? res.status : 502, headers: SECURITY });
    }
    const type = res.headers.get('Content-Type') || '';
    if (!RASTER.test(type)) {
      res.body?.cancel().catch(() => {});
      done();
      throw new RelayError(415, 'Yalnızca görseller geçer.');
    }
    return new Response(limitedBody(res, limits.maxImageBytes, done), { status: 200, headers: {
      'Content-Type': type, 'Cache-Control': 'public, max-age=86400', 'Cross-Origin-Resource-Policy': embedPolicy(env), ...PROXIED } });
  } catch (e) {
    if (e instanceof RelayError) return json({ error: e.message }, e.status);
    return json({ error: 'Görsel aracısı isteği işleyemedi.' }, 500);
  }
}

// ---------------------------------------------------------------- /v : Türk sitelerinin video dosyaları

// Türk sitelerinin (Doeda, Doeda One) video dosyaları yalnızca oynatıcı sayfasından istenirse açılıyor
// (Referer denetimi). Tarayıcı bu başlığı gönderemediği için bu dosyalar, yalnızca bu sitelerin video
// sunucularıyla sınırlı bu aracıdan geçer. Başka hiçbir sitenin videosu geçmez; hiçbir şey saklanmaz.
const VIDEO_HOST_SUFFIXES = ['videooplayer.xyz', 'jetplayer.net'];
const VIDEO_REFERER_SUFFIXES = ['canlitvnews3.xyz', 'jetplayer.net'];
const VIDEO_TYPE = /^video\/|octet-stream/i;

export async function videoProxy(request, env, upstreamFetch = fetch, limits = LIMITS) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'Yalnızca GET.' }, 405, { 'Allow': 'GET, HEAD' });
  const params = new URL(request.url).searchParams;
  const policy = { allows: (host) => hostIn(host, VIDEO_HOST_SUFFIXES), httpOK: () => false };
  try {
    const target = parseTarget(params.get('u'));
    let referer;
    try { referer = new URL(params.get('ref') || ''); } catch { throw new RelayError(400, 'Geçersiz adres.'); }
    if (checkTarget(target, policy) || referer.protocol !== 'https:' || !hostIn(referer.hostname.toLowerCase(), VIDEO_REFERER_SUFFIXES)) {
      throw new RelayError(403, 'Video aracısı yalnızca Türk sitelerinin video sunucuları içindir.');
    }
    const headers = { 'User-Agent': UA, 'Referer': referer.href, 'Accept': '*/*' };
    const range = request.headers.get('Range');
    if (range && /^bytes=\d*-\d*(,\s*\d*-\d*)*$/.test(range)) headers['Range'] = range;

    const { res, done } = await guardedFetch(target, { method: request.method, headers },
      { policy, upstreamFetch, timeoutMs: limits.videoTimeoutMs, maxRedirects: limits.maxRedirects });
    done();   // başlıklar geldi: akış (dakikalarca sürebilir) zaman aşımına uğramaz
    const type = res.headers.get('Content-Type') || '';
    if (!res.ok || !VIDEO_TYPE.test(type)) {
      res.body?.cancel().catch(() => {});
      if (!res.ok) return new Response(null, { status: res.status >= 400 ? res.status : 502, headers: SECURITY });
      throw new RelayError(415, 'Yalnızca video dosyaları geçer.');
    }
    const out = new Headers({ ...PROXIED, 'Cache-Control': 'private, no-store', 'Cross-Origin-Resource-Policy': embedPolicy(env) });
    for (const h of ['Content-Type', 'Content-Length', 'Content-Range', 'Accept-Ranges', 'Last-Modified', 'ETag']) {
      const v = res.headers.get(h);
      if (v) out.set(h, v);
    }
    return new Response(request.method === 'HEAD' ? null : res.body, { status: res.status, headers: out });
  } catch (e) {
    if (e instanceof RelayError) return json({ error: e.message }, e.status);
    return json({ error: 'Video aracısı isteği işleyemedi.' }, 500);
  }
}

// ---------------------------------------------------------------- giriş (site şifresi)
// Şifre Cloudflare'de gizli değer olarak durur (wrangler secret put SITE_PASSWORD); kodda ve depoda yoktur.
// Tanımlı değilse site açıktır. Doğru şifreyle imzalı bir oturum çerezi verilir (HttpOnly, 90 gün);
// imza anahtarı şifreden türetilir: şifre değişince eski oturumların hepsi geçersiz olur.
const SESSION_COOKIE = 'vitrin_oturum';
const SESSION_DAYS = 90;
const PUBLIC_PATHS = new Set(['/giris', '/style.css', '/icon.svg', '/apple-touch-icon.png', '/icon-512.png', '/manifest.webmanifest']);
const LOGIN_CSP = "default-src 'none'; style-src 'self'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
const enc = new TextEncoder();

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function sameText(a, b) {   // sabit süreli karşılaştırma
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
async function sign(secret, text) {
  const key = await crypto.subtle.importKey('raw', enc.encode(`vitrin-oturum:${secret}`), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64url(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}
const sha = async (text) => b64url(await crypto.subtle.digest('SHA-256', enc.encode(text)));

export async function makeSession(secret, now = Date.now()) {
  const exp = String(Math.floor(now / 1000) + SESSION_DAYS * 86400);
  return `${exp}.${await sign(secret, exp)}`;
}
export async function validSession(secret, token, now = Date.now()) {
  const [exp, sig] = String(token || '').split('.');
  if (!/^\d{1,12}$/.test(exp || '') || !sig || Number(exp) < now / 1000) return false;
  return sameText(sig, await sign(secret, exp));
}
function readCookie(request, name) {
  for (const part of (request.headers.get('Cookie') || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
/** Girişten sonra dönülecek yer: yalnızca bu sitenin bir yolu (açık yönlendirme yok). */
function safeNext(raw) {
  const n = String(raw || '/');
  return n.startsWith('/') && !n.startsWith('//') && !n.includes('\\') && n.length < 500 ? n : '/';
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function loginPage({ next = '/', error = '' } = {}, status = 200) {
  const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow"><meta name="referrer" content="no-referrer">
<meta name="theme-color" content="#101216"><meta name="apple-mobile-web-app-capable" content="yes">
<title>Vitrin · Giriş</title><link rel="stylesheet" href="/style.css"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
</head><body><main class="gate">
<div class="gate-badge" aria-hidden="true">V</div><h1>Vitrin</h1><p>Devam etmek için şifreni gir.</p>
<form class="login" method="post" action="/giris">
<input type="hidden" name="next" value="${esc(next)}">
<input class="field" type="password" name="sifre" placeholder="Şifre" aria-label="Şifre" autocomplete="current-password" required autofocus>
<p class="err" role="alert">${esc(error)}</p>
<button class="btn primary block" type="submit">Giriş yap</button>
</form></main></body></html>`;
  return new Response(html, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store',
    'Content-Security-Policy': LOGIN_CSP, 'X-Frame-Options': 'DENY', ...SECURITY } });
}

/**
 * Şifre kapısı. İsteğe izin varsa null, yoksa verilecek yanıtı döndürür (giriş sayfası,
 * yönlendirme ya da 401). delayMs: yanlış şifrede bekleme (tahmin denemelerini yavaşlatır).
 */
export async function gate(request, env, { delayMs = 1000, now = Date.now() } = {}) {
  const secret = env.SITE_PASSWORD;
  if (!secret) return null;
  const url = new URL(request.url);
  const secure = url.protocol === 'https:' ? '; Secure' : '';

  if (url.pathname === '/cikis') {
    return new Response(null, { status: 303, headers: { Location: '/giris', 'Cache-Control': 'no-store',
      'Set-Cookie': `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure}`, ...SECURITY } });
  }
  const loggedIn = await validSession(secret, readCookie(request, SESSION_COOKIE), now);

  if (url.pathname === '/giris') {
    if (request.method === 'POST') {
      if (Number(request.headers.get('Content-Length')) > 2048) return loginPage({ error: 'İstek çok büyük.' }, 413);
      let form;
      try { form = new URLSearchParams(await request.text()); } catch { form = new URLSearchParams(); }
      const next = safeNext(form.get('next'));
      const ok = sameText(await sha(form.get('sifre') || ''), await sha(secret));
      if (!ok) {
        await new Promise((r) => setTimeout(r, delayMs));
        return loginPage({ next, error: 'Şifre yanlış.' }, 401);
      }
      return new Response(null, { status: 303, headers: { Location: next, 'Cache-Control': 'no-store',
        'Set-Cookie': `${SESSION_COOKIE}=${await makeSession(secret, now)}; Path=/; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; SameSite=Lax${secure}`, ...SECURITY } });
    }
    return loggedIn ? Response.redirect(new URL(safeNext(url.searchParams.get('next')), url).href, 302)
      : loginPage({ next: safeNext(url.searchParams.get('next')) });
  }
  if (loggedIn || (request.method === 'GET' && PUBLIC_PATHS.has(url.pathname))) return null;

  // Sayfa açılışı giriş sayfasına yönlenir; arka plan istekleri (aracı, görsel, video, dosyalar) 401 alır.
  const navigation = request.headers.get('Sec-Fetch-Mode') === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html')
    || (request.headers.get('Accept') || '').includes('text/html');
  if (request.method === 'GET' && navigation) {
    return new Response(null, { status: 302, headers: { Location: `/giris?next=${encodeURIComponent(url.pathname + url.search)}`, 'Cache-Control': 'no-store', ...SECURITY } });
  }
  return json({ error: 'Giriş gerekli.' }, 401);
}

// ---------------------------------------------------------------- dosyalar ve profiller

function toBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export default {
  async fetch(request, env) {
    const blocked = await gate(request, env);
    if (blocked) return blocked;
    const url = new URL(request.url);
    if (url.pathname === '/r') return relay(request, env);
    if (url.pathname === '/img') return imageProxy(request, env);
    if (url.pathname === '/v') return videoProxy(request, env);
    if (url.pathname === '/reklamsiz-dns.mobileconfig') {
      return new Response(buildDnsProfile(), { headers: { 'Content-Type': 'application/x-apple-aspen-config', 'Cache-Control': 'no-store', ...SECURITY } });
    }

    if (url.pathname === '/vitrin.mobileconfig') {
      const icon = await env.ASSETS.fetch(new Request(new URL('/apple-touch-icon.png', url)));
      const profile = buildProfile({ url: url.origin + '/', iconBase64: toBase64(await icon.arrayBuffer()) });
      return new Response(profile, { headers: { 'Content-Type': 'application/x-apple-aspen-config', 'Cache-Control': 'no-store', ...SECURITY } });
    }

    // SideStore / AltStore kaynağı: adresler bu sitenin kendi adresiyle üretilir.
    if (url.pathname === '/ipa/kaynak.json') {
      const res = await env.ASSETS.fetch(new Request(new URL('/ipa/surum.json', url)));
      if (!res.ok) return json({ error: 'Henüz yayınlanmış bir IPA yok.' }, 404);
      return json(buildSource(url.origin, await res.json()), 200, { 'Cache-Control': 'no-cache' });
    }

    const res = await env.ASSETS.fetch(request);
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(SECURITY)) out.headers.set(k, v);
    if (url.pathname.endsWith('.ipa') && res.ok) {
      out.headers.set('Content-Type', 'application/octet-stream');
      out.headers.set('Content-Disposition', 'attachment; filename="Vitrin.ipa"');
      out.headers.set('Cache-Control', 'no-cache');
    }
    if (url.pathname === '/ipa/surum.json') out.headers.set('Cache-Control', 'no-cache');
    if (/^text\/html/i.test(out.headers.get('Content-Type') || '')) {
      out.headers.set('Content-Security-Policy', APP_CSP);
      out.headers.set('X-Frame-Options', 'DENY');
    }
    return out;
  },
};
