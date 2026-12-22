// Rede primeiro, cache como reserva. Respostas da API nunca são guardadas.
const CACHE = 'vaduz-v2';
const ASSETS = ['./', 'index.html', 'manifest.json', 'css/styles.css', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png',
  ...['config', 'api', 'ui', 'auth', 'driver', 'manager', 'app'].map((n) => `js/${n}.js`)];
const URLS = ASSETS.map((a) => new URL(a, self.location).href);

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)));
  self.skipWaiting();
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', (e) => {
  const url = e.request.url.split('#')[0];
  if (e.request.method !== 'GET' || !URLS.includes(url)) return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request)));
});
