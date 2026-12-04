// Aracı (Cloudflare Worker) ve kurulum profili testleri.
import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { relay, imageProxy, videoProxy, checkTarget, isPrivateHost, LIMITS, gate, makeSession, validSession } from '../relay/worker.js';
import { buildProfile } from '../relay/profile.js';

// Bu testler hiçbir zaman gerçek internete çıkmaz: tüm dış istekler sahte (mock) fonksiyonlarla
// karşılanır. Yanlışlıkla gerçek fetch çağrılırsa test hemen başarısız olur.
// (Canlı denemeler ayrı: tests/live-relay.mjs ve vitrin-tani.yml)
globalThis.fetch = async (url) => { throw new Error(`Testte gerçek ağ isteği yapıldı: ${url}`); };

const APP = 'https://vitrin.example.workers.dev';
const req = (path, init = {}) => new Request(APP + path, init);
const upstream = (body = '{"ok":1}', type = 'application/json') => {
  const calls = [];
  const fn = async (url, init) => { calls.push({ url, init }); return new Response(body, { status: 200, headers: { 'Content-Type': type } }); };
  fn.calls = calls;
  return fn;
};

test('ping ve izin listesi', async () => {
  assert.deepEqual(await (await relay(req('/r?ping=1'), {})).json(), { vitrin: 'relay' });

  const up = upstream();
  const ok = await relay(req('/r?u=' + encodeURIComponent('https://www.pornhub.com/webmasters/search?search=a')), {}, up);
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), '{"ok":1}');
  assert.equal(up.calls[0].url, 'https://www.pornhub.com/webmasters/search?search=a');
  assert.match(up.calls[0].init.headers['User-Agent'], /iPhone/);
  assert.equal(ok.headers.get('X-Robots-Tag'), 'noindex, nofollow, noarchive');

  for (const bad of ['https://example.com/', 'https://evil.pornhub.com.example.org/', 'ftp://www.pornhub.com/', 'http://169.254.169.254/', 'bozuk']) {
    const res = await relay(req('/r?u=' + encodeURIComponent(bad)), {}, up);
    assert.ok(res.status === 403 || res.status === 400, bad);
  }
  assert.equal(up.calls.length, 1, 'izinsiz adreslere hiç istek gitmemeli');

  // Kullanıcının eklediği site: EXTRA_HOSTS ile açılır
  assert.equal((await relay(req('/r?u=' + encodeURIComponent('https://ornek.com/a')), { EXTRA_HOSTS: 'ornek.com, www.ornek.com' }, up)).status, 200);
});

test('POST gövdesi ve Referer iletilir; videolar geçmez; yalnızca GET/POST', async () => {
  const up = upstream('{"source":[]}');
  const res = await relay(req('/r?u=' + encodeURIComponent('https://www.doeda.com/x') + '&ref=' + encodeURIComponent('https://www.doeda.com/'), {
    method: 'POST', body: 'vid=abc&ord=0', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }), {}, up);
  assert.equal(res.status, 200);
  const sent = up.calls[0].init;
  assert.equal(sent.method, 'POST');
  assert.equal(new TextDecoder().decode(sent.body), 'vid=abc&ord=0');
  assert.equal(sent.headers.Referer, 'https://www.doeda.com/');
  assert.equal(sent.headers['X-Requested-With'], 'XMLHttpRequest');

  const video = await relay(req('/r?u=' + encodeURIComponent('https://www.xvideos.com/v.mp4')), {}, upstream('xx', 'video/mp4'));
  assert.equal(video.status, 415);
  assert.equal((await relay(req('/r?u=' + encodeURIComponent('https://www.xvideos.com/')), {}, upstream('#EXTM3U', 'application/vnd.apple.mpegurl'))).status, 415);
  assert.equal((await relay(req('/r?u=' + encodeURIComponent('https://www.xvideos.com/'), { method: 'DELETE' }), {}, upstream())).status, 405);
});

test('CORS: yalnızca kendi adresi ve izin verilen adresler', async () => {
  const target = '/r?u=' + encodeURIComponent('https://api.redtube.com/?a=1');
  const same = await relay(req(target, { headers: { Origin: APP } }), {}, upstream());
  assert.equal(same.headers.get('Access-Control-Allow-Origin'), APP);
  const foreign = await relay(req(target, { headers: { Origin: 'https://baska.example' } }), {}, upstream());
  assert.equal(foreign.status, 403);
  const allowed = await relay(req(target, { headers: { Origin: 'https://kullanici.github.io' } }), { ALLOWED_ORIGINS: 'https://kullanici.github.io' }, upstream());
  assert.equal(allowed.headers.get('Access-Control-Allow-Origin'), 'https://kullanici.github.io');
  const pre = await relay(req(target, { method: 'OPTIONS', headers: { Origin: APP } }), {}, upstream());
  assert.equal(pre.status, 204);
  assert.match(pre.headers.get('Access-Control-Allow-Methods'), /POST/);
});

