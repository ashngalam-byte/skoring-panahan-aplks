/* ArrowScore service worker: app shell caching only. API responses are never cached. */
const CACHE_NAME = 'arrowscore-shell-v7';

const APP_SHELL = [
  '/offline.html',
  '/manifest.webmanifest',
  '/assets/css/style.css',
  '/assets/css/print.css',
  '/assets/js/calculator.js',
  '/assets/js/api.js',
  '/assets/js/auth.js',
  '/assets/js/scoring.js',
  '/assets/js/history.js',
  '/assets/js/athletes.js',
  '/assets/js/stats.js',
  '/assets/js/settings.js',
  '/assets/js/backup.js',
  '/assets/js/app.js',
  '/assets/js/live.js',
  '/assets/js/motion.js',
  '/assets/js/pwa.js',
  '/assets/img/target-white.jpg',
  '/assets/img/teak-forest.jpg',
  '/assets/img/icon-192.png',
  '/assets/img/icon-512.png',
  '/assets/img/icon-512-maskable.png',
  '/assets/img/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.endsWith('.php')) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('/offline.html'))
    );
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});
