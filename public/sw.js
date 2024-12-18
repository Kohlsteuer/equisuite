// Service worker for PWA functionality and Firebase Cloud Messaging
importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-messaging-compat.js');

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

// Initialize Firebase
firebase.initializeApp({
  apiKey: "AIzaSyAWagtsVI0M9foqwFVxt7hpUFkFDW_Tl9k",
  authDomain: "ybis-6cb46.firebaseapp.com",
  projectId: "ybis-6cb46",
  storageBucket: "ybis-6cb46.firebasestorage.app",
  messagingSenderId: "120784602870",
  appId: "1:120784602870:web:a4e1794043c28a4f90ced7"
});

const messaging = firebase.messaging();

// Handle background messages
messaging.onBackgroundMessage((payload) => {
  console.log('[sw.js] Received background message:', payload);

  const notificationTitle = payload.notification?.title || 'Neue Benachrichtigung';
  const notificationOptions = {
    body: payload.notification?.body || 'Sie haben eine neue Benachrichtigung erhalten',
    icon: '/icon-192.svg',
    badge: '/badge.svg',
    tag: payload.data?.notificationId || 'notification',
    renotify: true,
    data: {
      ...payload.data,
      url: payload.data?.url || '/dashboard/notifications'
    },
    requireInteraction: true,
    actions: payload.notification?.actions || [
      {
        action: 'open',
        title: 'Öffnen'
      }
    ]
  };

  self.registration.showNotification(notificationTitle, notificationOptions);
});

// Handle notification click
self.addEventListener('notificationclick', (event) => {
  console.log('[sw.js] Notification clicked:', event);
  
  event.notification.close();

  // Get the notification data
  const notificationData = event.notification.data;
  
  // Determine the URL to open
  let urlToOpen;
  if (event.action === 'confirm' && notificationData?.type === 'BOOKING_PENDING_CONFIRMATION') {
    urlToOpen = `/dashboard/bookings/confirm/${notificationData.bookingId}`;
  } else if (event.action === 'cancel' && notificationData?.type === 'BOOKING_PENDING_CONFIRMATION') {
    urlToOpen = `/dashboard/bookings/cancel/${notificationData.bookingId}`;
  } else {
    urlToOpen = notificationData?.url || '/dashboard/notifications';
  }

  // Add PWA mode parameter
  const fullUrl = new URL(urlToOpen, self.location.origin).href + '?mode=pwa';

  // This ensures the app opens in the correct tab/window
  event.waitUntil(
    clients.matchAll({
      type: 'window',
      includeUncontrolled: true
    }).then((windowClients) => {
      // Check if there is already a window/tab open with the target URL
      for (const client of windowClients) {
        if (client.url === fullUrl) {
          return client.focus();
        }
      }
      // If no window/tab is open, open a new one
      return clients.openWindow(fullUrl);
    })
  );
});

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
  // Skip cross-origin requests
  if (!event.request.url.startsWith(self.location.origin)) return;

  // Handle navigation requests
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .catch(() => {
          return caches.match(OFFLINE_URL);
        })
    );
    return;
  }

  // Handle other requests
  event.respondWith(
    caches.match(event.request)
      .then((response) => {
        if (response) {
          return response;
        }

        return fetch(event.request).then((response) => {
          // Check if we received a valid response
          if (!response || response.status !== 200 || response.type !== 'basic') {
            return response;
          }

          // Clone the response
          const responseToCache = response.clone();

          // Cache the response for future use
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
