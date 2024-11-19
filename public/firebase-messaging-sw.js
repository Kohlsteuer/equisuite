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

  // Always show a simple notification
  const notificationTitle = 'Neue Benachrichtigung';
  const notificationOptions = {
    body: 'Sie haben eine neue Benachrichtigung erhalten',
    icon: '/icon-192x192.png',
    badge: '/badge-96x96.png',
    tag: 'notification',
    renotify: true,
    data: {
      url: '/dashboard/notifications'
    },
    actions: [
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

  // Get the notification data
  const data = event.notification.data;
  const urlToOpen = new URL(data?.url || '/dashboard/notifications', self.location.origin).href + '?mode=pwa';

  // This ensures the app opens in the correct tab/window
  event.waitUntil(
    clients.matchAll({
      type: 'window',
      includeUncontrolled: true
    }).then((windowClients) => {
      // Check if there is already a window/tab open with the target URL
      for (const client of windowClients) {
        if (client.url === urlToOpen) {
          return client.focus();
        }
      }
      // If no window/tab is open, open a new one
      return clients.openWindow(urlToOpen);
    })
  );
});