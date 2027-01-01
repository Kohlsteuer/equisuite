const CACHE_NAME = 'stallmanagement-v1';
const OFFLINE_URL = '/offline.html';

// Files to cache
const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/offline.html',
  '/icon-96.svg',
  '/icon-192.svg',
  '/icon-512.svg',
  '/badge.svg'
];

// Install event
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting())
  );
});

// Activate event
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keyList) => {
      return Promise.all(keyList.map((key) => {
        if (key !== CACHE_NAME) {
          return caches.delete(key);
        }
      }));
    })
    .then(() => self.clients.claim())
  );
});

// Fetch event
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET' || !event.request.url.startsWith(self.location.origin)) return;

  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .catch(() => {
          return caches.match(OFFLINE_URL);
        })
    );
    return;
  }

  event.respondWith(
    caches.match(event.request)
      .then((response) => {
        if (response) {
          return response;
        }

        return fetch(event.request).then((response) => {
          if (!response || response.status !== 200 || response.type !== 'basic') {
            return response;
          }

          const responseToCache = response.clone();

          caches.open(CACHE_NAME)
            .then((cache) => {
              if (event.request.url.startsWith('http')) {
                cache.put(event.request, responseToCache);
              }
            });

          return response;
        });
      })
  );
});

// Push-Nachricht anzeigen (auch wenn die App geschlossen ist)
self.addEventListener('push', (event) => {
  let data = {};
  try {
    const payload = event.data ? event.data.json() : {};
    data = { ...payload.notification, ...payload.data };
  } catch (error) {
    // Unlesbarer Inhalt: trotzdem etwas anzeigen, sonst entzieht iOS die Push-Erlaubnis
  }

  event.waitUntil(
    self.registration.showNotification(data.title || 'Neue Benachrichtigung', {
      body: data.body || 'Sie haben eine neue Benachrichtigung erhalten.',
      icon: '/icon-192x192.png',
      badge: '/badge-96x96.png',
      tag: data.tag || 'equisuite',
      renotify: true,
      data: { url: data.url || '/dashboard/notifications' }
    })
  );
});

// Tipp auf die Nachricht öffnet die App an der passenden Stelle
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/dashboard/notifications', self.location.origin);
  if (target.origin !== self.location.origin) return;

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (windows.length > 0) {
      const client = await windows[0].focus();
      try {
        await client.navigate(target.href);
        return;
      } catch (error) {
        // Fenster wird nicht von diesem Service Worker gesteuert: neu öffnen
      }
    }
    await self.clients.openWindow(target.href);
  })());
});
