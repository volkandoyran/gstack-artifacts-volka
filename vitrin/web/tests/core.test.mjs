// Web sürümünün çekirdek testleri:  node --test tests/*.test.mjs
// Gerçek site yanıtlarıyla denemek için: VITRIN_SAMPLES=/klasör node --test tests/*.test.mjs*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';

import { asciiFold, htmlDecode, secondsFromLoose, secondsFromClock, countFromCompact, stripTags, wordTokens } from '../site/core/text.js';
import { isBlocked, isAllowed, isAnimated, sanitize } from '../site/core/safety.js';
import { DuplicateFilter, signature } from '../site/core/dedupe.js';
import { bilingual, CATEGORIES } from '../site/core/catalog.js';
import { planJobs, interleave, sortVideos } from '../site/core/planner.js';
import { eporner, pornhub, redtube, xvideos, xnxx, parseXSearch, parseXStreams, parseJetSources, parseJetConfig, parseQualityList, parseWordPress, findPlayer, wordpress, customSite, DOEDA, DOEDA_ONE, builtInProviders } from '../site/core/providers.js';
import { createNet, RelayNeededError, describeError } from '../site/core/net.js';
import { createStore } from '../site/core/store.js';
import { createBrowser } from '../site/core/browse.js';

const v = (providerID, remoteID, title, durationSec = 0, extra = {}) =>
  ({ id: `${providerID}:${remoteID}`, providerID, remoteID, title, durationSec, views: 0, rating: 0, tags: [], ...extra });

function memoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, val) => m.set(k, String(val)), removeItem: (k) => m.delete(k) };
}

test('metin yardımcıları', () => {
  assert.equal(asciiFold('Sarışın ÇİFT Öğle'), 'sarisin cift ogle');
  assert.equal(htmlDecode('Tom &amp; Jerry&#8217;s &#x41;'), 'Tom & Jerry’s A');
  assert.deepEqual(wordTokens(stripTags('<b>a</b>&nbsp;b')), ['a', 'b']);
  assert.equal(secondsFromLoose('1 h 5 min'), 3900);
  assert.equal(secondsFromLoose('6min'), 360);
  assert.equal(secondsFromClock('1:02:03'), 3723);
  assert.equal(countFromCompact('876.1k'), 876100);
  assert.equal(countFromCompact('18,093'), 18093);
  assert.equal(countFromCompact('7M'), 7000000);
});

test('güvenlik filtresi iki dilde reşit olmayanları eler', () => {
  for (const bad of ['cute loli', 'Shota adventure', 'she is 16 years old', '17yo girl', 'Liseli kız', 'çocuk', '16 yaşında', 'Reşit olmayan', 'ergen']) {
    assert.ok(isBlocked(bad), bad);
  }
  for (const ok of ['18 yaşındaki genç kadın', '18 years old', 'childhood friend', 'Üniversiteli', '19yo', 'liselotte', 'kidnapped']) {
    assert.ok(!isBlocked(ok), ok);
  }
  assert.ok(!isAllowed(v('x', '1', 'Fine title', 0, { tags: ['blonde', 'liseli'] })));
  assert.deepEqual(sanitize(['blonde', 'loli', 'masaj']), ['blonde', 'masaj']);
});

test('yinelenen filtresi: siteler arası aynı video tek kart olur', () => {
  const f = new DuplicateFilter(1);
  const out = f.admit([
    v('eporner', '1', 'Relaxing Massage Turns Into Something More', 725),
    v('pornhub', '2', 'Relaxing massage turns into something more - HD', 726),
    v('redtube', '3', 'RELAXING MASSAGE TURNS INTO SOMETHING MORE (Full Video)', 724),
    v('xvideos', '4', 'Completely different title here', 725),
  ]);
  assert.deepEqual(out.map((x) => x.id), ['eporner:1', 'xvideos:4']);
  assert.equal(f.hiddenCount, 2);
  assert.deepEqual(f.alternates.get('eporner:1').map((x) => x.id), ['pornhub:2', 'redtube:3']);
});

test('yinelenen filtresi: farklı süre / bölüm / genel başlık ayrı kalır; sıkı mod daha fazlasını yakalar', () => {
  const f = new DuplicateFilter(1);
  assert.equal(f.admit([
    v('a', '1', 'Hot blonde massage', 600), v('b', '2', 'Hot blonde massage', 1900),
    v('c', '3', 'Office story part 1', 900), v('c', '4', 'Office story part 2', 900),
    v('wp', '5', 'Masaj'), v('wp2', '6', 'Masaj'),
    v('wp', '7', 'Masaj Salonunda Tanıştığı Kadınla Eve Gitti'), v('wp2', '8', 'Masaj salonunda tanistigi kadinla eve gitti!'),
  ]).length, 7);
  const a = v('eporner', '1', 'Blonde neighbor gets a deep massage on the couch', 1291);
  const b = v('xnxx', '2', 'Neighbor massage on couch - blonde amateur', 1290);
  assert.equal(new DuplicateFilter(1).admit([a, b]).length, 2);
  assert.equal(new DuplicateFilter(2).admit([a, b]).length, 1);
  assert.equal(new DuplicateFilter(0).admit([a, a]).length, 2);
  assert.equal(signature('Sarışın & Esmer — FULL HD 1080p Video', 61).historyKey, 'esmer sarisin|12');
});

test('yinelenen filtresi: aynı grupta daha iyi kopya tutulur, ekrandaki kart değişmez', () => {
  const f = new DuplicateFilter(1);
  const prefer = (x, y) => (x.maxHeight || 0) > (y.maxHeight || 0);
  const first = f.admit([v('pornhub', '1', 'Sunny afternoon by the pool', 800), v('xvideos', '2', 'Sunny afternoon by the pool', 800, { maxHeight: 1080 })], prefer);
  assert.deepEqual(first.map((x) => x.id), ['xvideos:2']);
  assert.equal(f.admit([v('xnxx', '3', 'Sunny afternoon by the pool', 801, { maxHeight: 2160 })], prefer).length, 0);
  assert.deepEqual(f.alternates.get('xvideos:2').map((x) => x.id), ['pornhub:1', 'xnxx:3']);
});

test('çeviri sözlüğü her siteye kendi dilinde terim verir', () => {
  assert.deepEqual(bilingual('Sarışın olgun masaj'), { en: ['blonde', 'milf', 'massage'], tr: ['sarışın', 'olgun', 'masaj'] });
  assert.deepEqual(bilingual('big tits blonde'), { en: ['big tits', 'blonde'], tr: ['büyük göğüs', 'sarışın'] });
  assert.deepEqual(bilingual('ev yapımı brazzers'), { en: ['homemade', 'brazzers'], tr: ['ev yapımı', 'brazzers'] });
});

