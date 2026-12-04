// iPhone (Scriptable) paketi: güncel mi, Scriptable'a benzer çıplak ortamda (URL / setTimeout /
// AbortController / WebCrypto yok) çalışıyor mu, uygulama akışı kurallara uyuyor mu.
// Gerçek ağa çıkılmaz: Scriptable'ın Request, WebView, Alert, Keychain, FileManager API'leri sahtedir.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdtemp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { paketle } from '../../scriptable/paketle.mjs';

const PAKET = await readFile(new URL('../../scriptable/Vitrin.js', import.meta.url), 'utf8');
const bekle = (ms = 30) => new Promise((r) => setTimeout(r, ms));

test('paket güncel: scriptable/Vitrin.js = paketle.mjs çıktısı', async () => {
  assert.equal(PAKET, await paketle(), 'web/site/core ya da scriptable/ değişti: `node vitrin/scriptable/paketle.mjs` çalıştır');
  assert.doesNotMatch(PAKET, /^\s*(import|export)\s/m);
});

// ---------------------------------------------------------------- sahte siteler (nötr başlıklar)
const EPORNER = { videos: [
  { id: 'e1', title: 'Sabah yürüyüşü sahil boyunca', keywords: 'outdoor, beach', views: 12000, rate: '4.4', url: 'https://www.eporner.com/video-e1/x/', added: '2026-11-10 10:00:00', length_sec: 725, embed: 'https://www.eporner.com/embed/e1/', default_thumb: { src: 'https://img.test/e1.jpg' } },
  { id: 'e2', title: 'Ofiste uzun bir gün', keywords: 'office', views: 800, rate: '3.9', url: 'https://www.eporner.com/video-e2/x/', added: '2026-11-12 10:00:00', length_sec: 1310, embed: 'https://www.eporner.com/embed/e2/', default_thumb: { src: 'https://img.test/e2.jpg' } },
  { id: 'e3', title: 'Engellenmesi gereken liseli başlığı', keywords: '', views: 5, rate: '1', url: 'https://www.eporner.com/video-e3/x/', added: '2026-11-12 10:00:00', length_sec: 100, embed: 'https://www.eporner.com/embed/e3/', default_thumb: { src: 'https://img.test/e3.jpg' } },
  { id: 'e4', title: 'Gay couple weekend', keywords: '', views: 50, rate: '3', url: 'https://www.eporner.com/video-e4/x/', added: '2026-11-12 10:00:00', length_sec: 400, embed: 'https://www.eporner.com/embed/e4/', default_thumb: { src: 'https://img.test/e4.jpg' } },
] };
const PORNHUB = { videos: [
  { duration: '8:20', views: 4000, video_id: 'p2', rating: 71, title: 'Havuz başında öğleden sonra', url: 'https://www.pornhub.com/view_video.php?viewkey=p2', default_thumb: 'https://img.test/p2.jpg', publish_date: '2026-11-11 10:00:00', tags: [] },
] };
const REDTUBE = { videos: [
  { video: { duration: '8:21', views: 300, video_id: 'r1', rating: 60, title: 'Havuz Başında Öğleden Sonra', url: 'https://www.redtube.com/r1', embed_url: 'https://embed.redtube.com/?id=r1', default_thumb: 'https://img.test/r1.jpg', publish_date: '2026-11-11 12:00:00', tags: [] } },
] };
const xBlock = (id, eid, title, minutes) => `<div id="video_${eid}" data-id="${id}" data-eid="${eid}" class="thumb-block"><div class="thumb"><a href="/video.${eid}/x"><img src="https://img.test/${eid}.jpg"><span class="video-hd-mark">1080p</span></a></div><p class="title"><a href="/video.${eid}/x" title="${title}">${title} <span class="duration">${minutes} min</span></a></p><p class="metadata"><span class="duration">${minutes} min</span> 1.2M <span class="sprfluous">Views</span></p></div>`;
const XVIDEOS = `<html><body>${xBlock(101, 'xv1', 'Dağ evinde hafta sonu', 21)}${xBlock(102, 'xv2', 'Yağmurlu bir akşam', 9)}</body></html>`;
const wpPost = (id, base, title) => ({ id, date_gmt: '2026-11-14T10:10:22', link: `${base}/yazi-${id}/`, title: { rendered: title }, views: String(id * 3),
  class_list: ['post', 'category-konulu'], _embedded: { 'wp:featuredmedia': [{ source_url: `${base}/wp-content/uploads/g${id}.jpeg` }] } });

