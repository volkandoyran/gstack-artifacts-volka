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