test('worker: dosyaları sunar ve kurulum profilini kendi adresiyle üretir', async () => {
  const env = { ASSETS: { fetch: async (r) => new URL(r.url).pathname === '/apple-touch-icon.png'
    ? new Response(new Uint8Array([137, 80, 78, 71]), { headers: { 'Content-Type': 'image/png' } })
    : new Response('<html>uygulama</html>', { headers: { 'Content-Type': 'text/html' } }) } };

  const page = await worker.fetch(req('/'), env);
  assert.equal(await page.text(), '<html>uygulama</html>');
  assert.equal(page.headers.get('X-Robots-Tag'), 'noindex, nofollow, noarchive');

  const profile = await worker.fetch(req('/vitrin.mobileconfig'), env);
  assert.equal(profile.headers.get('Content-Type'), 'application/x-apple-aspen-config');
  const xml = await profile.text();
  assert.ok(xml.includes(`<key>URL</key><string>${APP}/</string>`));
  assert.ok(xml.includes('<key>Icon</key><data>iVBORw==</data>'));
  assert.ok(xml.includes('com.apple.webClip.managed') && xml.includes('<key>FullScreen</key><true/>'));

  assert.deepEqual(await (await worker.fetch(req('/r?ping=1'), env)).json(), { vitrin: 'relay' });
});

test('profil: adres ve ad güvenli biçimde yazılır', () => {
  const xml = buildProfile({ url: 'https://a.example/app?x=1&y=2', iconBase64: 'QUJD', name: 'A & B' });
  assert.ok(xml.includes('<string>https://a.example/app?x=1&amp;y=2/</string>'));
  assert.ok(xml.includes('<string>A &amp; B</string>'));
  assert.ok(xml.startsWith('<?xml version="1.0"'));
});

test('IPA dağıtımı: SideStore/AltStore kaynağı ve indirme başlıkları', async () => {
  const surum = { name: 'Vitrin', bundleIdentifier: 'com.example.vitrin', version: '1.2', buildVersion: '3',
    minOSVersion: '17.0', size: 1234567, sha256: 'ab', date: '2026-11-19T10:00:00Z', note: '' };
  const assets = (has) => ({ ASSETS: { fetch: async (r) => {
    const p = new URL(r.url).pathname;
    if (p === '/ipa/surum.json' && has) return new Response(JSON.stringify(surum), { headers: { 'Content-Type': 'application/json' } });
    if (p === '/ipa/Vitrin.ipa' && has) return new Response(new Uint8Array([80, 75]), { headers: { 'Content-Type': 'text/plain' } });
    return new Response('yok', { status: 404 });
  } } });

  const src = await (await worker.fetch(req('/ipa/kaynak.json'), assets(true))).json();
  assert.equal(src.identifier, 'app.vitrin.kaynak');
  const app = src.apps[0];
  assert.equal(app.bundleIdentifier, 'com.example.vitrin');
  assert.equal(app.versions[0].downloadURL, `${APP}/ipa/Vitrin.ipa`);
  assert.equal(app.versions[0].version, '1.2');
  assert.equal(app.versions[0].size, 1234567);
  assert.equal(app.versions[0].minOSVersion, '17.0');
  assert.equal(app.downloadURL, `${APP}/ipa/Vitrin.ipa`, 'eski istemciler için tek sürüm alanı');
  assert.equal(src.iconURL, `${APP}/icon-512.png`);

  const ipa = await worker.fetch(req('/ipa/Vitrin.ipa'), assets(true));
  assert.equal(ipa.headers.get('Content-Type'), 'application/octet-stream');
  assert.match(ipa.headers.get('Content-Disposition'), /attachment; filename="Vitrin.ipa"/);

  assert.equal((await worker.fetch(req('/ipa/kaynak.json'), assets(false))).status, 404, 'IPA yokken kaynak 404');
});

