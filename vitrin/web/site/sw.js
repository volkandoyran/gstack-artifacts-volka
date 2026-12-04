// Uygulama kabuğunu önbelleğe alır (çevrimdışı açılış ve hızlı başlatma için).
// Yalnızca kendi dosyalarımız önbelleğe girer; sitelere giden istekler ve aracı (r) asla.
// Çevrimdışı mod: favorilerdeki ve koleksiyonlardaki videoların kapakları (/img) uygulamanın
// isteğiyle ayrı bir önbelleğe alınır; başka hiçbir /img yanıtı saklanmaz.
const CACHE = 'vitrin-kabuk-v5';
const COVERS = 'vitrin-kapak-v1';
const COVER_LIMIT = 600;
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'manifest.webmanifest', 'icon.svg', 'apple-touch-icon.png',
  'core/text.js', 'core/safety.js', 'core/dedupe.js', 'core/catalog.js', 'core/net.js', 'core/providers.js',
  'core/planner.js', 'core/scheduler.js', 'core/store.js', 'core/browse.js'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== COVERS).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const scopeURL = () => new URL(self.registration.scope);
const isCover = (url) => { const s = scopeURL(); return url.origin === s.origin && url.pathname === s.pathname + 'img'; };

/** Kayıtlı videoların kapak listesi: listede olmayanlar silinir, eksikler (3'er 3'er) indirilir. */
async function syncCovers(list) {
  const wanted = new Set();
  for (const u of Array.isArray(list) ? list : []) {
    if (typeof u !== 'string' || u.length > 4000 || wanted.size >= COVER_LIMIT) continue;
    try { const url = new URL(u); if (isCover(url)) wanted.add(url.href); } catch { /* geçersiz */ }
  }
  const cache = await caches.open(COVERS);
  const have = new Set((await cache.keys()).map((r) => r.url));
  await Promise.all([...have].filter((u) => !wanted.has(u)).map((u) => cache.delete(u)));
  const missing = [...wanted].filter((u) => !have.has(u));
  let i = 0;
  const worker = async () => {
    while (i < missing.length) {
      const u = missing[i++];
      try {
        const res = await fetch(u, { credentials: 'same-origin' });   // site şifreliyse oturum çerezi gerekir
        if (res.ok && /^image\//.test(res.headers.get('content-type') || '')) await cache.put(u, res);
      } catch { /* bağlantı yok: bir sonraki eşitlemede denenir */ }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}

self.addEventListener('message', (e) => {
  if (e.data?.type === 'kapaklar') e.waitUntil(syncCovers(e.data.urls));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  const scope = scopeURL();
  const own = url.origin === scope.origin && url.pathname.startsWith(scope.pathname);
  if (e.request.method !== 'GET' || !own) return;
  // Kapak: kayıtlı kopya varsa ondan (çevrimdışı da görünür), yoksa ağdan (saklanmadan).
  if (isCover(url)) {
    e.respondWith(caches.open(COVERS).then((c) => c.match(url.href)).then((hit) => hit || fetch(e.request)));
    return;
  }
  if (['r', 'v'].some((x) => url.pathname === scope.pathname + x) || url.pathname.endsWith('.mobileconfig') || url.pathname.startsWith(scope.pathname + 'ipa/')) return;
  // Önce ağ (yeni sürüm hemen gelsin), ağ yoksa önbellek.
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || caches.match('index.html'))));
});
