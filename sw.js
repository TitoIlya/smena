// Смена — сервис-воркер: офлайн-кэш оболочки (cache-first)

const CACHE = 'smena-v7';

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
  'icons.js', 'push-config.js', 'push.js', 'store.js', 'ui.js', 'views.js',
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

// Фоновый Web Push (приходит, даже когда приложение закрыто).
// Payload: { title, body, apptId, kind, tag, requireInteraction }.
self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch (e) {
    try { payload = { body: event.data ? event.data.text() : '' }; } catch (err) { payload = {}; }
  }
  const apptId = payload.apptId || null;
  const opts = {
    body: payload.body || '',
    icon: './icons/icon-192.png',
    badge: './icons/icon-192.png',
    // тот же tag, что у локального уведомления, — повтор не плодит две карточки
    tag: payload.tag || (apptId ? `smena-appt-${apptId}` : 'smena-appt'),
    lang: 'ru',
    requireInteraction: payload.requireInteraction !== false,
    data: {
      apptId,
      kind: payload.kind || 'client-reminder',
      url: `./index.html${apptId ? `#appt=${encodeURIComponent(apptId)}` : ''}`,
    },
  };
  event.waitUntil(
    self.registration.showNotification(payload.title || 'Смена', opts).catch(() => {})
  );
});

// Браузер обновил push-подписку — просим открытое приложение пересинхронизировать её с GitHub.
self.addEventListener('pushsubscriptionchange', (event) => {
  event.waitUntil((async () => {
    try {
      const old = event.oldSubscription;
      if (!old) return;
      const sub = await self.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: old.options && old.options.applicationServerKey,
      });
      const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      list.forEach((c) => c.postMessage({ type: 'smena:push-changed', subscription: sub.toJSON() }));
    } catch (e) { /* приложение пересинхронизирует подписку при следующем открытии */ }
  })());
});

self.addEventListener('notificationclick', (event) => {
  const data = event.notification.data || {};
  const apptId = data.apptId || null;
  event.notification.close();
  event.waitUntil((async () => {
    const scope = self.registration.scope;
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of list) {
      if (!client.url.startsWith(scope)) continue;
      try {
        if ('focus' in client) await client.focus();
        client.postMessage({ type: 'smena:open-appt', apptId });
        return;
      } catch (e) { /* пробуем следующее окно */ }
    }
    const url = new URL('./index.html', scope);
    if (apptId) url.hash = `appt=${encodeURIComponent(apptId)}`;
    if (self.clients.openWindow) return self.clients.openWindow(url.href);
  })());
});