test('görsel aracısı: yalnızca izinli görsel sunucuları ve yalnızca resim', async () => {
  const up = upstream('JPEG', 'image/jpeg');

  const ok = await imageProxy(req('/img?u=' + encodeURIComponent('https://pix-fl.phncdn.com/a/b.jpg?x=1')), {}, up);
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('Content-Type'), 'image/jpeg');
  assert.match(ok.headers.get('Cache-Control'), /max-age=86400/);
  assert.equal(up.calls[0].init.headers.Referer, 'https://www.pornhub.com/');

  for (const bad of ['https://evil.example/a.jpg', 'https://phncdn.com.evil.example/a.jpg', 'ftp://x.phncdn.com/a', 'bozuk']) {
    const r = await imageProxy(req('/img?u=' + encodeURIComponent(bad)), {}, up);
    assert.ok(r.status === 403 || r.status === 400, bad);
  }
  assert.equal(up.calls.length, 1, 'izinsiz adreslere istek gitmemeli');

  assert.equal((await imageProxy(req('/img?u=' + encodeURIComponent('https://x.xvideos-cdn.com/v.mp4')), {}, upstream('x', 'video/mp4'))).status, 415, 'video geçmemeli');
  assert.equal((await imageProxy(req('/img?u=' + encodeURIComponent('https://x.xvideos-cdn.com/a.jpg'), { method: 'POST', body: 'x' }), {}, up)).status, 405);
  assert.equal((await imageProxy(req('/img?u=' + encodeURIComponent('https://ornek.com/a.jpg')), { EXTRA_HOSTS: 'ornek.com' }, upstream('PNG', 'image/png'))).status, 200);
});

test('reklam engelleyici DNS profili: AdGuard DNS (Default, şifreli)', async () => {
  const res = await worker.fetch(req('/reklamsiz-dns.mobileconfig'), { ASSETS: { fetch: async () => new Response('x') } });
  assert.equal(res.headers.get('Content-Type'), 'application/x-apple-aspen-config');
  const xml = await res.text();
  assert.ok(xml.includes('<key>PayloadType</key><string>com.apple.dnsSettings.managed</string>'));
  assert.ok(xml.includes('<key>DNSProtocol</key><string>HTTPS</string>'));
  assert.ok(xml.includes('<key>ServerURL</key><string>https://dns.adguard-dns.com/dns-query</string>'));
  assert.ok(!xml.includes('family'), 'yetişkin siteleri engelleyen aile sunucusu kullanılmamalı');
  for (const a of ['94.140.14.14', '94.140.15.15', '2a10:50c0::ad1:ff', '2a10:50c0::ad2:ff']) assert.ok(xml.includes(`<string>${a}</string>`), a);
});

test('video aracısı: yalnızca Türk sitelerinin video sunucuları, Referer ve Range iletilir', async () => {
  const calls = [];
  const up = async (url, init) => { calls.push({ url, init }); return new Response('xx', { status: 206, headers: { 'Content-Type': 'video/mp4', 'Content-Range': 'bytes 0-1/100', 'Content-Length': '2', 'Accept-Ranges': 'bytes' } }); };
  const q = (u, ref) => '/v?u=' + encodeURIComponent(u) + '&ref=' + encodeURIComponent(ref);
  const ok = await videoProxy(req(q('https://cdn2.videooplayer.xyz/mp4/a.mp4', 'https://www.canlitvnews3.xyz/player/play.php?vid=1'), { headers: { Range: 'bytes=0-1' } }), {}, up);
  assert.equal(ok.status, 206);
  assert.equal(ok.headers.get('Content-Range'), 'bytes 0-1/100');
  assert.equal(ok.headers.get('Content-Type'), 'video/mp4');
  assert.equal(calls[0].init.headers.Referer, 'https://www.canlitvnews3.xyz/player/play.php?vid=1');
  assert.equal(calls[0].init.headers.Range, 'bytes=0-1');
  assert.equal((await videoProxy(req(q('https://s1.jetplayer.net/2026/a.mp4', 'https://jetplayer.net/jet/play.php?vid=2')), {}, up)).status, 206);

  for (const [u, ref] of [['https://www.xvideos.com/a.mp4', 'https://www.canlitvnews3.xyz/'], ['https://cdn2.videooplayer.xyz/a.mp4', 'https://evil.example/'],
    ['http://cdn2.videooplayer.xyz/a.mp4', 'https://jetplayer.net/'], ['https://videooplayer.xyz.evil.example/a.mp4', 'https://jetplayer.net/']]) {
    assert.equal((await videoProxy(req(q(u, ref)), {}, up)).status, 403, u);
  }
  assert.equal(calls.length, 2, 'izinsiz adreslere istek gitmemeli');
  assert.equal((await videoProxy(req(q('https://cdn2.videooplayer.xyz/a.mp4', 'https://jetplayer.net/'), { method: 'POST', body: 'x' }), {}, up)).status, 405);
  const html = async () => new Response('<html>', { status: 200, headers: { 'Content-Type': 'text/html' } });
  assert.equal((await videoProxy(req(q('https://cdn2.videooplayer.xyz/a.mp4', 'https://jetplayer.net/')), {}, html)).status, 415);
});

// ---------------------------------------------------------------- yönlendirme ve SSRF güvenliği