function sahteSite(url, istek) {
  const u = new URL(url);
  const json = (x) => ({ durum: 200, metin: JSON.stringify(x) });
  if (u.hostname === 'www.eporner.com' && u.pathname.startsWith('/api/')) return json(u.searchParams.get('page') === '1' ? EPORNER : { videos: [] });
  if (u.hostname === 'www.pornhub.com' && u.pathname.startsWith('/webmasters/')) return json(u.searchParams.get('page') === '1' ? PORNHUB : { videos: [] });
  if (u.hostname === 'api.redtube.com') return json(u.searchParams.get('page') === '1' ? REDTUBE : { videos: [] });
  if (u.hostname === 'embed.redtube.com') return { durum: 200, metin: '<html>oynatıcı</html>' };   // akış yok: gömülüye düşer
  if (u.hostname === 'www.xvideos.com' && u.pathname.startsWith('/video.')) {
    return { durum: 200, metin: "<script>html5player.setVideoHLS('https://media.test/hls.m3u8');html5player.setVideoUrlHigh('https://media.test/360.mp4');</script>" };
  }
  if (u.hostname === 'www.xvideos.com') return { durum: 200, metin: u.pathname === '/' || u.searchParams.get('p') === '0' ? XVIDEOS : '<html></html>' };
  if (u.hostname === 'www.xnxx.com') return { durum: 200, metin: '<html></html>' };
  if (u.hostname === 'www.doeda.com' && u.pathname.startsWith('/wp-json/')) return json(u.searchParams.get('page') === '1' ? [wpPost(11, 'http://www.doeda.com', 'Komşuyla kahve sohbeti')] : []);
  if (u.hostname === 'www.doeda.one' && u.pathname.startsWith('/wp-json/')) return json(u.searchParams.get('page') === '1' ? [wpPost(21, 'https://www.doeda.one', 'Eski arkadaşlar buluşması')] : []);
  if (u.hostname === 'raw.githubusercontent.com') return istek.guncelleme ? { durum: 200, metin: istek.guncelleme } : { durum: 404, metin: '' };
  return { durum: 404, metin: 'yok' };
}

