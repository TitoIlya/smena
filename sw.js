// Смена — сервис-воркер: офлайн-кэш оболочки (cache-first)

const CACHE = 'smena-v2';

const FONTS = [
  'onest-400-cyrillic.woff2', 'onest-400-latin.woff2',
  'onest-500-cyrillic.woff2', 'onest-500-latin.woff2',
  'onest-600-cyrillic.woff2', 'onest-600-latin.woff2',
  'onest-700-cyrillic.woff2', 'onest-700-latin.woff2',
  'playfair-display-600-italic-cyrillic.woff2', 'playfair-display-600-italic-latin.woff2',
  'playfair-display-700-cyrillic.woff2', 'playfair-display-700-italic-cyrillic.woff2',
  'playfair-display-700-italic-latin.woff2', 'playfair-display-700-latin.woff2',
  'playfair-display-800-cyrillic.woff2', 'playfair-display-800-latin.woff2',
].map((f) => `./fonts/${f}`);

const JS = [
  'app.js', 'ctx.js', 'dialog-appt.js', 'dialog-catalog.js', 'dialog-clients.js',
  'icons.js', 'store.js', 'ui.js', 'views.js',
].map((f) => `./js/${f}`);

const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './favicon.svg',
  './css/fonts.css',
  './css/base.css',
  './css/views.css',
  './css/views-finance.css',
  './css/overlays.css',
  ...JS,
  ...FONTS,
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-256.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html').then((cached) => cached || fetch(req).catch(() => caches.match('./')))
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      });
    })
  );
});

// ---------- уведомления ----------

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const client of list) {
        if ('focus' in client) return client.focus();
      }
      if (self.clients.openWindow) return self.clients.openWindow('./index.html');
      return undefined;
    })
  );
});