/** Sırayla verilen yanıtları döndüren sahte sunucu; her çağrıyı kaydeder. */
const script = (...responses) => {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, init });
    const r = responses[Math.min(calls.length - 1, responses.length - 1)];
    return typeof r === 'function' ? r(url, init) : r.clone();
  };
  fn.calls = calls;
  return fn;
};
const redirect = (status, location) => new Response(null, { status, headers: { Location: location } });
const ok = (body = '{"ok":1}', type = 'application/json', extra = {}) => new Response(body, { status: 200, headers: { 'Content-Type': type, ...extra } });
const r = (u, init) => req('/r?u=' + encodeURIComponent(u), init);

test('yönlendirme: her adımda izin listesi yeniden denetlenir', async () => {
  const up = script(redirect(302, 'https://evil.example/steal'), ok());
  const res = await relay(r('https://www.xvideos.com/a'), {}, up);
  assert.equal(res.status, 403);
  assert.match((await res.json()).error, /evil\.example/);
  assert.equal(up.calls.length, 1, 'izinsiz yönlendirme hedefine istek gitmemeli');
  assert.equal(up.calls[0].init.redirect, 'manual', 'yönlendirmeleri fetch değil aracı izlemeli');

  // İzinli bir alan adına (göreli adresle) yönlendirme izlenir
  const up2 = script(redirect(301, '/video/1'), ok('tamam', 'text/html'));
  const res2 = await relay(r('https://www.xvideos.com/a'), {}, up2);
  assert.equal(res2.status, 200);
  assert.equal(await res2.text(), 'tamam');
  assert.equal(up2.calls[1].url, 'https://www.xvideos.com/video/1');
});

test('yönlendirme: yerel ağ, metadata, kimlik bilgisi ve port hedefleri reddedilir', async () => {
  for (const loc of ['http://169.254.169.254/latest/meta-data/', 'http://127.0.0.1/', 'http://[::1]/', 'http://localhost/',
    'https://www.xvideos.com:8443/', 'https://user:pass@www.xvideos.com/', 'http://10.0.0.1/', 'file:///etc/passwd',
    'http://metadata.google.internal/', 'http://2130706433/']) {
    const up = script(redirect(302, loc), ok());
    const res = await relay(r('https://www.xvideos.com/'), {}, up);
    assert.ok([403, 502].includes(res.status), `${loc} -> ${res.status}`);
    assert.equal(up.calls.length, 1, loc);
  }
  // Aynı denetimler doğrudan istenen adreslere de uygulanır (EXTRA_HOSTS yanlış yapılandırılsa bile)
  const env = { EXTRA_HOSTS: '127.0.0.1,localhost,internal-host' };
  for (const u of ['http://127.0.0.1/', 'http://localhost/', 'http://internal-host/', 'https://user@www.pornhub.com/', 'https://www.pornhub.com:444/']) {
    const up = script(ok());
    assert.equal((await relay(r(u), env, up)).status, 403, u);
    assert.equal(up.calls.length, 0, u);
  }
});

test('adres denetimi yardımcıları', () => {
  const policy = { allows: () => true, httpOK: (h) => h === 'www.doeda.com' };
  assert.equal(checkTarget(new URL('https://www.pornhub.com/'), policy), null);
  assert.equal(checkTarget(new URL('https://www.pornhub.com:443/'), policy), null, 'varsayılan port yazılsa da geçerli');
  assert.match(checkTarget(new URL('http://www.pornhub.com/'), policy), /https/);
  assert.equal(checkTarget(new URL('http://www.doeda.com/'), policy), null);
  for (const h of ['127.0.0.1', '[::1]', 'localhost', 'router.lan', 'nas.local', 'x.internal', 'intranet']) assert.ok(isPrivateHost(h), h);
  for (const h of ['www.pornhub.com', 'doe.customcdn.org']) assert.ok(!isPrivateHost(h), h);
});

test('yönlendirme: https -> http yalnızca http sitelerine; en fazla 5 yönlendirme; döngü yok', async () => {
  const down = script(redirect(302, 'http://www.xvideos.com/'), ok());
  assert.equal((await relay(r('https://www.xvideos.com/'), {}, down)).status, 403);
  assert.equal(down.calls.length, 1);

  // Doeda yalnızca http sunuyor: https -> http yönlendirmesi ona izinli
  const doeda = script(redirect(301, 'http://www.doeda.com/x'), ok('[]'));
  assert.equal((await relay(r('https://www.doeda.com/x'), {}, doeda)).status, 200);

  // http -> https yükseltmesi her zaman izinli
  const up = script(redirect(301, 'https://www.doeda.one/a'), ok());
  assert.equal((await relay(r('https://doeda.one/a'), {}, up)).status, 200);

  let n = 0;
  const chain = script(() => redirect(302, `https://www.xvideos.com/${++n}`));
  const many = await relay(r('https://www.xvideos.com/0'), {}, chain);
  assert.equal(many.status, 502);
  assert.equal(chain.calls.length, LIMITS.maxRedirects + 1, 'ilk istek + 5 yönlendirme');

  const loop = script(redirect(302, 'https://www.xvideos.com/b'), redirect(302, 'https://www.xvideos.com/a'));
  assert.equal((await relay(r('https://www.xvideos.com/a'), {}, loop)).status, 508);
  assert.equal(loop.calls.length, 2);

  const bad = script(redirect(302, 'http://[bozuk'));
  assert.equal((await relay(r('https://www.xvideos.com/'), {}, bad)).status, 502);
});