// ---------------------------------------------------------------- sahte Scriptable ortamı
function ortam({ alertlar = [], dosyalar = new Map(), anahtarlar = new Map(), guncelleme = null } = {}) {
  const istekler = [];
  const durum = { html: '', jsler: [], safari: [], alertlar: [], yazilan: new Map(), sunuldu: null };
  let wv;
  class Alert {
    constructor() { this.alanlar = []; this.eylemler = []; this.degerler = []; }
    addTextField(p, d = '') { this.alanlar.push(d); }
    addSecureTextField(p, d = '') { this.alanlar.push(d); }
    addAction(a) { this.eylemler.push(a); }
    addDestructiveAction(a) { this.eylemler.push(a); }
    addCancelAction() {}
    textFieldValue(i) { return this.degerler[i] ?? this.alanlar[i]; }
    async present() {
      durum.alertlar.push(this.title);
      const f = alertlar.shift();
      if (!f) return -1;
      return f(this);
    }
  }
  class Request {
    constructor(url) { this.url = url; this.headers = {}; this.method = 'GET'; }
    async loadString() {
      istekler.push({ url: this.url, method: this.method, headers: this.headers, body: this.body });
      const r = sahteSite(this.url, { guncelleme });
      this.response = { statusCode: r.durum };
      return r.metin;
    }
    async load() {   // görsel: içerik = adresin kendisi (hangi görselin konduğu görülsün)
      istekler.push({ url: this.url, gorsel: true });
      this.response = { statusCode: 200, mimeType: 'image/jpeg' };
      return { toBase64String: () => Buffer.from(this.url).toString('base64') };
    }
  }
  class WebView {
    constructor() { wv = this; }
    async loadHTML(h) { durum.html = h; durum.jsler = []; }
    async evaluateJavaScript(kod) { durum.jsler.push(kod); return null; }
    present() { return new Promise((r) => { durum.sunuldu = r; }); }
  }
  const fm = {
    documentsDirectory: () => '/belgeler', joinPath: (a, b) => `${a}/${b}`,
    fileExists: (y) => dosyalar.has(y) || [...dosyalar.keys()].some((x) => x.startsWith(`${y}/`)),
    createDirectory: () => {}, readString: (y) => dosyalar.get(y), writeString: (y, s) => dosyalar.set(y, s), remove: (y) => dosyalar.delete(y),
  };
  const sandbox = {
    __VITRIN_TEST: true,
    FileManager: { local: () => fm, iCloud: () => ({ isFileStoredIniCloud: () => true, documentsDirectory: () => '/icloud', joinPath: (a, b) => `${a}/${b}`, writeString: (y, s) => durum.yazilan.set(y, s) }) },
    Keychain: { contains: (x) => anahtarlar.has(x), get: (x) => anahtarlar.get(x), set: (x, v) => anahtarlar.set(x, v), remove: (x) => anahtarlar.delete(x) },
    Alert, Request, WebView,
    Timer: { schedule: (ms, tekrar, f) => { const t = setTimeout(f, Math.min(ms, 5)); return { invalidate: () => clearTimeout(t) }; } },
    Safari: { openInApp: (u) => durum.safari.push(u) },
    Script: { complete: () => {} },
    module: { filename: '/scriptler/Vitrin.js' },
    logError: (e) => { throw e; }, console,
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const bitti = vm.runInContext(`(async () => {\n${PAKET}\n})()`, sandbox, { filename: 'Vitrin.js' });
  const kartlar = () => durum.jsler.filter((j) => j.startsWith('ekle(')).join('\n');
  return {
    sandbox, durum, istekler, dosyalar, anahtarlar, bitti, kartlar,
    async tikla(url) { assert.equal(wv.shouldAllowRequest({ url }), false); await bekle(60); },
    izinli: (url) => wv.shouldAllowRequest({ url }),
    async hazir() {
      for (let i = 0; i < 200 && !/class=\\"kart\\"/.test(kartlar()); i++) await bekle(10);
      await bekle(40);
    },
    async kapat() { durum.sunuldu?.(); await bitti; },
  };
}
const sifreKur = (s) => (a) => { a.degerler = [s, s]; return 0; };
const sifreGir = (s) => (a) => { a.degerler = [s]; return 0; };

// ---------------------------------------------------------------- çekirdek ve tamamlayıcılar
test('çıplak ortam: URL, URLSearchParams, AbortController tamamlayıcıları; SHA-256', async () => {
  const o = ortam();   // şifre sorusu yanıtsız kalır -> uygulama açılmaz, yalnızca çekirdek kullanılır
  await o.bitti;
  const C = o.sandbox.__VITRIN_CEKIRDEK;
  assert.equal(typeof o.sandbox.setTimeout, 'function', 'setTimeout Timer ile tanımlanır');
  const u = new C.URL('ajax_sources.php', 'https://oynatici.test/player/play.php?vid=1');
  assert.equal(u.href, 'https://oynatici.test/player/ajax_sources.php');
  assert.equal(new C.URL('../a/b?x=1#k', 'https://s.test/p/q/r').href, 'https://s.test/p/a/b?x=1#k');
  assert.equal(new C.URL('//cdn.test/x.jpg', 'http://s.test/').href, 'http://cdn.test/x.jpg');
  const h = new C.URL('http://www.ornek.com:80/yol?q=a+b&z=%C3%A7');
  assert.equal(h.host, 'www.ornek.com');
  assert.equal(h.searchParams.get('q'), 'a b');
  assert.equal(h.searchParams.get('z'), 'ç');
  h.protocol = 'https:';
  assert.equal(h.href, 'https://www.ornek.com/yol?q=a+b&z=%C3%A7');
  assert.throws(() => new C.URL('yol/olmayan'));
  assert.equal(new C.URL('https://kul:sifre@x.test/').username, 'kul');
  const p = new C.URLSearchParams({ query: 'büyük göğüs', page: '2' });
  p.set('sort', 'new');
  assert.equal(p.toString(), 'query=b%C3%BCy%C3%BCk+g%C3%B6%C4%9F%C3%BCs&page=2&sort=new');
  const ac = new C.AbortController();
  let duyuldu = 0;
  ac.signal.addEventListener('abort', () => duyuldu++);
  ac.abort(); ac.abort();
  assert.equal(ac.signal.aborted, true);
  assert.equal(duyuldu, 1);
  for (const s of ['', 'abc', 'vitrin:tuz:şifre!', 'x'.repeat(200)]) assert.equal(C.sha256Hex(s), createHash('sha256').update(s).digest('hex'), s);
  assert.equal(C.isGay({ title: 'Gay couple', tags: [] }), true);
  assert.match(C.describeError(new C.BlockedError('www.xvideos.com')), /engel sayfası/);
  assert.doesNotMatch(C.describeError(new C.BlockedError('www.xvideos.com')), /Cloudflare|aracı/);
  assert.match(C.describeError(new Error('The Internet connection appears to be offline.')), /Bağlantı kurulamadı/);
});

// ---------------------------------------------------------------- uygulama akışı
test('ilk açılış: şifre belirlenir, ana sayfa tüm kaynaklardan telefondan doğrudan gelir, filtreler çalışır', async () => {
  const o = ortam({ alertlar: [sifreKur('deneme1')] });
  await o.hazir();
  const { durum, istekler } = o;
  assert.deepEqual(durum.alertlar, ['Şifre belirle']);
  // Şifre saklanmaz, yalnızca tuzlu özeti
  const kayit = o.anahtarlar.get('vitrin.sifre');
  assert.ok(kayit && !kayit.includes('deneme1'));
  assert.match(JSON.parse(kayit).ozet, /^[0-9a-f]{64}$/);

  // Aracı yok: tüm kaynaklara doğrudan gidilir, tarayıcı kimliğiyle
  const hostlar = new Set(istekler.filter((x) => !x.gorsel).map((x) => new URL(x.url).hostname));
  for (const h of ['www.eporner.com', 'www.pornhub.com', 'api.redtube.com', 'www.xvideos.com', 'www.doeda.com', 'www.doeda.one']) assert.ok(hostlar.has(h), h);
  assert.ok(istekler.every((x) => x.gorsel || /Safari/.test(x.headers['User-Agent'])));
  // Ana sayfa en yenilerden beslenir
  assert.match(istekler.find((x) => x.url.includes('eporner.com/api')).url, /order=latest/);

  const kartlar = o.kartlar();
  for (const t of ['Sabah yürüyüşü', 'Ofiste uzun', 'Dağ evinde', 'Komşuyla kahve', 'Eski arkadaşlar']) assert.ok(kartlar.includes(t), t);
  assert.ok(!kartlar.includes('liseli'), 'güvenlik filtresi');
  assert.ok(!kartlar.includes('Gay couple'), 'gay filtresi');
  assert.equal((kartlar.match(/Havuz/gi) || []).length, 1, 'yinelenenler birleşir');
  assert.match(kartlar, /\+1 kaynak/);
  assert.match(durum.html, />Önerilen</);
  // Kapaklar telefonda indirilir ve sayfaya data: olarak konur
  await bekle(80);
  assert.ok(durum.jsler.some((j) => j.startsWith('gorsel(') && j.includes('data:image/jpeg;base64,')));
  assert.match(durum.html, /img-src data:;/);
  await o.kapat();
});

test('oynatma: doğrudan akış (XVideos), gömülüye düşme (RedTube), kaynak değiştirme, reklam yönlendirmesi engeli', async () => {
  const o = ortam({ alertlar: [sifreKur('deneme1')] });
  await o.hazir();
  const sira = (metin) => {
    const m = new RegExp(`cv://oynat\\?i=(\\d+)[^]*?${metin}`).exec(o.kartlar().split('<div class=\\"kart\\">').find((x) => x.includes(metin)) || '');
    return m ? Number(m[1]) : -1;
  };
  const xv = sira('Dağ evinde');
  assert.ok(xv >= 0);
  await o.tikla(`cv://oynat?i=${xv}`);
  const son = () => o.durum.jsler.filter((j) => j.startsWith('oynaticiAc(')).at(-1);
  assert.match(son(), /<video src=\\"https:\/\/media.test\/hls.m3u8\\"/);
  assert.match(son(), /Kalite/);
  await o.tikla('cv://kalite?j=1');
  assert.match(son(), /360.mp4/);
  await o.tikla('cv://gomulu?');
  assert.match(son(), /<iframe src=\\"https:\/\/www.xvideos.com\/embedframe\/xv1\\"/);
  assert.equal(o.izinli('https://www.xvideos.com/embedframe/xv1'), true, 'oynatıcının kendi sitesi açılır');
  assert.equal(o.izinli('https://reklam.example/pop'), false, 'reklam yönlendirmesi engellenir');
  await o.tikla('cv://safari?');
  assert.deepEqual(o.durum.safari, ['https://www.xvideos.com/video.xv1/x']);
  await o.tikla('cv://oynaticiKapat?');
  assert.ok(o.durum.jsler.includes('oynaticiKapat()'));

  // Havuz: Pornhub + RedTube aynı video -> kaynak seçimi
  const havuz = sira('Havuz');
  await o.tikla(`cv://oynat?i=${havuz}`);
  assert.match(son(), /<h3>Kaynak<\/h3>/);
  assert.match(son(), /<iframe src=\\"https:\/\/embed.redtube.com\/\?id=r1\\"/, 'RedTube akış vermeyince gömülüye düşer');
  await o.tikla('cv://kaynakSec?j=1');
  assert.match(son(), /<iframe src=\\"https:\/\/www.pornhub.com\/embed\/p2\\"/);
  // İzlenenler ve geçmiş
  const veri = JSON.parse(o.dosyalar.get('/belgeler/vitrin/veri.json'));
  assert.ok(JSON.parse(veri['vitrin.recent']).length >= 2);
  await o.kapat();
});

test('arama, kategori, favoriler, geçmiş sekmesi; kayıtlar ikinci açılışta durur; yanlış şifre', async () => {
  const dosyalar = new Map(), anahtarlar = new Map();
  const o = ortam({ alertlar: [sifreKur('gizli99')], dosyalar, anahtarlar });
  await o.hazir();
  await o.tikla('cv://favori?i=0');
  assert.ok(o.durum.jsler.includes('favIsaret(0, true)'));
  await o.tikla('cv://ara?q=b%C3%BCy%C3%BCk+g%C3%B6%C4%9F%C3%BCs');
  await bekle(80);
  const xv = o.istekler.filter((x) => x.url.startsWith('https://www.xvideos.com/?')).at(-1);
  assert.equal(new URL(xv.url).searchParams.get('k'), 'big tits', 'Türkçe arama İngilizce sitelere çevrilir');
  await o.tikla('cv://ara?q=gay');
  await bekle(80);
  const son = o.istekler.filter((x) => x.url.includes('eporner.com/api')).at(-1);
  assert.equal(new URL(son.url).searchParams.get('query'), 'all', 'gay terimi aramadan düşer');
  await o.tikla('cv://kategori?id=r-massage');
  await bekle(80);
  assert.match(o.istekler.filter((x) => x.url.includes('eporner.com/api')).at(-1).url, /massage/);
  await o.tikla('cv://sekme?s=favoriler');
  assert.match(o.durum.html, /Favoriler/);
  assert.match(o.durum.html, /class="kart"/);
  await o.tikla('cv://sekme?s=gecmis');
  assert.match(o.durum.html, /Henüz izlenen video yok/);
  await o.kapat();

  // İkinci açılış: önce yanlış, sonra doğru şifre; favori duruyor
  const ikinci = ortam({ alertlar: [sifreGir('yanlis'), sifreGir('gizli99')], dosyalar, anahtarlar });
  await ikinci.hazir();
  assert.deepEqual(ikinci.durum.alertlar, ['Vitrin', 'Vitrin']);
  await ikinci.tikla('cv://sekme?s=favoriler');
  assert.match(ikinci.durum.html, /class="kart"/);
  await ikinci.kapat();

  // Kapat'a basılırsa uygulama açılmaz
  const ucuncu = ortam({ alertlar: [() => -1], dosyalar, anahtarlar });
  await ucuncu.bitti;
  assert.equal(ucuncu.durum.html, '');
});

test('ayarlar: kaynak kapatma, izlenenleri gizleme, site ekleme; güncelleme kendi dosyasına yazılır', async () => {
  const yeni = PAKET.replace(/const SURUM = '[^']+'/, "const SURUM = 'iphone-99'");
  const o = ortam({ alertlar: [sifreKur('deneme1')], guncelleme: yeni });
  await o.hazir();
  await o.tikla('cv://sekme?s=ayarlar');
  assert.match(o.durum.html, /Kaynaklar/);
  await o.tikla('cv://kaynak?id=xvideos');
  const ayar = () => JSON.parse(JSON.parse(o.dosyalar.get('/belgeler/vitrin/veri.json'))['vitrin.settings']);
  assert.deepEqual(ayar().disabled, ['xvideos']);
  await o.tikla('cv://izlenenGizle?');
  assert.equal(ayar().hideWatched, true);
  // Site ekle: ad + alan adı, Türkçe
  const alertlar = [(a) => { a.degerler = ['Örnek', 'ornek.com']; return 0; }];
  o.sandbox.Alert.prototype.present = async function () { o.durum.alertlar.push(this.title); const f = alertlar.shift(); return f ? f(this) : -1; };
  await o.tikla('cv://siteEkle?');
  assert.deepEqual(ayar().customSites.map((s) => s.baseURL), ['https://ornek.com']);
  assert.match(o.durum.html, /senin eklediğin/);
  // Güncelleme
  alertlar.push(() => 0, () => 0);
  await o.tikla('cv://guncelle?');
  assert.equal(o.durum.yazilan.get('/scriptler/Vitrin.js'), yeni);
  await o.bitti;
});

// ---------------------------------------------------------------- iPhone'un JS motoru (JavaScriptCore)
// Scriptable betiği JavaScriptCore'da çalıştırır. Motor kuruluysa (CI: jsvu) paket onunla da ayrıştırılır;
// yarım kopyalanmış dosyanın verdiği hata da burada görülür ("Unexpected end of script").
const JSC = path.join(os.homedir(), '.jsvu', 'bin', 'jsc');
test('JavaScriptCore paketi hatasız ayrıştırır (yarım dosya ise hata verir)', { skip: !existsSync(JSC) && 'jsc kurulu değil (npx jsvu --engines=javascriptcore)' }, async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'vitrin-jsc-'));
  // Scriptable betiği bir async fonksiyonun içinde çalıştırır
  const dene = async (ad, kod, kapanis = '\n})') => {
    await writeFile(path.join(dir, ad), `(async function(){\n${kod}${kapanis}`);
    return execFileSync(JSC, ['-e', `try { checkSyntax(${JSON.stringify(path.join(dir, ad))}); print('OK'); } catch (e) { print(String(e)); }`]).toString().trim();
  };
  assert.equal(await dene('tam.js', PAKET), 'OK');
  assert.equal(await dene('kurulum.js', await readFile(new URL('../../scriptable/Kurulum.js', import.meta.url), 'utf8')), 'OK');
  // Kopyalarken sonu kesilen dosya (kullanıcının gördüğü hata)
  assert.match(await dene('yarim.js', PAKET.split('\n').slice(0, -8).join('\n'), ''), /Unexpected end of script/);
});