test('arama planı: VE/VEYA ve dil', () => {
  const cat = (id) => CATEGORIES.find((c) => c.id === id);
  const providers = [eporner, wordpress(DOEDA)];
  const and = planJobs({ providers, selected: [cat('r-blonde'), cat('r-massage')], free: bilingual('ofis'), combine: 'all', sort: 'newest', page: 1 });
  assert.deepEqual(and.map((j) => j.query.terms), [['blonde', 'massage', 'office'], ['sarışın', 'masaj', 'ofis']]);
  const or = planJobs({ providers: [eporner], selected: [cat('r-blonde'), cat('r-massage')], free: { en: [], tr: [] }, combine: 'any', sort: 'relevance', page: 2 });
  assert.deepEqual(or.map((j) => j.query.terms), [['blonde'], ['massage']]);
  assert.ok(CATEGORIES.every((c) => c.id.startsWith('r-') && !isAnimated(c.title) && !isAnimated(c.term)), 'çizim kategorisi kalmamalı');
  assert.deepEqual(interleave([[1, 2], [3], []]), [1, 3, 2]);
  assert.deepEqual(sortVideos([v('a', '1', 'x', 100), v('a', '2', 'y', 0), v('a', '3', 'z', 50)], 'shortest').map((x) => x.remoteID), ['3', '1', '2']);
});

test('çizim (hentai/animasyon) içerik süzülür', () => {
  for (const drawn of ['Uncensored Hentai Ep 2', '3D animated parody', 'Anime girl', 'Çizgi film parodisi']) assert.ok(isAnimated(drawn), drawn);
  for (const real of ['Animal print bikini', 'Amateur couple', 'Japanese massage', 'Manager in the office']) assert.ok(!isAnimated(real), real);
  assert.ok(isAnimated(v('x', '1', 'Fine', 0, { tags: ['hentai'] })));
  assert.deepEqual(sanitize(['blonde', 'hentai', 'masaj']), ['blonde', 'masaj']);
});

test('doğrudan oynatma: XVideos/XNXX akışları ve Doeda oynatıcı kaynakları', () => {
  const html = "<script>html5player.setVideoUrlLow('https://mp4.x/240.mp4?s=1');html5player.setVideoUrlHigh('https://mp4.x/360.mp4?s=1');html5player.setVideoHLS('https://hls.x/t==,1/hls.m3u8');</script>";
  assert.deepEqual(parseXStreams(html).map((x) => [x.label, x.hls]), [['Otomatik (HD)', true], ['360p', false], ['240p', false]]);
  assert.deepEqual(parseXStreams('<html></html>'), []);
  const ok = parseJetSources('{"status":"true","source":[{"file":"https://c/480.mp4","label":"480p"},{"file":"//c/720.mp4","label":"720p HD"}]}');
  assert.deepEqual(ok.videos.map((x) => [x.label, x.url]), [['720p', 'https://c/720.mp4'], ['480p', 'https://c/480.mp4']]);
  assert.equal(parseJetSources('{"source":"x","iframe":"//host.example/e/1"}').iframe, 'https://host.example/e/1');
  const fail = parseJetSources('{"status":"false","alternative":"fembed"}');
  assert.ok(fail.failed && fail.alternative === 'fembed' && !fail.videos.length);
  assert.ok(parseJetSources('<html>').failed);
});

test('doğrudan oynatma: video sayfası aracıdan okunur, yoksa gömülüye düşülür', async () => {
  const page = "<script>html5player.setVideoHLS('https://hls.x/a/hls.m3u8');</script>";
  const calls = [];
  const relayed = createNet({ relayBase: 'https://app.example/r', fetchImpl: async (url) => { calls.push(url); return new Response(page); } });
  const vid = { pageURL: 'https://www.xvideos.com/video.abc/x', embedURL: 'https://www.xvideos.com/embedframe/abc' };
  const src = await xvideos.playback(vid, relayed);
  assert.equal(src.videos[0].url, 'https://hls.x/a/hls.m3u8');
  assert.equal(src.fallback, vid.embedURL);
  assert.ok(calls[0].startsWith('https://app.example/r?u=https%3A%2F%2Fwww.xvideos.com%2Fvideo.abc'));
  // aracı yoksa gömülü oynatıcı
  assert.deepEqual(await xvideos.playback(vid, createNet({ fetchImpl: async () => new Response(page) })), { embed: vid.embedURL });
});