test('yönlendirme: POST 307/308 metodu ve gövdeyi korur, 301/302/303 GET olur', async () => {
  for (const [status, method, hasBody] of [[307, 'POST', true], [308, 'POST', true], [301, 'GET', false], [302, 'GET', false], [303, 'GET', false]]) {
    const up = script(redirect(status, 'https://jetplayer.net/ajax_sources.php'), ok('{"source":[]}'));
    const res = await relay(r('https://www.canlitvnews3.xyz/ajax_sources.php', { method: 'POST', body: 'vid=1&ord=0',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }), {}, up);
    assert.equal(res.status, 200, String(status));
    const second = up.calls[1].init;
    assert.equal(second.method, method, String(status));
    assert.equal(!!second.body, hasBody, String(status));
    if (hasBody) {
      assert.equal(new TextDecoder().decode(second.body), 'vid=1&ord=0');
      assert.equal(second.headers['Content-Type'], 'application/x-www-form-urlencoded');
    } else assert.equal(second.headers['Content-Type'], undefined);
    assert.equal(second.headers.Referer, undefined, 'ref verilmediyse Referer yok');
  }
});

test('sınırlar: POST gövdesi, yanıt boyutu ve zaman aşımı', async () => {
  const up = script(ok());
  const big = 'x'.repeat(LIMITS.maxPostBytes + 1);
  assert.equal((await relay(r('https://www.doeda.one/x', { method: 'POST', body: big }), {}, up)).status, 413);
  assert.equal(up.calls.length, 0);

  // Content-Length bildirilen büyük yanıt hemen reddedilir
  const huge = script(ok('x', 'text/html', { 'Content-Length': String(LIMITS.maxRelayBytes + 1) }));
  assert.equal((await relay(r('https://www.xvideos.com/'), {}, huge)).status, 502);

  // Content-Length bildirmeden sınırı aşan yanıt akış sırasında kesilir
  const small = { ...LIMITS, maxRelayBytes: 10 };
  const res = await relay(r('https://www.xvideos.com/'), {}, script(ok('0123456789ABCDEF', 'text/html')), small);
  assert.equal(res.status, 200);
  await assert.rejects(res.text(), 'sınırı aşan gövde okunamamalı');
  const fits = await relay(r('https://www.xvideos.com/'), {}, script(ok('0123456789', 'text/html')), small);
  assert.equal(await fits.text(), '0123456789');

  // Zaman aşımı: cevap vermeyen sunucu 504 ile kesilir ve istek iptal edilir
  let aborted = false;
  const hang = async (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => { aborted = true; reject(new DOMException('iptal', 'AbortError')); }));
  const slow = await relay(r('https://www.xvideos.com/'), {}, hang, { ...LIMITS, timeoutMs: 20 });
  assert.equal(slow.status, 504);
  assert.ok(aborted, 'dış istek iptal edilmeli');

  // Bağlantı hatası: iç ayrıntı sızdırılmaz
  const boom = async () => { throw new Error('ECONNREFUSED 10.1.2.3:443 iç ayrıntı'); };
  const failed = await relay(r('https://www.xvideos.com/'), {}, boom);
  assert.equal(failed.status, 502);
  assert.doesNotMatch(JSON.stringify(await failed.json()), /ECONNREFUSED|10\.1\.2\.3/);
});

test('aracıdan geçen içerik bu sitenin adresinde betik çalıştıramaz', async () => {
  const res = await relay(r('https://www.xvideos.com/'), {}, script(ok('<script>alert(1)</script>', 'text/html')));
  assert.match(res.headers.get('Content-Security-Policy'), /sandbox/);
  assert.match(res.headers.get('Content-Security-Policy'), /default-src 'none'/);
  assert.equal(res.headers.get('Cross-Origin-Resource-Policy'), 'same-origin');
  // 304/204 gibi gövdesiz yanıtlar hata vermeden iletilir
  assert.equal((await relay(r('https://www.xvideos.com/'), {}, script(new Response(null, { status: 304 })))).status, 304);
  // Yukarı akış hata kodları aynen iletilir
  assert.equal((await relay(r('https://www.xvideos.com/'), {}, script(new Response('yok', { status: 404, headers: { 'Content-Type': 'text/html' } })))).status, 404);
});