test('kurulum betiği: Vitrin\'i indirip kaydeder; yarım inen dosyayı kaydetmez', async () => {
  const KURULUM = await readFile(new URL('../../scriptable/Kurulum.js', import.meta.url), 'utf8');
  const calistir = async (govde) => {
    const yazilan = new Map(), mesajlar = [];
    const sandbox = {
      Request: class { constructor(u) { this.url = u; } async loadString() { this.response = { statusCode: 200 }; return govde; } },
      FileManager: {
        iCloud: () => { throw new Error('iCloud kapalı'); },
        local: () => ({ documentsDirectory: () => '/scriptler', joinPath: (a, b) => `${a}/${b}`, writeString: (y, s) => yazilan.set(y, s) }),
      },
      Alert: class { addAction() {} async present() { mesajlar.push(this.title); return 0; } },
      Script: { complete() {} }, module: { filename: '/scriptler/Kurulum.js' },
    };
    vm.createContext(sandbox);
    await vm.runInContext(`(async () => {\n${KURULUM}\n})()`, sandbox);
    return { yazilan, mesajlar };
  };
  const tam = await calistir(PAKET);
  assert.equal(tam.yazilan.get('/scriptler/Vitrin.js'), PAKET);
  assert.deepEqual(tam.mesajlar, ['Vitrin kuruldu']);
  const yarim = await calistir(PAKET.slice(0, -40));
  assert.equal(yarim.yazilan.size, 0);
  assert.deepEqual(yarim.mesajlar, ['İndirilemedi']);
});