test('kaynak ayrıştırıcıları (gerçek yanıt biçimlerinden örnekler)', () => {
  const ep = eporner.parse({ videos: [{ id: '27zf', title: 'Sample Clip', keywords: 'blonde, massage', views: 285, rate: '4.50',
    url: 'https://www.eporner.com/video-27zf/x/', added: '2026-11-13 22:22:15', length_sec: 1291,
    embed: 'https://www.eporner.com/embed/27zf/', default_thumb: { src: 'https://cdn/7_360.jpg' } }] })[0];
  assert.equal(ep.id, 'eporner:27zf');
  assert.equal(ep.rating, 90);
  assert.deepEqual(ep.tags, ['blonde', 'massage']);
  assert.ok(ep.addedAt > 0);

  const ph = pornhub.parse({ videos: [{ duration: '3:01', views: 40, video_id: '6aef', rating: 100, title: 'Sample', url: 'https://www.pornhub.com/view_video.php?viewkey=6aef',
    default_thumb: 'https://pix/x.jpg', publish_date: '2026-11-15 14:00:05', tags: [{ tag_name: 'pov' }] }] })[0];
  assert.equal(ph.durationSec, 181);
  assert.equal(ph.embedURL, 'https://www.pornhub.com/embed/6aef');

  const rt = redtube.parse({ videos: [{ video: { duration: '0:21', views: 7, video_id: '309', rating: 0, title: 'Sample', url: 'https://www.redtube.com/309',
    embed_url: 'https://embed.redtube.com/?id=309', default_thumb: 'https://ei/(m=e)(mh=1)9.jpg', tags: [] } }] })[0];
  assert.equal(rt.id, 'redtube:309');
  assert.equal(rt.embedURL, 'https://embed.redtube.com/?id=309');

  const xhtml = `<div id="video_ufim" data-id="83000781" data-eid="ufimdcde2e5" class="thumb-block"><div class="thumb"><a href="/video.ufimdcde2e5/sample"><img src="https://x/lightbox-blank.gif" data-src="https://thumb/xv_29_t.jpg"><span class="video-hd-mark">1080p</span></a></div><p class="title"><a href="/video.ufimdcde2e5/sample" title="Sample &amp; session">Sample <span class="duration">12 min</span></a></p><p class="metadata"><span class="duration">12 min</span><span> - </span> 7M <span class="sprfluous">Views</span></p></div>`;
  const xv = parseXSearch(xhtml, { id: 'xvideos', host: 'www.xvideos.com' })[0];
  assert.equal(xv.title, 'Sample & session');
  assert.equal(xv.durationSec, 720);
  assert.equal(xv.views, 7000000);
  assert.equal(xv.maxHeight, 1080);
  assert.equal(xv.thumbnail, 'https://thumb/xv_29_t.jpg');
  assert.equal(xv.pageURL, 'https://www.xvideos.com/video.ufimdcde2e5/sample');
  assert.equal(xv.embedURL, 'https://www.xvideos.com/embedframe/ufimdcde2e5');

  assert.equal(xvideos.searchURL('blonde massage', 1, 'newest'), 'https://www.xvideos.com/?k=blonde+massage&p=0&sort=uploaddate');
  assert.equal(xnxx.searchURL('blonde massage', 3), 'https://www.xnxx.com/search/blonde+massage/2');
  assert.equal(xnxx.searchURL('', 1), null);

  const wp = parseWordPress([{ id: 65392, date_gmt: '2026-11-14T10:10:22', link: 'http://www.doeda.com/ornek/', title: { rendered: 'Masaj &#8211; Örnek' },
    views: '131', class_list: ['post-1', 'category-18-yas-x', 'category-masaj-1', 'tag-hd'],
    _embedded: { 'wp:featuredmedia': [{ source_url: 'http://www.doeda.com/a.jpeg', media_details: { sizes: { medium: { source_url: 'http://www.doeda.com/a-300.jpeg' } } } }] } },
    { id: 7, link: 'https://x/b/', title: { rendered: 'Görselsiz' }, _embedded: { 'wp:featuredmedia': [{ code: 'rest_post_invalid_id' }] } }], DOEDA);
  assert.equal(wp[0].title, 'Masaj – Örnek');
  assert.equal(wp[0].views, 131);
  assert.equal(wp[0].thumbnail, 'http://www.doeda.com/a.jpeg');
  assert.deepEqual(wp[0].tags, ['18 yas', 'masaj', 'hd']);
  assert.equal(wp[1].thumbnail, null);

  const page = 'http://www.doeda.com/ornek/';
  assert.deepEqual(findPlayer('<iframe src="https://ads.exoclick.com/b.html"></iframe><iframe src="https://www.canlitvnews3.xyz/player/play.php?vid=abc123"></iframe>', page),
    { embed: 'https://www.canlitvnews3.xyz/player/play.php?vid=abc123' });
  assert.deepEqual(findPlayer('<iframe data-src="//player.example.net/e/1"></iframe>', page), { embed: 'https://player.example.net/e/1' });
  assert.deepEqual(findPlayer('<video><source src="https://cdn.example/v.m3u8?a=1&amp;b=2"></video>', page), { video: 'https://cdn.example/v.m3u8?a=1&b=2' });
  assert.equal(findPlayer('<p>yok</p>', page), null);

  assert.equal(customSite('', ' ornek-site.com/ ').baseURL, 'https://ornek-site.com');
  assert.equal(customSite('x', 'bozuk'), null);
  assert.equal(new Set(builtInProviders().map((p) => p.id)).size, 7);
});

test('ağ katmanı: aracı gereken istekler aracıdan geçer, yoksa anlaşılır hata verir', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push([url, init.method]); return new Response('{"videos":[]}', { status: 200 }); };
  const direct = createNet({ fetchImpl });
  await assert.rejects(() => pornhub.search({ terms: ['x'], sort: 'relevance', page: 1 }, direct), RelayNeededError);
  assert.match(describeError(new RelayNeededError()), /aracı/);
  await eporner.search({ terms: ['x'], sort: 'relevance', page: 1 }, direct);
  assert.ok(calls[0][0].startsWith('https://www.eporner.com/api/v2/video/search/?query=x'));

  const relayed = createNet({ relayBase: 'https://app.example/r', fetchImpl });
  await pornhub.search({ terms: ['hentai', 'x'], sort: 'newest', page: 2 }, relayed);
  const last = calls.at(-1)[0];
  assert.ok(last.startsWith('https://app.example/r?u=https%3A%2F%2Fwww.pornhub.com%2Fwebmasters%2Fsearch%3Fsearch%3Dhentai%2Bx'), last);
  assert.equal(relayed.asset('http://www.doeda.com/a.jpg'), 'https://app.example/img?u=http%3A%2F%2Fwww.doeda.com%2Fa.jpg');
  assert.equal(relayed.imageProxyURL('https://x.phncdn.com/a.jpg'), 'https://app.example/img?u=https%3A%2F%2Fx.phncdn.com%2Fa.jpg');
  assert.equal(direct.imageProxyURL('https://x.phncdn.com/a.jpg'), null);
  assert.equal(relayed.asset('https://cdn/a.jpg'), 'https://cdn/a.jpg');
  assert.equal(wordpress(DOEDA).relayForSearch, true);       // http site
  assert.equal(wordpress(DOEDA_ONE).relayForSearch, false);  // https + CORS
});

test('geçmiş ve favoriler cihazda saklanır; aynı video başka sitede de tanınır', () => {
  const storage = memoryStorage();
  const store = createStore(storage);
  const seen = v('eporner', '1', 'Evening walk on the beach', 600);
  assert.equal(store.isWatched(seen), false);
  store.markWatched(seen);
  assert.ok(store.isWatched(v('pornhub', '9', 'Evening Walk On The Beach HD', 601)));
  assert.ok(!store.isWatched(v('pornhub', '8', 'Evening walk on the beach', 1500)));
  assert.equal(createStore(storage).watchedCount, 1);
  assert.equal(store.toggleFavorite(seen), true);
  assert.ok(createStore(storage).isFavorite(seen));
  assert.equal(store.toggleFavorite(seen), false);
  store.update({ dedupeLevel: 2 });
  assert.equal(createStore(storage).settings.dedupeLevel, 2);
  store.clearHistory();
  assert.equal(createStore(storage).isWatched(seen), false);
});

