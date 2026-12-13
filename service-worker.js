// The production build supplies a version and an allowlist of public files.
// No API calls, authentication responses or workout data enter Cache Storage.
const cacheName = 'barbell-shell-' + VERSION;
const paths = new Set(ASSETS);
self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(
    ASSETS.map(path => new Request(path, { cache: 'reload' }))
  )));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('barbell-shell-') && k !== cacheName).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const path = request.mode === 'navigate' && ['/', '/history', '/charts', '/settings', '/login'].includes(url.pathname)
    ? '/index.html' : url.pathname;
  if (!paths.has(path)) return;
  event.respondWith(caches.open(cacheName).then(async cache => (await cache.match(path)) || fetch(request)));
});
