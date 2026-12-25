const OFFLINE_CACHE = 'fruit-billing-offline-v2';
const BRAND_MARKS = ['navy', 'orange', 'plum', 'berry', 'ocean']
  .flatMap(color => ['/brand/' + color + '/mark.svg', '/brand/' + color + '-dark/mark.svg']);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(OFFLINE_CACHE)
    .then(cache => cache.addAll(['/offline.html', ...BRAND_MARKS]))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys
      .filter(key => key.startsWith('fruit-billing-offline-') && key !== OFFLINE_CACHE)
      .map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method === 'GET' && url.origin === self.location.origin && BRAND_MARKS.includes(url.pathname)) {
    event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request)));
    return;
  }
  if (event.request.mode !== 'navigate' || url.origin !== self.location.origin) return;
  event.respondWith(fetch(event.request).catch(async () => {
    const offline = await caches.match('/offline.html');
    return offline || Response.error();
  }));
});