test('arama denetleyicisi: birleştirir, süzer, aracı gerektirenleri atlar', async () => {
  const store = createStore(memoryStorage());
  const fake = (id, relayForSearch, list, lang = 'en') => ({ id, name: id.toUpperCase(), lang, relayForSearch,
    search: async (q) => (q.page === 1 ? list : []) });
  const a = fake('a', false, [v('a', '1', 'Morning yoga session outdoors', 900), v('a', '2', 'Blocked loli title', 100), v('a', '3', 'Unique clip from a', 300), v('a', '4', 'Hentai episode', 400)]);
  const b = fake('b', false, [v('b', '1', 'Morning Yoga Session Outdoors HD', 901), v('b', '2', 'Unique clip from b', 400)]);
  const c = fake('c', true, [v('c', '1', 'Needs relay', 500)]);
  const failing = { ...fake('d', false, []), name: 'D', search: async () => { throw new TypeError('ağ'); } };

  const net = createNet({ fetchImpl: async () => new Response('{}') });
  let changes = 0;
  const browser = createBrowser({ random: () => 0, net, store, getProviders: () => [a, b, c, failing], onChange: () => changes++ });
  await browser.refresh();
  assert.deepEqual(browser.state.videos.map((x) => x.id), ['a:1', 'b:2', 'a:3']);
  assert.equal(browser.state.hiddenDuplicates, 1);
  assert.deepEqual(browser.state.alternates.get('a:1').map((x) => x.id), ['b:1']);
  assert.deepEqual(browser.state.skippedForRelay, ['C']);
  assert.match(browser.state.failures.D, /Bağlantı kurulamadı/);
  assert.equal(browser.state.loading, false);
  assert.ok(changes >= 2);

  // Aracı gelince c de aranır; izlenenler gizlenir.
  net.relayBase = 'https://app.example/r';
  store.update({ hideWatched: true });
  store.markWatched(v('a', '3', 'Unique clip from a', 300));
  await browser.refresh();
  assert.deepEqual(browser.state.videos.map((x) => x.id).sort(), ['a:1', 'b:2', 'c:1']);
  assert.equal(browser.state.hiddenWatched, 1);
  await browser.loadMore();
  assert.equal(browser.canLoadMore, false);
});

// ---------------------------------------------------------------- gerçek örnekler (isteğe bağlı)

const samples = process.env.VITRIN_SAMPLES;
const sample = (name) => (samples && existsSync(path.join(samples, name)) ? readFileSync(path.join(samples, name), 'utf8') : null);

test('gerçek site yanıtları (VITRIN_SAMPLES verilirse)', { skip: !samples }, () => {
  const check = (list, min, needDuration = true) => {
    assert.ok(list.length >= min, `en az ${min} video (${list.length})`);
    assert.equal(new Set(list.map((x) => x.id)).size, list.length);
    for (const x of list) { assert.ok(x.title && !x.title.includes('&amp;')); assert.ok(x.pageURL); }
    if (needDuration) assert.ok(list.filter((x) => x.durationSec > 0).length >= list.length * 0.9);
    assert.ok(list.filter((x) => x.thumbnail).length >= list.length * 0.9);
  };
  const ph = pornhub.parse(JSON.parse(sample('pornhub.json'))); check(ph, 20);
  const rt = redtube.parse(JSON.parse(sample('redtube.json'))); check(rt, 15);
  const xv = parseXSearch(sample('xvideos_search.html'), { id: 'xvideos', host: 'www.xvideos.com' }); check(xv, 20);
  const xn = parseXSearch(sample('xnxx_search.html'), { id: 'xnxx', host: 'www.xnxx.com' }); check(xn, 20);
  check(parseWordPress(JSON.parse(sample('wp_doeda_com.json')), DOEDA), 2, false);
  check(parseWordPress(JSON.parse(sample('wp_doeda_one.json')), DOEDA_ONE), 1, false);
  assert.match(findPlayer(sample('doeda_page.html'), 'http://www.doeda.com/x/').embed, /play\.php\?vid=[0-9a-f]{32}$/);

  const all = [...ph, ...rt, ...xv, ...xn].filter(isAllowed);
  const normal = new DuplicateFilter(1).admit(all), strict = new DuplicateFilter(2).admit(all);
  console.log(`  gerçek karışım: ${all.length} video → normal ${normal.length}, sıkı ${strict.length}`);
  assert.ok(strict.length <= normal.length && normal.length > all.length * 0.75);
});

test('RedTube reklamsız oynatma: kalite listesi aracıdan alınır, yoksa gömülü', async () => {
  const embedHTML = '<script>var f={"mediaDefinitions":[{"format":"hls","videoUrl":"\\/media\\/hls?s=a","remote":true},{"format":"mp4","videoUrl":"\\/media\\/mp4?s=b","remote":true}],"x":"]"};</script>';
  const list = '[{"quality":"240","videoUrl":"https://ev-ph.rdtcdn.com/240.mp4?h=1"},{"quality":"480","videoUrl":"https://ev-ph.rdtcdn.com/480.mp4"}]';
  const calls = [];
  const net = createNet({ relayBase: 'https://app.example/r', fetchImpl: async (url) => {
    calls.push(decodeURIComponent(url));
    return new Response(url.includes('media%2Fmp4') ? list : embedHTML);
  } });
  const v = { embedURL: 'https://embed.redtube.com/?id=309' };
  const src = await redtube.playback(v, net);
  assert.deepEqual(src.videos.map((x) => x.label), ['480p', '240p']);
  assert.equal(src.fallback, v.embedURL);
  assert.ok(calls[1].includes('u=https://embed.redtube.com/media/mp4?s=b'), calls[1]);
  assert.deepEqual(await redtube.playback(v, createNet({ fetchImpl: async () => new Response(embedHTML) })), { embed: v.embedURL }, 'aracı yoksa gömülü');
  assert.deepEqual(parseQualityList('<html>'), []);
});

test('Türk siteleri (Jet Player): ilk kaynak oynatıcı sayfasından okunur, video aracıdan akar', async () => {
  const frame = 'https://jetplayer.net/jet/play.php?vid=8b6c';
  const post = `<div id="video"><iframe src="${frame}"></iframe></div>`;
  const player = "<script>var baseURL = 'https://jetplayer.net/jet/'; function x(){} getPhiPlayer(hash,'mp4',\"0\");</script>";
  const sources = '{"status":"true","source":[{"file":"https://s1.jetplayer.net/2026/a.mp4","label":"HLS"}]}';
  assert.deepEqual(parseJetConfig(player), { base: 'https://jetplayer.net/jet/', alternative: 'mp4' });
  assert.deepEqual(parseJetConfig('<html>'), { base: null, alternative: null });
  const calls = [];
  const net = createNet({ relayBase: 'https://app.example/r', fetchImpl: async (url, init) => {
    const u = decodeURIComponent(url); calls.push([u, init.method, init.body || '']);
    if (u.includes('ajax_sources.php')) return new Response(sources);
    if (u.includes('play.php')) return new Response(player);
    return new Response(post);
  } });
  const src = await wordpress(DOEDA_ONE).playback({ pageURL: 'https://www.doeda.one/yazi/' }, net);
  assert.equal(src.fallback, frame);
  assert.equal(src.videos.length, 1);
  assert.ok(src.videos[0].url.startsWith('https://app.example/v?u=https%3A%2F%2Fs1.jetplayer.net%2F2026%2Fa.mp4&ref='), src.videos[0].url);
  const playerCall = calls.find(([u]) => u.includes('play.php'));
  assert.ok(playerCall[0].includes('&ref=https://www.doeda.one/yazi/'), 'oynatıcı sayfası sitenin sayfası Referer olarak istenmeli');
  const ajax = calls.find(([u]) => u.includes('ajax_sources.php'));
  assert.ok(ajax[0].includes('u=https://jetplayer.net/jet/ajax_sources.php'), ajax[0]);
  assert.match(String(ajax[2]), /alternative=mp4/);
});

