// Offline support: cache the whole app on install and serve it from the cache.
// Change VERSION whenever a file changes, so installed copies pick up the update.
const VERSION = 'cardinal-08eedf5e';
const PREFIX = 'cardinal-';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest',
  'css/app.css',
  'fonts/instrument-sans-latin-wght-normal.woff2',
  'fonts/rokkitt-latin-wght-normal.woff2',
  'icons/apple-touch-icon.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/icon.svg',
  'js/anki.js',
  'js/app.js',
  'js/cards.js',
  'js/charts.js',
  'js/dates.js',
  'js/fsrs.js',
  'js/icons.js',
  'js/idb.js',
  'js/samples.js',
  'js/steps.js',
  'js/store.js',
  'js/tour.js',
  'js/ui.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

// Other apps can share this origin, so only clear this app's own old caches.
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const hit = request.mode === 'navigate' ? await cache.match('index.html') : await cache.match(request, { ignoreSearch: true });
    return hit || fetch(request);
  })());
});