test('CORS: başka sitelerin Origin göndermeyen tarayıcı istekleri ve ön kontroller', async () => {
  const target = 'https://api.redtube.com/?a=1';
  assert.equal((await relay(r(target, { headers: { 'Sec-Fetch-Site': 'cross-site' } }), {}, script(ok()))).status, 403);
  assert.equal((await relay(r(target, { headers: { 'Sec-Fetch-Site': 'same-origin' } }), {}, script(ok()))).status, 200);
  assert.equal((await relay(r(target, { headers: { Origin: 'null' } }), {}, script(ok()))).status, 403, 'kum havuzlu çerçeveler (Origin: null)');
  const foreignPre = await relay(r(target, { method: 'OPTIONS', headers: { Origin: 'https://baska.example' } }), {}, script(ok()));
  assert.equal(foreignPre.status, 403);
  assert.equal(foreignPre.headers.get('Access-Control-Allow-Origin'), null);
  const pre = await relay(r(target, { method: 'OPTIONS', headers: { Origin: APP, 'Access-Control-Request-Method': 'POST' } }), {}, script(ok()));
  assert.equal(pre.headers.get('Access-Control-Allow-Headers'), 'Content-Type');
  assert.equal(pre.headers.get('Access-Control-Allow-Origin'), APP);
  const same = await relay(r(target, { headers: { Origin: APP } }), {}, script(ok()));
  assert.equal(same.headers.get('Vary'), 'Origin');
  // CORS izni olan bir sitede bile izin listesi dışı adres reddedilir (CORS güvenliğin yerine geçmez)
  const up = script(ok());
  assert.equal((await relay(r('https://example.com/', { headers: { Origin: APP } }), {}, up)).status, 403);
  assert.equal(up.calls.length, 0);
  // Hata yanıtları da tarayıcının okuyabileceği CORS başlığını taşır
  assert.equal((await relay(r('https://example.com/', { headers: { Origin: APP } }), {}, up)).headers.get('Access-Control-Allow-Origin'), APP);
});

test('görsel aracısı: yönlendirme denetimi, SVG engeli, hata kodları, boyut sınırı', async () => {
  const img = (u) => req('/img?u=' + encodeURIComponent(u));
  const up = script(redirect(302, 'https://evil.example/a.jpg'), ok('JPEG', 'image/jpeg'));
  assert.equal((await imageProxy(img('https://pix-fl.phncdn.com/a.jpg'), {}, up)).status, 403);
  assert.equal(up.calls.length, 1);
  const cdn = script(redirect(302, 'https://ei.phncdn.com/b.jpg'), ok('JPEG', 'image/jpeg'));
  const moved = await imageProxy(img('https://pix-fl.phncdn.com/a.jpg'), {}, cdn);
  assert.equal(moved.status, 200);
  assert.equal(moved.headers.get('Cross-Origin-Resource-Policy'), 'same-origin');
  assert.equal(cdn.calls[1].init.headers.Referer, 'https://www.pornhub.com/');

  assert.equal((await imageProxy(img('https://pix-fl.phncdn.com/a.svg'), {}, script(ok('<svg onload=alert(1)>', 'image/svg+xml')))).status, 415);
  assert.equal((await imageProxy(img('https://pix-fl.phncdn.com/a.jpg'), {}, script(ok('<html>', 'text/html')))).status, 415);
  const missing = await imageProxy(img('https://pix-fl.phncdn.com/a.jpg'), {}, script(new Response('<html>yok', { status: 404, headers: { 'Content-Type': 'text/html' } })));
  assert.equal(missing.status, 404);
  assert.equal(await missing.text(), '', 'hata sayfasının gövdesi geçmez');
  assert.equal((await imageProxy(img('http://pix-fl.phncdn.com/a.jpg'), {}, script(ok('J', 'image/jpeg')))).status, 403, 'http yalnızca http sitelerine');
  assert.equal((await imageProxy(img('http://www.doeda.com/a.jpg'), {}, script(ok('J', 'image/jpeg')))).status, 200);
  assert.equal((await imageProxy(img('https://pix-fl.phncdn.com/a.jpg'), {}, script(ok('J', 'image/jpeg', { 'Content-Length': String(LIMITS.maxImageBytes + 1) })))).status, 502);
  const cross = await imageProxy(img('https://pix-fl.phncdn.com/a.jpg'), { ALLOWED_ORIGINS: 'https://k.github.io' }, script(ok('J', 'image/jpeg')));
  assert.equal(cross.headers.get('Cross-Origin-Resource-Policy'), 'cross-origin', 'uygulama başka adresteyse gömülebilmeli');
});