// ---------------------------------------------------------------- arama motoru: kuyruk, iptal, ölçüm, önbellek

import { runJobs, SearchCache, cacheKey } from '../site/core/scheduler.js';
import { preferWith } from '../site/core/planner.js';
import { stemIn } from '../site/core/catalog.js';
import { secureURL } from '../site/core/providers.js';

test('kuyruk: kaynak başına en fazla 2 eşzamanlı istek; bir kaynağın hatası diğerlerini durdurmaz', async () => {
  const running = {}, peak = {};
  const provider = (id) => ({ id, name: id });
  const jobs = [];
  for (const id of ['a', 'b']) for (let i = 0; i < 5; i++) jobs.push({ provider: provider(id), query: { terms: [`t${i}`], sort: 'relevance', page: 1 } });
  jobs.push({ provider: provider('bozuk'), query: { terms: ['x'], sort: 'relevance', page: 1 } });
  const run = async (job) => {
    const id = job.provider.id;
    if (id === 'bozuk') throw new Error('çöktü');
    running[id] = (running[id] || 0) + 1;
    peak[id] = Math.max(peak[id] || 0, running[id]);
    await new Promise((ok) => setTimeout(ok, 5));
    running[id]--;
    return [v(id, job.query.terms[0], 'x')];
  };
  const results = await runJobs(jobs, { run });
  assert.deepEqual(peak, { a: 2, b: 2 });
  assert.equal(results.filter((r) => r.videos.length === 1).length, 10);
  assert.equal(results[10].error.message, 'çöktü');
  assert.ok(results.every((r) => typeof r.ms === 'number'));
});

test('önbellek: aynı sorgu süre dolana kadar tekrar sorulmaz; hatalar önbelleğe girmez', async () => {
  let t = 0;
  const cache = new SearchCache({ ttl: 1000, max: 2, now: () => t });
  const job = { provider: { id: 'a' }, query: { terms: ['x'], sort: 'newest', page: 1 } };
  let calls = 0;
  const run = async () => { calls++; return [v('a', '1', 'x')]; };
  await runJobs([job], { run, cache });
  const again = await runJobs([job], { run, cache });
  assert.equal(calls, 1);
  assert.equal(again[0].cached, true);
  t = 1001;
  await runJobs([job], { run, cache });
  assert.equal(calls, 2, 'süre dolunca yeniden sorulur');
  assert.notEqual(cacheKey(job), cacheKey({ ...job, query: { ...job.query, page: 2 } }), 'sayfa anahtarın parçası');
  await runJobs([{ ...job, provider: { id: 'b' } }], { run: async () => { throw new Error('x'); }, cache });
  assert.equal(cache.get(cacheKey({ ...job, provider: { id: 'b' } })), undefined);
  cache.set('1', []); cache.set('2', []); cache.set('3', []);
  assert.equal(cache.map.size, 2, 'boyut sınırı');
});

test('arama denetleyicisi: yeni arama eskisini iptal eder; tükenen kaynak tekrar sorulmaz; kaynak ölçümü', async () => {
  const store = createStore(memoryStorage());
  const signals = [];
  const calls = { slow: 0, short: 0, long: 0 };
  const slow = { id: 'slow', name: 'Slow', lang: 'en', search: (q, net) => new Promise((ok, fail) => {
    calls.slow++;
    // sağlayıcının ağ isteği iptal sinyalini alır
    net.text('https://slow.example/', {}).catch(fail);
    setTimeout(() => ok([v('slow', String(q.page), 'Slow result ' + q.page)]), 30);
  }) };
  const short = { id: 'short', name: 'Short', lang: 'en', search: async (q) => { calls.short++; return q.page === 1 ? [v('short', '1', 'Only one page here')] : []; } };
  const long = { id: 'long', name: 'Long', lang: 'en', search: async (q) => { calls.long++; return [v('long', String(q.page), `Long page number ${q.page} result`)]; } };
  const net = createNet({ fetchImpl: (url, init) => { signals.push(init.signal); return new Promise((_, fail) => init.signal?.addEventListener('abort', () => fail(new DOMException('iptal', 'AbortError')))); } });

  const browser = createBrowser({ random: () => 0, net, store, getProviders: () => [slow] });
  const first = browser.refresh();
  browser.state.freeText = 'yeni';
  const second = browser.refresh();
  await Promise.all([first, second]);
  assert.equal(signals[0].aborted, true, 'eski aramanın isteği iptal edilmeli');
  assert.deepEqual(browser.state.videos.map((x) => x.id), ['slow:1'], 'eski aramanın sonucu listeye girmemeli');

  const b2 = createBrowser({ random: () => 0, net, store, getProviders: () => [short, long] });
  await b2.refresh();
  await b2.loadMore();
  await b2.loadMore();
  assert.equal(calls.short, 2, 'yeni sonuç vermeyen kaynak (sayfa 2 boş) sayfa 3\'te sorulmaz');
  assert.equal(calls.long, 3);
  assert.deepEqual(Object.keys(b2.state.sources).sort(), ['Long', 'Short']);
  assert.equal(typeof b2.state.sources.Long.ms, 'number');
  assert.equal(b2.state.sources.Long.count, 3, 'sayılar arama boyunca toplanır');
  assert.equal(b2.state.sources.Short.count, 1);

  // Başka sorgunun zaten getirdiği videoları veren iş hemen değil, 2 sayfa sonra bırakılır
  // (Echo hep Long'un ilk sayfasındaki videoyu verir; Long her sayfada yenisini verir.)
  const echo = { id: 'echo', name: 'Echo', lang: 'en', search: async () => { calls.echo = (calls.echo || 0) + 1; return [v('long', '1', 'Long page number 1 result')]; } };
  const long2 = { ...long, id: 'long2', name: 'Long2', search: async (q) => [v('long2', String(q.page), `Second long page ${q.page} item`), ...(q.page === 1 ? [v('long', '1', 'Long page number 1 result')] : [])] };
  const b3 = createBrowser({ random: () => 0, net, store, getProviders: () => [echo, long2] });
  await b3.refresh(); await b3.loadMore(); await b3.loadMore(); await b3.loadMore();
  assert.equal(calls.echo, 3, 'yalnızca bilinen videoları veren iş 2 sayfa daha denenir, sonra bırakılır');
  assert.equal(b3.canLoadMore, true, 'diğer kaynak devam eder');

  // Yenileme tükenmiş kaynakları yeniden dener; önbellekten gelir
  await b2.refresh();
  assert.equal(calls.short, 2, 'aynı sorgu önbellekten');
  assert.equal(b2.state.sources.Short.cached, true, 'yenilemede önbellekten geldiği görünür');
  assert.equal(b2.state.sources.Short.count, 1, 'yenileme sayıları sıfırlar');
  await b2.reload();
  assert.equal(calls.short, 3, 'reload önbelleği boşaltır');
});

