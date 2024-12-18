// Give the service worker access to Firebase Messaging.
importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-messaging-compat.js');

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
  console.log('[firebase-messaging-sw.js] Received background message:', payload);
  
  const notificationTitle = payload.notification?.title || 'Neue Benachrichtigung';
  const notificationOptions = {
    body: payload.notification?.body || 'Sie haben eine neue Benachrichtigung erhalten',
    icon: '/icon-192.svg',
    badge: '/icon-96.svg',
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
  console.log('[firebase-messaging-sw.js] Notification clicked:', event);
  
  event.notification.close();
  const notificationData = event.notification.data;
  
  // Bestimme die zu öffnende URL
  let urlToOpen;
  if (event.action === 'confirm' && notificationData?.type === 'BOOKING_PENDING_CONFIRMATION') {
    urlToOpen = `/dashboard/bookings/confirm/${notificationData.bookingId}`;
  } else if (event.action === 'cancel' && notificationData?.type === 'BOOKING_PENDING_CONFIRMATION') {
    urlToOpen = `/dashboard/bookings/cancel/${notificationData.bookingId}`;
  } else {
    urlToOpen = notificationData?.url || '/dashboard/notifications';
  }

  // Füge Parameter für PWA-Modus hinzu
  const url = new URL(urlToOpen, self.location.origin);
  if (!url.searchParams.has('mode')) {
    url.searchParams.append('mode', 'pwa');
  }
  const fullUrl = url.href;

  // Öffne die URL im richtigen Fenster/Tab
  const promiseChain = clients.matchAll({
    type: 'window',
    includeUncontrolled: true
  }).then((windowClients) => {
    // Suche nach einem bereits geöffneten Fenster/Tab mit der Ziel-URL
    for (const client of windowClients) {
      if (client.url === fullUrl) {
        return client.focus();
      }
    }
    // Wenn kein passendes Fenster gefunden wurde, öffne ein neues
    return clients.openWindow(fullUrl);
  });

  // Stelle sicher, dass der Browser wartet, bis das Fenster geöffnet ist
  event.waitUntil(promiseChain);
});

// Handle push subscription change
self.addEventListener('pushsubscriptionchange', (event) => {
  console.log('[firebase-messaging-sw.js] Push subscription changed:', event);
  // Hier könnte die Logik zum Aktualisieren des Push-Tokens implementiert werden
});
