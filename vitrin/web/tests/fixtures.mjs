// Uçtan uca denemelerin ortak düzeneği: sahte siteler (nötr veriler), yerel sunucu (gerçek worker
// kodu + site dosyaları) ve uygulamayı tarayıcıda açma. Hiçbir gerçek siteye istek gitmez.
// Kullananlar: tests/smoke.mjs (işlev denemesi), tests/gorsel.mjs (ekran boyutları ve görsel denetim).
import http from 'node:http';
import zlib from 'node:zlib';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import worker, { relay, imageProxy, gate } from '../relay/worker.js';

// Playwright hem yerel node_modules'tan hem de genel kurulumdan (NODE_PATH) yüklenebilsin.
export const { chromium } = createRequire(import.meta.url)('playwright');

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'site');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
  '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

// ---------------------------------------------------------------- sahte veriler (başlıklar nötr)

const thumb = (label, hue) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 180"><rect width="320" height="180" fill="hsl(${hue} 45% 32%)"/><text x="160" y="98" font-family="sans-serif" font-size="22" fill="#fff" text-anchor="middle">${label}</text></svg>`;
// Görsel aracısı yalnızca raster görselleri geçirir (SVG betik taşıyabilir): aracıdan gelen sahte kapaklar PNG.
function png(hue, w = 32, h = 18) {
  const [r, g, b] = [hue % 256, (hue * 3) % 256, (hue * 7) % 256];
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const x of buf) c = crcTable[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set([r, g, b], y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const hueOf = (s) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7);

const EPORNER = { videos: [
  { id: 'e1', title: 'Sabah yürüyüşü sahil boyunca', keywords: 'outdoor, beach', views: 12000, rate: '4.4', url: 'https://www.eporner.com/video-e1/x/', added: '2026-11-10 10:00:00', length_sec: 725, embed: 'https://www.eporner.com/embed/e1/', default_thumb: { src: 'https://img.test/e1.jpg' } },
  { id: 'e2', title: 'Ofiste uzun bir gün', keywords: 'office', views: 800, rate: '3.9', url: 'https://www.eporner.com/video-e2/x/', added: '2026-11-12 10:00:00', length_sec: 1310, embed: 'https://www.eporner.com/embed/e2/', default_thumb: { src: 'https://img.test/e2.jpg' } },
  { id: 'e3', title: 'Engellenmesi gereken liseli başlığı', keywords: '', views: 5, rate: '1', url: 'https://www.eporner.com/video-e3/x/', added: '2026-11-12 10:00:00', length_sec: 100, embed: 'https://www.eporner.com/embed/e3/', default_thumb: { src: 'https://img.test/e3.jpg' } },
] };
const PORNHUB = { videos: [
  { duration: '12:06', views: 90000, video_id: 'p1', rating: 88, title: 'Sabah Yürüyüşü Sahil Boyunca - HD', url: 'https://www.pornhub.com/view_video.php?viewkey=p1', default_thumb: 'https://ei.phncdn.com/p1.jpg', publish_date: '2026-11-09 10:00:00', tags: [{ tag_name: 'outdoor' }] },
  { duration: '8:20', views: 4000, video_id: 'p2', rating: 71, title: 'Havuz başında öğleden sonra', url: 'https://www.pornhub.com/view_video.php?viewkey=p2', default_thumb: 'https://img.test/p2.jpg', publish_date: '2026-11-11 10:00:00', tags: [] },
] };
const REDTUBE = { videos: [
  { video: { duration: '8:20', views: 300, video_id: 'r1', rating: 60, title: 'Havuz Başında Öğleden Sonra', url: 'https://www.redtube.com/r1', embed_url: 'https://embed.redtube.com/?id=r1', default_thumb: 'https://img.test/r1.jpg', publish_date: '2026-11-11 12:00:00', tags: [] } },
] };
const xBlock = (host, id, eid, title, minutes, hd) => `<div id="video_${eid}" data-id="${id}" data-eid="${eid}" class="thumb-block"><div class="thumb"><a href="/video.${eid}/x"><img src="https://img.test/${eid}.jpg"><span class="video-hd-mark">${hd}p</span></a></div><p class="title"><a href="/video.${eid}/x" title="${title}">${title} <span class="duration">${minutes} min</span></a></p><p class="metadata"><span class="duration">${minutes} min</span> 1.2M <span class="sprfluous">Views</span></p></div>`;
const XVIDEOS = '<html><body>' + xBlock('xv', 101, 'xv1', 'Dağ evinde hafta sonu', 21, 1080) + xBlock('xv', 102, 'xv2', 'Yağmurlu bir akşam', 9, 720) + '</body></html>';
const XNXX = '<html><body>' + xBlock('xn', 201, 'xn1', 'Şehir turu ve akşam yemeği', 15, 720) + '</body></html>';
const wpPost = (id, base, title) => ({ id, date_gmt: '2026-11-14T10:10:22', link: `${base}/yazi-${id}/`, title: { rendered: title }, views: String(id * 3),
  class_list: ['post', 'category-konulu', 'category-masaj-1'], _embedded: { 'wp:featuredmedia': [{ source_url: `${base}/wp-content/uploads/g${id}.jpeg` }] } });
const DOEDA = [wpPost(11, 'http://www.doeda.com', 'Komşuyla kahve sohbeti'), wpPost(12, 'http://www.doeda.com', 'Tatil dönüşü sürpriz')];
const DOEDA_ONE = [wpPost(21, 'https://www.doeda.one', 'Eski arkadaşlar buluşması')];
const DOEDA_PAGE = '<html><body><div id="video"><iframe src="https://oynatici.test/player/play.php?vid=0123456789abcdef0123456789abcdef"></iframe></div></body></html>';

export const seen = [];   // aracıya gelen dış istekler
export const sawMedia = [];   // tarayıcının doğrudan istediği video dosyaları
async function fakeUpstream(url) {
  seen.push(url);
  const u = new URL(url);
  const respond = (body, type) => new Response(body, { status: 200, headers: { 'Content-Type': type } });
  if (u.hostname === 'www.pornhub.com') return respond(JSON.stringify(PORNHUB), 'application/json');
  if (u.hostname === 'api.redtube.com') return respond(JSON.stringify(REDTUBE), 'application/json');
  if (u.hostname === 'www.xvideos.com' && u.pathname.startsWith('/video.')) {
    return respond("<script>html5player.setVideoHLS('https://media.test/hls.m3u8');html5player.setVideoUrlHigh('https://media.test/360.mp4');</script>", 'text/html');
  }
  if (u.hostname === 'www.xvideos.com') return respond(XVIDEOS, 'text/html');
  if (u.hostname === 'www.xnxx.com') return respond(XNXX, 'text/html');
  if (u.hostname === 'www.doeda.com' && u.pathname.startsWith('/wp-json/')) return respond(JSON.stringify(u.searchParams.get('page') === '1' ? DOEDA : []), 'application/json');
  if (u.hostname === 'www.doeda.com' && u.pathname.endsWith('.jpeg')) return respond(png(hueOf(u.pathname)), 'image/png');
  // Telefonun doğrudan erişemediği (engelli) görsel sunucusu: aracı üzerinden gelir
  if (u.hostname.endsWith('phncdn.com')) return respond(png(200), 'image/png');
  if (u.hostname === 'www.doeda.com' || u.hostname === 'www.doeda.one') return respond(DOEDA_PAGE, 'text/html');
  return new Response('yok', { status: 404 });
}

// ---------------------------------------------------------------- yerel sunucu (worker + dosyalar)

export function startServer({ withRelay, password }) {
  const env = { ...(password ? { SITE_PASSWORD: password } : {}), ASSETS: { fetch: async (request) => {
    let p = new URL(request.url).pathname;
    if (p.endsWith('/')) p += 'index.html';
    try {
      return new Response(await readFile(path.join(root, p)), { headers: { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' } });
    } catch { return new Response('bulunamadı', { status: 404 }); }
  } } };
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const request = new Request(`http://${req.headers.host}${req.url}`, { method: req.method, headers: req.headers,
      body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
    const pathname = new URL(request.url).pathname;
    const response = await gate(request, env, { delayMs: 50 }) || (pathname === '/r'
      ? (withRelay ? await relay(request, env, fakeUpstream) : new Response('yok', { status: 404 }))
      : pathname === '/img'
        ? (withRelay ? await imageProxy(request, env, fakeUpstream) : new Response('yok', { status: 404 }))
        : await worker.fetch(request, env));
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

export async function openApp(browser, base, { width = 390, height = 844, mobile = true, serviceWorker = false } = {}) {
  // Service worker yalnızca çevrimdışı senaryosunda açılır (diğerlerinde istekler doğrudan sahte ağa gider).
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile, serviceWorkers: serviceWorker ? 'allow' : 'block' });
  const page = await context.newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(`sayfa hatası: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(`konsol: ${m.text()}`); });
  // Tarayıcının doğrudan gittiği adresler (CORS izni olan API'ler, görseller, oynatıcılar)
  await context.route((url) => !url.href.startsWith(base), async (route) => {
    const u = new URL(route.request().url());
    const json = (body) => route.fulfill({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify(body) });
    if (u.hostname === 'www.eporner.com' && u.pathname.startsWith('/api/')) return json(u.searchParams.get('page') === '1' ? EPORNER : { videos: [] });
    if (u.hostname === 'www.doeda.one' && u.pathname.startsWith('/wp-json/')) return json(u.searchParams.get('page') === '1' ? DOEDA_ONE : []);
    if (u.hostname === 'img.test' || u.pathname.endsWith('.jpeg')) return route.fulfill({ status: 200, contentType: 'image/svg+xml', body: thumb(u.pathname.replace(/\W/g, '').slice(0, 6), hueOf(u.pathname)) });
    if (u.hostname === 'media.test') { sawMedia.push(u.href); return route.fulfill({ status: 404, body: 'yok' }); }
    if (/embed|play\.php/.test(u.href)) return route.fulfill({ status: 200, contentType: 'text/html', body: `<meta charset="utf-8"><body style="margin:0;background:#111;color:#fff;font:16px sans-serif;display:grid;place-items:center;height:100vh;text-align:center">▶ sahte oynatıcı<br>${u.hostname}</body>` });
    return route.abort();
  });
  await page.goto(base + '/');
  return { context, page, problems };
}