test('yinelenenlerde tercih: doğrudan oynatılabilen kaynak, sonra çözünürlük, sonra izlenme (Swift ile aynı)', () => {
  const prefer = preferWith(builtInProviders());
  const ph = v('pornhub', '1', 'x', 0, { maxHeight: 1080, views: 9 });
  const xv = v('xvideos', '1', 'x', 0, { maxHeight: 720, views: 1 });
  assert.equal(prefer(xv, ph), true, 'web\'de doğrudan oynatılan XVideos tercih edilir');
  assert.equal(prefer(ph, xv), false);
  assert.equal(prefer(v('xnxx', '1', 'x', 0, { maxHeight: 1080 }), xv), true);
  assert.equal(prefer(v('xnxx', '1', 'x', 0, { maxHeight: 720, views: 5 }), xv), true);
  assert.deepEqual(builtInProviders().filter((p) => p.nativeQuality).map((p) => p.id),
    ['xvideos', 'xnxx', 'redtube', 'wp-doeda.com', 'wp-doeda.one']);
});

test('arama kalitesi: Türkçe ekler ve İngilizce çoğullar sözlükte bulunur', () => {
  assert.deepEqual(bilingual('sarışınlar'), { en: ['blonde'], tr: ['sarışın'] });
  assert.deepEqual(bilingual('olgun kadınlar masajda'), { en: ['milf', 'kadınlar', 'massage'], tr: ['olgun', 'kadınlar', 'masaj'] });
  assert.deepEqual(bilingual('Türkler'), { en: ['turkish'], tr: ['türk'] });
  assert.deepEqual(bilingual('blondes beaches'), { en: ['blondes', 'beaches'], tr: ['sarışın', 'plaj'] });
  // Kısa kökler ve ilgisiz kelimeler dokunulmadan kalır
  assert.deepEqual(bilingual('ana dana'), { en: ['ana', 'dana'], tr: ['ana', 'dana'] });
  assert.equal(stemIn('rusa', new Map([['rus', 'russian']]), ['a']), 'rus');
  assert.equal(stemIn('ra', new Map([['r', 'x']]), ['a']), null);
});

test('http oynatıcı/video adresleri https\'e yükseltilir (yalnızca http sunan Doeda hariç)', () => {
  assert.equal(secureURL('http://player.example/embed/1'), 'https://player.example/embed/1');
  assert.equal(secureURL('http://www.doeda.com/x'), 'http://www.doeda.com/x');
  assert.equal(secureURL('https://a.example/'), 'https://a.example/');
  assert.deepEqual(findPlayer('<iframe src="http://cdn.player.example/e/9"></iframe>', 'https://site.example/p'), { embed: 'https://cdn.player.example/e/9' });
  assert.deepEqual(findPlayer('<video src="http://files.example/a.mp4"></video>', 'https://site.example/p'), { video: 'https://files.example/a.mp4' });
});

test('Türkçe kısa sayılar (Swift Fmt.compact ile aynı)', async () => {
  const { compact } = await import('../site/core/text.js');
  assert.deepEqual([800, 1500, 90000, 123456, 1200000, 3e9].map(compact), ['800', '1,5 B', '90 B', '123 B', '1,2 Mn', '3 Mr']);
});

test('kaldığı yer, son izlenenler ve son aramalar (Swift RecentStore/SearchHistory ile aynı)', () => {
  const store = createStore(memoryStorage());
  const a = v('xvideos', '1', 'A', 600), b = v('xnxx', '2', 'B', 0);
  store.saveProgress(a, 5, 600);
  assert.equal(store.resumePosition(a), 0, 'ilk 10 sn kaldığı yer sayılmaz');
  store.saveProgress(a, 125.7, 600);
  assert.equal(store.resumePosition(a), 125);
  assert.ok(Math.abs(store.progress(a) - 125 / 600) < 0.001);
  store.saveProgress(b, 40, NaN);
  assert.deepEqual(store.recent.map((e) => e.video.id), ['xnxx:2', 'xvideos:1']);
  assert.equal(store.resumePosition(b), 40);
  store.saveProgress(a, 590, 600);
  assert.equal(store.resumePosition(a), 0, 'bitmek üzereyse baştan');
  for (let i = 0; i < 70; i++) store.saveProgress(v('x', String(i), 't'), 0, 0);
  assert.equal(store.recent.length, 60);
  store.clearHistory();
  assert.equal(store.recent.length, 0, 'geçmişi temizlemek son izlenenleri de siler');

  for (const t of ['ofis', '  ', 'Masaj', 'OFİS', 'a', 'b', 'c', 'd', 'e', 'f', 'g']) store.addSearch(t);
  assert.equal(store.searches.length, 8);
  assert.equal(store.searches[0], 'g');
  assert.equal(store.searches.filter((x) => x.toLocaleLowerCase('tr') === 'ofis').length, 1);
  store.clearSearches();
  assert.deepEqual(store.searches, []);
});