test('video aracısı: yönlendirme, Range, HEAD, hata gövdesi, zaman aşımı', async () => {
  const v = (u, init) => req('/v?u=' + encodeURIComponent(u) + '&ref=' + encodeURIComponent('https://jetplayer.net/jet/play.php?vid=1'), init);
  const video206 = () => new Response('xx', { status: 206, headers: { 'Content-Type': 'video/mp4', 'Content-Range': 'bytes 0-1/9', 'Content-Length': '2' } });
  const up = script(redirect(302, 'https://evil.example/a.mp4'), video206());
  assert.equal((await videoProxy(v('https://s1.jetplayer.net/a.mp4'), {}, up)).status, 403);
  assert.equal(up.calls.length, 1);

  const cdn = script(redirect(302, 'https://s2.jetplayer.net/b.mp4'), video206());
  const res = await videoProxy(v('https://s1.jetplayer.net/a.mp4', { headers: { Range: 'bytes=0-1' } }), {}, cdn);
  assert.equal(res.status, 206);
  assert.equal(cdn.calls[1].init.headers.Range, 'bytes=0-1', 'Range yönlendirmeden sonra da gider');
  assert.equal(cdn.calls[1].init.headers.Referer, 'https://jetplayer.net/jet/play.php?vid=1');
  assert.equal(await res.text(), 'xx');

  const http = script(redirect(302, 'http://s2.jetplayer.net/b.mp4'), video206());
  assert.equal((await videoProxy(v('https://s1.jetplayer.net/a.mp4'), {}, http)).status, 403, 'https -> http reddedilir');

  const odd = script(video206());
  await videoProxy(v('https://s1.jetplayer.net/a.mp4', { headers: { Range: 'items=0-1' } }), {}, odd);
  assert.equal(odd.calls[0].init.headers.Range, undefined, 'geçersiz Range iletilmez');

  const head = await videoProxy(v('https://s1.jetplayer.net/a.mp4', { method: 'HEAD' }), {}, script(new Response(null, { status: 200, headers: { 'Content-Type': 'video/mp4', 'Content-Length': '9' } })));
  assert.equal(head.status, 200);
  assert.equal(head.headers.get('Content-Length'), '9');

  const denied = await videoProxy(v('https://s1.jetplayer.net/a.mp4'), {}, script(new Response('<html>izin yok', { status: 403, headers: { 'Content-Type': 'text/html' } })));
  assert.equal(denied.status, 403);
  assert.equal(await denied.text(), '', 'hata sayfası bu sitenin adresinden sunulmaz');

  const hang = async (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new DOMException('iptal', 'AbortError'))));
  assert.equal((await videoProxy(v('https://s1.jetplayer.net/a.mp4'), {}, hang, { ...LIMITS, videoTimeoutMs: 20 })).status, 504);

  // Başlıklar geldikten sonra zaman aşımı akışı kesmez
  const slowBody = async () => new Response(new ReadableStream({ async start(c) { await new Promise((ok) => setTimeout(ok, 60)); c.enqueue(new TextEncoder().encode('abc')); c.close(); } }),
    { status: 200, headers: { 'Content-Type': 'video/mp4' } });
  const streamed = await videoProxy(v('https://s1.jetplayer.net/a.mp4'), {}, slowBody, { ...LIMITS, videoTimeoutMs: 20 });
  assert.equal(await streamed.text(), 'abc');
});

test('worker yönlendirmesi: /r, /img ve /v doğru işleyiciye gider (sahte ağ ile)', async () => {
  const real = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (url) => { seen.push(url); return url.includes('phncdn') ? ok('J', 'image/jpeg') : url.includes('jetplayer') ? new Response('v', { headers: { 'Content-Type': 'video/mp4' } }) : ok(); };
  try {
    assert.equal((await worker.fetch(req('/img?u=' + encodeURIComponent('https://pix-fl.phncdn.com/a.jpg')), {})).status, 200);
    assert.equal((await worker.fetch(req('/r?u=' + encodeURIComponent('https://www.eporner.com/api')), {})).status, 200);
    assert.equal((await worker.fetch(req('/v?u=' + encodeURIComponent('https://s.jetplayer.net/a.mp4') + '&ref=' + encodeURIComponent('https://jetplayer.net/p')), {})).status, 200);
    assert.deepEqual(seen, ['https://pix-fl.phncdn.com/a.jpg', 'https://www.eporner.com/api', 'https://s.jetplayer.net/a.mp4']);
  } finally { globalThis.fetch = real; }
});

