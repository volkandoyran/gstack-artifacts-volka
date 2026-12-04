// Uçtan uca deneme: uygulamayı gerçek bir tarayıcıda (Chromium, iPhone boyutunda) açar.
// Siteler yerine SAHTE, nötr veriler kullanılır; hiçbir gerçek siteye istek gitmez.
// Aracı kodu (relay/worker.js) aynen çalışır; yalnızca "dış dünya" sahtedir.
//   node tests/smoke.mjs [ekran görüntüsü klasörü]
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium, startServer, openApp, seen, sawMedia } from './fixtures.mjs';

const shots = process.argv[2] || null;

// Ekrana yanlışlıkla nesne/boolean yazılmadığını denetler ("[object …]", "false").
const noJunk = async (page, where) => {
  const text = await page.textContent('#app');
  assert.doesNotMatch(text, /\[object |\bfalse|\bundefined\b|\bnull\b|NaN/, `${where}: ekranda bozuk metin`);
};
const shot = async (page, name) => { await noJunk(page, name); if (shots) { await page.waitForTimeout(450); await mkdir(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, name) }); } };
const titles = (page) => page.$$eval('#grid .card .title', (els) => els.map((e) => e.textContent));

// ---------------------------------------------------------------- senaryolar

const browser = await chromium.launch();
let failed = false;
try {
  // === 1) Aracı varken: tüm kaynaklar
  const server = await startServer({ withRelay: true });
  const base = `http://127.0.0.1:${server.address().port}`;
  const { context, page, problems } = await openApp(browser, base);

  await page.waitForSelector('.gate');
  assert.equal(await page.$('#grid'), null, '18+ onayından önce içerik görünmemeli');
  await shot(page, '1-yas-onayi.png');
  await page.click('.gate .btn.primary');
  await page.waitForFunction(() => document.querySelectorAll('#grid .card').length >= 8 && !document.querySelector('.loading'));

  // Ana sayfa yenilenebilir; sonuçlar kaybolmaz
  assert.match(await page.textContent('[aria-label^="Sıralama"]'), /Önerilen/, 'aramasız ana sayfa önerilen akış');
  await page.click('[aria-label="Akışı yenile"]');
  await page.waitForFunction(() => document.querySelectorAll('#grid .card').length >= 8 && !document.querySelector('.loading'));
  const list = await titles(page);
  assert.equal(list.length, 8, `8 kart beklenirdi: ${list.join(' | ')}`);
  assert.ok(!list.some((t) => /liseli/i.test(t)), 'güvenlik filtresi');
  assert.equal(list.filter((t) => /sahil boyunca/i.test(t)).length, 1, 'aynı video (Eporner + Pornhub) tek kart');
  assert.equal(list.filter((t) => /havuz/i.test(t)).length, 1, 'aynı video (Pornhub + RedTube) tek kart');
  assert.match(await page.textContent('#head'), /2 yinelenen video gizlendi/);
  const badges = await page.$$eval('#grid .card .meta .src', (els) => els.map((e) => e.textContent));
  assert.ok(badges.some((b) => / \+1$/.test(b)), 'kopyası olan kartta +1 görünmeli');
  assert.ok(await page.$('.install'), 'Safari\'de kurulum önerisi görünmeli');
  // Görsel sunucusu engelli (ei.phncdn.com tarayıcıdan açılmıyor): kapak aracıdan gelmeli
  await page.waitForFunction(() => [...document.querySelectorAll('#grid img')].some((i) => i.src.includes('/img?u=') && i.naturalWidth > 0));
  const proxied = await page.$$eval('#grid img', (els) => els.filter((i) => i.src.includes('/img?u=')).map((i) => decodeURIComponent(i.src)));
  assert.ok(proxied.some((s) => s.includes('ei.phncdn.com/p1.jpg')), proxied.join(' | '));
  await shot(page, '2-kesfet.png');

  // Kategori + arama: Türk sitesine Türkçe, yabancıya İngilizce terim
  seen.length = 0;
  await page.click('.chip:has-text("Sarışın")');
  await page.waitForFunction(() => !document.querySelector('.loading'));
  // Arama kutusu sonuçlar gelirken yeniden oluşturulmamalı (telefonda klavye kapanır)
  await page.evaluate(() => { window.__q = document.querySelector('input[name=q]'); });
  await page.fill('input[name=q]', 'ofis');
  await page.press('input[name=q]', 'Enter');
  await page.waitForFunction(() => !document.querySelector('.loading'));
  assert.ok(await page.evaluate(() => document.querySelector('input[name=q]') === window.__q), 'arama kutusu yerinde kalmalı');
  // Filtre panelinde kategori seçmek paneli baştan kurmamalı (animasyon/kaydırma zıplaması)
  await page.click('[aria-label^="Filtreler"]');
  await page.waitForSelector('#sheet .panel');
  await page.evaluate(() => { window.__panel = document.querySelector('#sheet .panel'); });
  await page.click('#sheet .panel-body .chip:has-text("Esmer")');
  assert.ok(await page.evaluate(() => document.querySelector('#sheet .panel') === window.__panel), 'panel yerinde kalmalı');
  assert.equal(await page.getAttribute('#sheet .panel-body .chip:has-text("Esmer")', 'aria-pressed'), 'true');
  await page.keyboard.press('Escape');
  await page.waitForSelector('#sheet .panel', { state: 'detached' });
  await page.waitForFunction(() => !document.querySelector('.loading'));
  const sent = seen.map(decodeURIComponent).join('\n');
  assert.match(sent, /pornhub\.com\/webmasters\/search\?search=blonde\+office/, sent);
  assert.match(sent, /doeda\.com\/wp-json\/wp\/v2\/posts\?.*search=sarışın\+ofis/, sent);
  await page.click('.chip.clear');
  await page.fill('input[name=q]', '');
  await page.press('input[name=q]', 'Enter');
  await page.waitForFunction(() => document.querySelectorAll('#grid .card').length === 8 && !document.querySelector('.loading'));

  // Oynatıcı: korumalı çerçeve, kaynak değiştirme, favori
  await page.click('#grid .card:has-text("Sahil Boyunca")');
  await page.waitForSelector('#player iframe');
  const frame = await page.$eval('#player iframe', (f) => ({ src: f.src, sandbox: f.getAttribute('sandbox'), ref: f.getAttribute('referrerpolicy') }));
  assert.ok(/pornhub\.com\/embed\/p1|eporner\.com\/embed\/e1/.test(frame.src), frame.src);
  assert.equal(frame.sandbox, 'allow-scripts allow-same-origin allow-presentation allow-forms', 'açılır pencere / üst sayfa izni olmamalı');
  assert.equal(frame.ref, 'origin');
  assert.equal(await page.$$eval('#player .source-opt', (o) => o.length), 2, 'iki kaynak seçilebilmeli');
  await page.click('#player .source-opt:not(.on)');
  await page.waitForFunction((old) => document.querySelector('#player iframe')?.src !== old, frame.src);
  await page.evaluate(() => { window.__frame = document.querySelector('#player iframe'); });
  await page.click('#player [aria-label="Favori"]');
  assert.ok(await page.evaluate(() => document.querySelector('#player iframe') === window.__frame), 'favori eklemek oynatıcıyı baştan başlatmamalı');
  await shot(page, '3-oynatici.png');
  await page.evaluate(() => { window.__imgs = [...document.querySelectorAll('#grid img')]; });
  await page.click('#player [data-close]');
  assert.ok(await page.evaluate(() => window.__imgs.filter((img) => img.isConnected).length >= window.__imgs.length - 1), 'oynatıcı kapanınca diğer kapaklar yeniden yüklenmemeli');

  // Geri tuşu (iPhone'da geri kaydırma) siteden çıkmaz, oynatıcıyı kapatır
  const before = page.url();
  await page.click('#grid .card:has-text("Ofiste")');
  await page.waitForSelector('#player iframe');
  await page.goBack();
  await page.waitForSelector('#player', { state: 'hidden' });
  assert.equal(page.url(), before, 'geri tuşu siteden çıkmamalı');
  assert.ok(await page.$('#grid .card'), 'liste yerinde');

  // Türk sitesi: sayfa aracıdan okunur, yalnızca oynatıcı çerçevesi açılır
  await page.click('#grid .card:has-text("Komşuyla")');
  await page.waitForSelector('#player iframe');
  assert.match(await page.$eval('#player iframe', (f) => f.src), /^https:\/\/oynatici\.test\/player\/play\.php\?vid=[0-9a-f]{32}$/);
  await page.click('#player [data-close]');

  // XVideos: video sayfası aracıdan okunur, akış doğrudan <video> ile açılır; açılmazsa gömülüye geçilir.
  await page.click('#grid .card:has-text("Dağ evinde")');
  await page.waitForSelector('#player iframe');   // sahte akış 404 verir -> gömülü oynatıcıya düşülmeli
  assert.match(await page.$eval('#player iframe', (f) => f.src), /^https:\/\/www\.xvideos\.com\/embedframe\/xv1$/);
  assert.match(await page.textContent('#player'), /doğrudan açılamadı/);
  assert.ok(sawMedia.some((u) => u.endsWith('/360.mp4')), 'önce doğrudan akış denenmeli');
  await page.click('#player [data-close]');

  // Favoriler ve izlenenleri gizleme
  await page.click('[aria-label="Favoriler"]');
  assert.equal((await titles(page)).length, 1);
  await shot(page, '5-favoriler.png');
  // Alt sekme çubuğu (telefon) ve geri tuşu ile alt sayfadan dönüş
  assert.ok(await page.$('#tabs:not([hidden]) [aria-label="Geçmiş"]'), 'telefonda alt sekme çubuğu');
  await page.goBack();
  await page.waitForSelector('.searchwrap');
  assert.equal(await page.getAttribute('#tabs [aria-label="Keşfet"]', 'aria-current'), 'page', 'geri tuşu Keşfet\'e döner');
  await page.click('[aria-label="Favoriler"]');
  // Geçmiş: açılan videolar en son açılan başta
  await page.click('[aria-label="Geçmiş"]');
  const history = await titles(page);
  assert.equal(history.length, 4, history.join(' | '));
  assert.match(history[0], /Dağ evinde/);
  await shot(page, '6-gecmis.png');
  // Kaynak durumu: her kaynak süre ve sonuç sayısıyla
  await page.click('[aria-label="Keşfet"]');
  await page.click('[aria-label^="Kaynak durumu"]');
  await page.waitForSelector('#health .health-row');
  assert.equal(await page.$$eval('#health .health-row', (r) => r.length), 7);
  assert.match(await page.textContent('#health'), /Pornhub\s*\d+ sonuç/);
  await page.click('#sheet [aria-label="Paneli kapat"]');
  await page.waitForSelector('#sheet .panel', { state: 'detached' });
  await page.click('[aria-label^="Sıralama"]');
  await page.waitForSelector('#sheet [role=radiogroup]');
  await page.focus('#sheet [role=radio][aria-checked=true]');
  await page.keyboard.press('ArrowDown');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'En yeni', 'ok tuşu sonraki seçeneğe gider');
  assert.equal(await page.$$eval('#sheet [role=radio][tabindex="0"]', (r) => r.length), 1, 'grupta tek Tab durağı');
  await page.goBack();
  await page.waitForSelector('#sheet .panel', { state: 'detached' });
  // Son aramalar arama kutusuna odaklanınca görünür; Tab ile içlerine inilebilir
  await page.focus('input[name=q]');
  assert.match(await page.textContent('.recent'), /ofis/);
  await page.keyboard.press('Tab');
  assert.ok(await page.evaluate(() => !!document.activeElement.closest('.recent') && getComputedStyle(document.querySelector('.recent')).display !== 'none'), 'Tab ile son aramalara inilir, liste kapanmaz');
  await page.click('[aria-label="Ayarlar"]');
  await page.waitForSelector('#settings h3');
  assert.match(await page.textContent('#settings'), /Durum: bağlı/);
  assert.match(await page.textContent('#settings'), /İzleme geçmişini temizle \(4 video\)/);
  await shot(page, '4-ayarlar.png');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#settings button:has-text("İndir")')]);
  const backup = JSON.parse(await (await import('node:fs/promises')).readFile(await download.path(), 'utf8'));
  assert.equal(backup.app, 'vitrin');
  assert.ok(backup.favorites.length >= 1 && backup.history.length >= 1, 'yedekte favoriler ve geçmiş var');
  backup.favorites.push({ providerID: 'eporner', remoteID: 'yedek1', title: 'Yedekten gelen video', embedURL: 'javascript:alert(1)' });
  await page.setInputFiles('#settings input[type=file]', { name: 'vitrin-yedek.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await page.waitForSelector('.toast:has-text("Yedek yüklendi")');
  assert.match(await page.textContent('.toast'), /1 favori/);
  await page.click('#settings label:has-text("İzlediklerimi gizle") input');
  await page.click('[aria-label="Keşfet"]');
  await page.waitForFunction(() => document.querySelectorAll("#grid .card").length === 4 && !document.querySelector('.loading'));
  assert.match(await page.textContent('#head'), /izlenmiş/);

  // Kurulum profili
  const profile = await page.request.get(base + '/vitrin.mobileconfig');
  assert.equal(profile.headers()['content-type'], 'application/x-apple-aspen-config');
  assert.ok((await profile.text()).includes(`<key>URL</key><string>${base}/</string>`));
  assert.deepEqual(problems, [], problems.join('\n'));
  await context.close();
  server.close();

  // === 2) Aracı yokken: yalnızca tarayıcıdan doğrudan okunabilen kaynaklar
  const bare = await startServer({ withRelay: false });
  const bareBase = `http://127.0.0.1:${bare.address().port}`;
  const second = await openApp(browser, bareBase);
  await second.page.click('.gate .btn.primary');
  await second.page.waitForFunction(() => document.querySelectorAll('#grid .card').length >= 3 && !document.querySelector('.loading'));
  const direct = await titles(second.page);
  assert.equal(direct.length, 3, direct.join(' | '));   // Eporner (2) + Doeda One (1)
  assert.match(await second.page.textContent('#head'), /Aracı olmadığı için kapalı: XVideos, XNXX, Pornhub, RedTube, Doeda\./);
  assert.equal(await second.page.$('.seg'), null, 'Hentai/tür seçimi kalmamalı');
  await second.page.click('#grid .card:has-text("Eski arkadaşlar")');
  await second.page.waitForSelector('#player .frame.center');
  assert.match(await second.page.textContent('#player'), /aracı \(relay\) gerekli/);
  assert.deepEqual(second.problems, [], second.problems.join('\n'));
  await second.context.close();
  bare.close();

  // === 3) Özel koleksiyonlar ve çevrimdışı mod (service worker açık)
  const third = await startServer({ withRelay: true });
  const thirdBase = `http://127.0.0.1:${third.address().port}`;
  const t = await openApp(browser, thirdBase, { serviceWorker: true });
  const pg = t.page;
  await pg.click('.gate .btn.primary');
  await pg.waitForFunction(() => document.querySelectorAll('#grid .card').length >= 8 && !document.querySelector('.loading'));
  await pg.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });

  // Oynatıcıdan yeni koleksiyon oluştur + ekle
  await pg.click('#grid .card:has-text("Sahil Boyunca")');
  await pg.waitForSelector('#player iframe');
  await pg.click('#player .collect-btn');
  await pg.waitForSelector('#sheet .panel[data-kind=collect]');
  assert.match(await pg.textContent('#sheet .panel-body'), /Henüz koleksiyonun yok/);
  await pg.click('#sheet button:has-text("Oluştur ve ekle")');
  assert.match(await pg.textContent('#sheet .err'), /boş olamaz/, 'boş ad reddedilir');
  await pg.fill('#sheet input[name=name]', 'Hafta sonu');
  await pg.press('#sheet input[name=name]', 'Enter');
  await pg.waitForSelector('#sheet .panel-body input[type=checkbox]');
  assert.equal(await pg.isChecked('#sheet .panel-body input[type=checkbox]'), true, 'video yeni koleksiyona eklendi');
  await shot(pg, '6-koleksiyona-ekle.png');
  await pg.click('#sheet [aria-label="Paneli kapat"]');
  await pg.waitForSelector('#sheet .panel', { state: 'detached' });
  assert.match(await pg.textContent('#player .collect-btn'), /Koleksiyonda · 1/);
  await pg.click('#player [data-close]');

  // Favoriler sayfasında koleksiyon şeridi: seç, adını değiştir, sil + geri al
  await pg.click('#tabs [aria-label="Favoriler"]');
  await pg.waitForSelector('.colbar');
  await pg.click('.colbar .chip:has-text("Hafta sonu · 1")');
  assert.equal((await titles(pg)).length, 1);
  await pg.click('.col-head button:has-text("Adını değiştir")');
  await pg.waitForSelector('#sheet .panel[data-kind=name]');
  assert.equal(await pg.evaluate(() => document.activeElement?.name), 'name', 'ad alanı odakta');
  await pg.fill('#sheet input[name=name]', 'Sonra izle');
  await pg.click('#sheet button:has-text("Kaydet")');
  await pg.waitForSelector('.colbar .chip.on:has-text("Sonra izle")');
  await shot(pg, '7-koleksiyon.png');
  await pg.click('.col-head button:has-text("Sil")');
  await pg.waitForFunction(() => !document.querySelector('.colbar .col-chip'));
  await pg.click('.toast button:has-text("Geri al")');
  await pg.waitForSelector('.colbar .chip.on:has-text("Sonra izle · 1")');
  await pg.click('.colbar .chip:has-text("Yeni koleksiyon")');
  await pg.fill('#sheet input[name=name]', 'sonra İZLE');
  await pg.press('#sheet input[name=name]', 'Enter');
  assert.match(await pg.textContent('#sheet .err'), /zaten var/);
  await pg.fill('#sheet input[name=name]', 'Boş liste');
  await pg.press('#sheet input[name=name]', 'Enter');
  await pg.waitForSelector('.colbar .chip.on:has-text("Boş liste · 0")');
  assert.match(await pg.textContent('#main'), /Koleksiyon boş/);
  await pg.click('.colbar .chip:has-text("Sonra izle")');

  // Kayıtlı videonun kapağı service worker önbelleğine alınır
  const coverCount = () => pg.evaluate(async () => (await (await caches.open('vitrin-kapak-v1')).keys()).length);
  for (let i = 0; i < 60 && (await coverCount()) < 1; i++) await pg.waitForTimeout(250);
  assert.equal(await coverCount(), 1, 'koleksiyondaki videonun kapağı önbellekte');

  // İnternet kesilir: kayıtlı videolar ve kapakları görünür, arama/oynatma anlaşılır mesaj verir
  await t.context.setOffline(true);
  await pg.waitForSelector('.net-pill');
  assert.equal(await pg.$('[aria-label^="Kaynak durumu"]'), null, 'çevrimdışıyken yanıltıcı kaynak durumu gösterilmez');
  await pg.waitForFunction(() => { const i = document.querySelector('#grid img'); return i && i.src.includes('/img?u=') && i.complete && i.naturalWidth > 0; });
  await pg.click('#grid .card-open');
  await pg.waitForSelector('#player .frame.center');
  assert.match(await pg.textContent('#player'), /İnternet bağlantısı yok/);
  await pg.click('#player [data-close]');
  await pg.reload();   // kabuk önbellekten açılır
  await pg.waitForSelector('.empty:has-text("İnternet bağlantısı yok")');
  await shot(pg, '8-cevrimdisi.png');
  await pg.click('#tabs [aria-label="Favoriler"]');
  await pg.click('.colbar .chip:has-text("Sonra izle")');
  await pg.waitForFunction(() => { const i = document.querySelector('#grid img'); return i && i.complete && i.naturalWidth > 0; });

  // Bağlantı geri gelince arama kendiliğinden yenilenir
  await t.context.setOffline(false);
  await pg.waitForSelector('.toast:has-text("Bağlantı geri geldi")');
  await pg.waitForFunction(() => !document.querySelector('.net-pill'));
  await pg.click('#tabs [aria-label="Keşfet"]');
  await pg.waitForFunction(() => document.querySelectorAll('#grid .card').length >= 8 && !document.querySelector('.loading'));
  assert.deepEqual(t.problems, [], t.problems.join('\n'));
  await t.context.close();
  third.close();

  // === 4) Site şifresi: girişsiz uygulama, aracı ve görseller açılmaz; girişten sonra her şey çalışır
  const PW = 'deneme-Sifre!42';
  const locked = await startServer({ withRelay: true, password: PW });
  const lockedBase = `http://127.0.0.1:${locked.address().port}`;
  const l = await openApp(browser, lockedBase, { serviceWorker: true });
  await l.page.waitForSelector('form.login');
  assert.match(l.page.url(), /\/giris\?next=%2F$/);
  assert.equal((await l.page.request.get(lockedBase + '/r?ping=1')).status(), 401);
  await l.page.fill('input[name=sifre]', 'yanlis');
  await l.page.click('form.login button');
  await l.page.waitForSelector('.err:has-text("Şifre yanlış")');
  await l.page.fill('input[name=sifre]', PW);
  await l.page.click('form.login button');
  await l.page.waitForSelector('.gate .btn.primary');
  await l.page.click('.gate .btn.primary');
  await l.page.waitForFunction(() => document.querySelectorAll('#grid .card').length >= 8 && !document.querySelector('.loading'));
  await l.page.waitForFunction(() => [...document.querySelectorAll('#grid img')].some((i) => i.src.includes('/img?') && i.complete && i.naturalWidth > 0));
  await l.page.click('[aria-label="Ayarlar"]');
  await l.page.click('#settings a[href="/cikis"]');
  await l.page.waitForSelector('form.login');
  assert.equal((await l.page.request.get(lockedBase + '/r?ping=1')).status(), 401, 'çıkıştan sonra aracı kapanmalı');
  assert.deepEqual(l.problems, [], l.problems.join('\n'));
  await l.context.close();
  locked.close();

  console.log('Uçtan uca deneme başarılı: 18+ kapısı, güvenlik filtresi, yinelenen birleştirme, iki dilli arama, korumalı oynatıcı, doğrudan akış + gömülüye düşme, kaynak değiştirme, favoriler, izlenenleri gizleme, profil, aracısız kip, özel koleksiyonlar, çevrimdışı mod, site şifresi.');
} catch (e) {
  failed = true;
  console.error('DENEME BAŞARISIZ:\n', e);
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