test('site aracıyı engellerse anlaşılır hata (sessiz "0 sonuç" ya da "biçim değişmiş" değil)', async () => {
  const { BlockedError, looksBlocked } = await import('../site/core/net.js');
  const block = "<h1>Please visit <a href='https://www.xvideos.com'>https://www.xvideos.com</a></h1>";
  const jsHop = '<!doctype html><html><head><meta charset="utf-8"><title>.</title><script>(function(){top["loc"+"ation"]["rep"+"lace"](u);})()</script>';
  assert.ok(looksBlocked(block) && looksBlocked(jsHop));
  assert.ok(!looksBlocked('<html>' + '<div id="video_1"></div>'.repeat(300) + '</html>'), 'gerçek sonuç sayfası engel sayılmaz');
  const net = createNet({ relayBase: 'https://app.example/r', fetchImpl: async () => new Response(block, { headers: { 'Content-Type': 'text/html' } }) });
  await assert.rejects(xvideos.search({ terms: ['a'], sort: 'relevance', page: 1 }, net), BlockedError);
  await assert.rejects(pornhub.search({ terms: ['a'], sort: 'relevance', page: 1 }, net), BlockedError);
  assert.match(describeError(new BlockedError('www.xvideos.com')), /engelliyor.*iOS uygulamasında/);
  // Boş ama gerçek sonuç sayfası hata değildir
  const emptyNet = createNet({ relayBase: 'https://app.example/r', fetchImpl: async () => new Response('<html>' + 'x'.repeat(5000) + '</html>') });
  assert.deepEqual(await xvideos.search({ terms: ['a'], sort: 'relevance', page: 1 }, emptyNet), []);
});

test('asılı kalan (engelli) bir kaynak aramayı kilitlemez: süre aşımı, diğerleri gösterilir, canlı durum', async () => {
  const store = createStore(memoryStorage());
  const hanging = { id: 'hang', name: 'Hang', lang: 'en', search: (q, net) => net.json('https://blocked.example/api') };
  const fine = { id: 'fine', name: 'Fine', lang: 'en', search: async () => [v('fine', '1', 'A working result title')] };
  const net = createNet({ fetchImpl: (url, init) => new Promise((_, fail) => init.signal.addEventListener('abort', () => fail(new DOMException('x', 'AbortError')))) });
  const seenPending = [];
  const browser = createBrowser({ random: () => 0, net, store, getProviders: () => [hanging, fine], requestTimeoutMs: 30,
    onChange: () => seenPending.push([...browser.state.pending]) });
  const started = Date.now();
  await browser.refresh();
  assert.ok(Date.now() - started < 1000, 'arama süre sınırında biter');
  assert.deepEqual(browser.state.videos.map((x) => x.id), ['fine:1'], 'çalışan kaynağın sonuçları görünür');
  assert.match(browser.state.failures.Hang, /zamanında yanıt vermedi/);
  assert.equal(browser.state.loading, false);
  assert.ok(seenPending.some((p) => p.includes('Hang') && !p.includes('Fine')), 'biten kaynak listeden çıkar, bekleyen görünür');
  assert.deepEqual(browser.state.pending, []);
});

test('yedekleme: dışa aktar / geri yükle; zararlı ya da bozuk alanlar ayıklanır', async () => {
  const { cleanVideo } = await import('../site/core/store.js');
  const a = createStore(memoryStorage());
  const fav = v('xvideos', '1', 'Bir video', 600, { embedURL: 'https://www.xvideos.com/embedframe/1', thumbnail: 'https://img.example/1.jpg' });
  a.toggleFavorite(fav);
  a.saveProgress(fav, 120, 600);
  a.markWatched(fav);
  a.addSearch('ofis');
  a.update({ dedupeLevel: 2, hideWatched: true, ageConfirmed: true });
  const backup = JSON.parse(JSON.stringify(a.exportData()));
  assert.equal(backup.app, 'vitrin');
  assert.equal(backup.settings.ageConfirmed, undefined, 'yaş onayı yedeğe girmez');

  const b = createStore(memoryStorage());
  const added = b.importData(backup);
  assert.deepEqual(added, { favorites: 1, collections: 0, recent: 1, history: 1, searches: 1 });
  assert.equal(b.favorites[0].id, 'xvideos:1');
  assert.equal(b.resumePosition(fav), 120);
  assert.ok(b.isWatched(fav));
  assert.equal(b.settings.dedupeLevel, 2);
  assert.equal(b.settings.ageConfirmed, false, 'geri yükleme yaş kapısını atlatmaz');
  assert.deepEqual(b.importData(backup), { favorites: 0, collections: 0, recent: 0, history: 0, searches: 0 }, 'ikinci kez yüklemek kopya oluşturmaz');

  // Zararlı içerik: javascript: adresleri, yanlış türler, bilinmeyen ayarlar, yanlış site kimliği
  const evil = { app: 'vitrin', version: 1,
    favorites: [{ providerID: 'x', remoteID: '2', title: 't', embedURL: 'javascript:alert(1)', thumbnail: 'data:text/html,x', pageURL: 'https://u:p@a.example/' },
      { providerID: '<img>', remoteID: '3', title: 't' }, 'metin', null],
    settings: { dedupeLevel: 9, relayURL: 'http://evil.example/r', ageConfirmed: true, __proto__x: 1,
      customSites: [{ id: 'wp-baska.com', name: 'X', baseURL: 'https://gercek.example/', lang: 'tr' }, { baseURL: 'javascript:1', lang: 'tr' }] },
    history: ['id:x:9', 'kotu', 7] };
  const c = createStore(memoryStorage());
  c.importData(evil);
  assert.equal(c.favorites.length, 1);
  assert.equal(c.favorites[0].embedURL, null);
  assert.equal(c.favorites[0].thumbnail, null);
  assert.equal(c.favorites[0].pageURL, null, 'kimlik bilgili adres alınmaz');
  assert.equal(c.settings.dedupeLevel, 1);
  assert.equal(c.settings.relayURL, '', 'aracı adresi yalnızca https');
  assert.equal(c.settings.ageConfirmed, false);
  assert.deepEqual(c.settings.customSites, [{ id: 'wp-gercek.example', name: 'X', baseURL: 'https://gercek.example', lang: 'tr' }], 'site kimliği adresten yeniden hesaplanır');
  assert.equal(c.watchedCount, 1);
  assert.throws(() => c.importData({ app: 'baska' }), /Vitrin yedeği değil/);
  assert.equal(cleanVideo({ providerID: 'a', remoteID: '', title: 'x' }), null);
});

test('geçmişi temizleme geri alınabilir', () => {
  const store = createStore(memoryStorage());
  const a = v('xvideos', '1', 'Bir video', 600);
  store.markWatched(a); store.saveProgress(a, 100, 600);
  const snap = store.historySnapshot();
  store.clearHistory();
  assert.equal(store.watchedCount, 0);
  store.restoreHistory(snap);
  assert.equal(store.watchedCount, 1);
  assert.equal(store.resumePosition(a), 100);
});