test('uygulama sayfaları sıkı CSP ve çerçeveleme koruması ile sunulur; JSON ve dosyalar değil', async () => {
  const env = { ASSETS: { fetch: async (r) => new URL(r.url).pathname.endsWith('.js')
    ? new Response('x', { headers: { 'Content-Type': 'text/javascript' } })
    : new Response('<html>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } }) } };
  const page = await worker.fetch(req('/'), env);
  const csp = page.headers.get('Content-Security-Policy');
  assert.match(csp, /script-src 'self'(;|$)/, 'satır içi / yabancı betik yok');
  assert.match(csp, /style-src 'self'(;|$)/, 'satır içi stil izni yok (unsafe-inline kaldırıldı)');
  assert.match(csp, /frame-ancestors 'none'/);
  assert.match(csp, /object-src 'none'/);
  assert.equal(page.headers.get('X-Frame-Options'), 'DENY');
  assert.equal((await worker.fetch(req('/app.js'), env)).headers.get('Content-Security-Policy'), null);
});

test('site şifresi: girişsiz hiçbir şey açılmaz; doğru şifre oturum çerezi verir', async () => {
  const PW = 'deneme-Sifre!42';
  const env = { SITE_PASSWORD: PW, ASSETS: { fetch: async () => new Response('<html>uygulama</html>', { headers: { 'Content-Type': 'text/html' } }) } };
  const fast = { delayMs: 0 };

  // Şifre tanımlı değilse kapı yok
  assert.equal(await gate(req('/'), { ASSETS: env.ASSETS }), null);

  // Sayfa -> giriş sayfasına; aracı, görsel, video, profil, IPA -> 401
  const home = await worker.fetch(req('/?q=1', { headers: { 'Sec-Fetch-Mode': 'navigate' } }), env);
  assert.equal(home.status, 302);
  assert.equal(home.headers.get('Location'), '/giris?next=%2F%3Fq%3D1');
  for (const p of ['/r?ping=1', '/img?url=x', '/v?url=x', '/vitrin.mobileconfig', '/ipa/kaynak.json', '/app.js', '/core/net.js']) {
    const r = await worker.fetch(req(p), env);
    assert.equal(r.status, 401, p);
  }
  // Giriş sayfası ve stil açık; sayfada şifre yok, betik yok
  const login = await worker.fetch(req('/giris?next=/x'), env);
  const html = await login.text();
  assert.equal(login.status, 200);
  assert.ok(!html.includes(PW) && !/<script/i.test(html));
  assert.match(login.headers.get('Content-Security-Policy'), /default-src 'none'/);
  assert.equal((await gate(req('/style.css'), env)), null);

  // Yanlış şifre: 401, çerez yok
  const form = (sifre, next = '/') => req('/giris', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ sifre, next }).toString() });
  const bad = await gate(form('yanlis'), env, fast);
  assert.equal(bad.status, 401);
  assert.equal(bad.headers.get('Set-Cookie'), null);
  assert.match(await bad.text(), /Şifre yanlış/);

  // Doğru şifre: güvenli çerez + yalnızca kendi adresine dönüş
  const ok = await gate(form(PW, '/?q=1'), env, fast);
  assert.equal(ok.status, 303);
  assert.equal(ok.headers.get('Location'), '/?q=1');
  const cookie = ok.headers.get('Set-Cookie');
  assert.match(cookie, /^vitrin_oturum=\d+\.[\w-]+; Path=\/; Max-Age=7776000; HttpOnly; SameSite=Lax; Secure$/);
  assert.ok(!cookie.includes(PW));
  for (const evil of ['//kotu.example', 'https://kotu.example', '/\\kotu.example']) {
    assert.equal((await gate(form(PW, evil), env, fast)).headers.get('Location'), '/', evil);
  }

  // Çerezle her şey açılır
  const token = cookie.split(';')[0].split('=')[1];
  const withCookie = (p) => req(p, { headers: { Cookie: `x=1; vitrin_oturum=${token}` } });
  assert.equal(await (await worker.fetch(withCookie('/'), env)).text(), '<html>uygulama</html>');
  assert.deepEqual(await (await worker.fetch(withCookie('/r?ping=1'), env)).json(), { vitrin: 'relay' });

  // Sahte, süresi geçmiş ya da başka şifreyle imzalanmış oturum geçmez; şifre değişince eskiler düşer
  assert.equal(await validSession(PW, token), true);
  assert.equal(await validSession(PW, token.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'))), false);
  assert.equal(await validSession(PW, `9999999999.${token.split('.')[1]}`), false);
  assert.equal(await validSession(PW, await makeSession(PW, Date.now() - 91 * 86400e3)), false);
  assert.equal(await validSession('yeni-sifre', token), false);
  assert.equal(await validSession(PW, ''), false);

  // Çıkış çerezi siler
  const out = await worker.fetch(withCookie('/cikis'), env);
  assert.equal(out.status, 303);
  assert.match(out.headers.get('Set-Cookie'), /Max-Age=0/);
});