test('özel koleksiyonlar: oluştur, ekle/çıkar, yeniden adlandır, sil + geri al, yedekle', () => {
  const storage = memoryStorage();
  const store = createStore(storage);
  const a = v('xvideos', '1', 'Sahilde yürüyüş', 300), b = v('pornhub', '2', 'Ofiste gün', 600);
  const col = store.createCollection('  Hafta   sonu ');
  assert.equal(col.name, 'Hafta sonu', 'boşluklar sadeleşir');
  assert.throws(() => store.createCollection('hafta SONU'), /zaten var/);
  assert.throws(() => store.createCollection('   '), /boş olamaz/);
  assert.equal(store.toggleInCollection(col.id, a), true);
  assert.equal(store.toggleInCollection(col.id, b), true);
  assert.ok(createStore(storage).inCollection(col.id, a), 'cihazda kalıcı');
  assert.deepEqual(store.collection(col.id).videos.map((x) => x.id), ['pornhub:2', 'xvideos:1'], 'en yeni başta');
  assert.equal(store.toggleInCollection(col.id, a), false);
  assert.ok(!store.inCollection(col.id, a));

  const other = store.createCollection('Diğer');
  assert.throws(() => store.renameCollection(other.id, 'Hafta sonu'), /zaten var/);
  store.renameCollection(other.id, 'Sonra izle');
  assert.equal(store.collection(other.id).name, 'Sonra izle');

  store.toggleFavorite(b);
  store.toggleInCollection(other.id, a);
  assert.deepEqual(store.savedVideos.map((x) => x.id).sort(), ['pornhub:2', 'xvideos:1'], 'favori + koleksiyon, tekil');

  const snap = store.deleteCollection(col.id);
  assert.deepEqual(store.collections.map((c) => c.name), ['Sonra izle']);
  store.restoreCollection(snap);
  assert.deepEqual(store.collections.map((c) => c.name), ['Hafta sonu', 'Sonra izle'], 'geri alınca aynı yerine döner');

  // Yedek: ada göre birleşir, zararlı adresler ayıklanır
  const backup = JSON.parse(JSON.stringify(store.exportData()));
  backup.collections[0].videos.push({ providerID: 'eporner', remoteID: 'e9', title: 'Yedekten', embedURL: 'javascript:alert(1)' });
  backup.collections.push({ name: 'x'.repeat(300), videos: 'bozuk' }, { name: 42 }, null);
  const other2 = createStore(memoryStorage());
  other2.createCollection('HAFTA SONU');
  const added = other2.importData(backup);
  assert.equal(added.collections, 2, 'yalnızca yeni adlar sayılır');
  const ws = other2.collections.find((c) => c.name === 'HAFTA SONU');
  assert.deepEqual(ws.videos.map((x) => x.id), ['pornhub:2', 'eporner:e9']);
  assert.equal(ws.videos[1].embedURL, null);
  assert.equal(other2.collections.find((c) => c.name.startsWith('xxx')).name.length, 40, 'ad kısaltılır');
  assert.equal(other2.importData(backup).collections, 0, 'ikinci kez yüklemek kopya oluşturmaz');
  assert.equal(other2.collections.find((c) => c.name === 'HAFTA SONU').videos.length, 2);
});

test('ana sayfa her açılışta tazelenir: en yeniler, farklı başlangıç kaynağı, görülenler arkada', async () => {
  const storage = memoryStorage();
  const asked = [];
  const make = (id) => ({ id, name: id.toUpperCase(), lang: 'en', search: async (q) => {
    asked.push(`${id}:${q.sort}:${q.terms.join(' ')}`);
    // Her kaynağın başlıkları farklı kelimeler içerir (yinelenen filtresi tek harfleri yok sayar)
    const words = { a: 'sunset harbor', b: 'mountain cabin', c: 'city lights' }[id];
    return q.page === 1 ? [1, 2, 3].map((n) => v(id, `${n}`, `${words} episode ${n}`)) : [];
  } });
  const providers = [make('a'), make('b'), make('c')];
  const net = createNet({ fetchImpl: async () => new Response('{}') });

  // 1. açılış: aramasız ana sayfa kaynaklardan en yenileri ister
  const first = createBrowser({ random: () => 0, net, store: createStore(storage), getProviders: () => providers });
  await first.refresh();
  assert.ok(asked.every((x) => x.includes(':newest:')), asked.join(' | '));
  assert.equal(first.state.videos[0].id, 'a:1');

  // 2. açılış: önceki açılışta üstte gösterilen 12 video (hepsi) arkaya; farklı başlangıç kaynağı
  const second = createBrowser({ random: () => 0.34, net, store: createStore(storage), getProviders: () => providers });
  await second.refresh();
  assert.notEqual(second.state.videos[0].id, 'a:1', 'en baştaki video değişmeli');
  assert.equal(second.state.videos.length, 9, 'hiçbir video silinmez, yalnızca sıra değişir');

  // İzlenen video ana sayfada arkaya alınır
  const store3 = createStore(memoryStorage());
  store3.markWatched(v('a', '1', 'sunset harbor episode 1'));
  const third = createBrowser({ random: () => 0, net, store: store3, getProviders: () => providers });
  await third.refresh();
  assert.equal(third.state.videos.at(-1).id, 'a:1', 'izlenen en sonda');
  assert.notEqual(third.state.videos[0].id, 'a:1');

  // Arama ya da kategori varken sıralama ve kaynak ölçütü değişmez
  asked.length = 0;
  third.state.freeText = 'ofis';
  await third.refresh();
  assert.ok(asked.every((x) => x.includes(':relevance:')), asked.join(' | '));
  assert.equal(third.state.videos[0].id, 'a:1', 'aramada görülenler arkaya atılmaz');
});

test('gay içerik her zaman süzülür (başlık, etiket, arama terimi); benzer kelimeler etkilenmez', async () => {
  const { isGay } = await import('../site/core/safety.js');
  for (const t of ['Gay couple at home', 'hot TWINKS', 'Türk gey', 'Eşcinsel çift', 'male on male massage', 'homosexual'])
    assert.ok(isGay(t), t);
  for (const t of ['Homemade video', 'gayet güzel', 'Lesbian couple', 'Gaye ile tatil', 'massage', 'bear grylls'])
    assert.ok(!isGay(t), t);
  assert.ok(isGay(v('x', '1', 'Normal title', 0, { tags: ['gay'] })), 'etiketten de yakalanır');
  assert.deepEqual(sanitize(['gay', 'massage']), ['massage'], 'arama teriminden çıkarılır');

  const store = createStore(memoryStorage());
  const p = { id: 'p', name: 'P', lang: 'en', search: async () => [v('p', '1', 'Gay couple weekend', 300), v('p', '2', 'Beach sunset couple', 300),
    v('p', '3', 'Normal title here', 300, { tags: ['twink'] })] };
  const browser = createBrowser({ random: () => 0, net: createNet({ fetchImpl: async () => new Response('{}') }), store, getProviders: () => [p] });
  await browser.refresh();
  assert.deepEqual(browser.state.videos.map((x) => x.id), ['p:2']);
});
