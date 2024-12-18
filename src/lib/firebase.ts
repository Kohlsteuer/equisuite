import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  setPersistence, 
  browserLocalPersistence,
  applyActionCode,
  verifyPasswordResetCode,
  confirmPasswordReset,
  checkActionCode
} from 'firebase/auth';
import { getFirestore, collection, addDoc, doc, setDoc, getDoc, writeBatch } from 'firebase/firestore';
import { getMessaging, getToken, onMessage, isSupported } from 'firebase/messaging';

const firebaseConfig = {
  apiKey: "AIzaSyAWagtsVI0M9foqwFVxt7hpUFkFDW_Tl9k",
  authDomain: "beckmann.equisuite.de",
  projectId: "ybis-6cb46",
  storageBucket: "ybis-6cb46.firebasestorage.app",
  messagingSenderId: "120784602870",
  appId: "1:120784602870:web:a4e1794043c28a4f90ced7",
  measurementId: "G-0FHVLTGCYM"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Auth with persistence
export const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch(console.error);

// Initialize Firestore
export const db = getFirestore(app);

// Export auth functions
export {
  applyActionCode,
  verifyPasswordResetCode,
  confirmPasswordReset,
  checkActionCode
};

// Initialize Firebase Cloud Messaging
export let messaging: any = null;

// VAPID key for web push notifications
const VAPID_KEY = 'BAdjapIYdcIaRRMxzyCmBTMNT3wZaccKLYjjJ6d54QsjnsQmDjkwyuxC4LUBgwVH7j2c2lJRflbrrJeJvS3__7k';

// Initialize messaging if supported
const initializeMessaging = async () => {
  try {
    const isMessagingSupported = await isSupported();
    if (!isMessagingSupported) {
      console.log('Firebase Cloud Messaging is not supported');
      return false;
    }

    if (!('serviceWorker' in navigator)) {
      console.log('Service Workers are not supported');
      return false;
    }

    // Register service worker - Geändert zu firebase-messaging-sw.js
    const swRegistration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
      scope: '/',
      updateViaCache: 'none'
    });
    console.log('Firebase Messaging Service Worker registered:', swRegistration);

    // Wait for the service worker to be ready
    await navigator.serviceWorker.ready;
    console.log('Firebase Messaging Service Worker is ready');

    // Initialize messaging
    messaging = getMessaging(app);
    
    // Handle foreground messages
    onMessage(messaging, (payload) => {
      console.log('Received foreground message:', payload);
      
      if (Notification.permission === 'granted' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.ready.then(registration => {
          registration.showNotification(
            payload.notification?.title || 'Neue Benachrichtigung',
            {
              body: payload.notification?.body || 'Sie haben eine neue Benachrichtigung erhalten',
              icon: '/icon-192.svg',
              badge: '/icon-96.svg',
              tag: payload.data?.notificationId || 'notification',
              renotify: true,
              requireInteraction: true,
              data: {
                ...payload.data,
                url: payload.data?.url || '/dashboard/notifications?mode=pwa'
              },
              actions: payload.notification?.actions || [{
                action: 'open',
                title: 'Öffnen'
              }]
            }
          );
        });
      }
    });

    return true;
  } catch (error) {
    console.error('Error initializing messaging:', error);
    return false;
  }
};

// Initialize notifications with improved error handling
export const initializeNotifications = async (userId: string) => {
  try {
    // Initialize messaging if not already initialized
    if (!messaging) {
      const initialized = await initializeMessaging();
      if (!initialized) {
        console.log('Failed to initialize messaging');
        return false;
      }
    }

    // Check if notifications are already enabled
    const userDoc = await getDoc(doc(db, 'users', userId));
    const currentToken = userDoc.data()?.fcmToken;

    // Request notification permission
    const permission = await Notification.requestPermission();
    console.log('Notification permission:', permission);
    if (permission !== 'granted') {
      console.log('Notification permission denied');
      return false;
    }

    // Get FCM token with firebase-messaging-sw.js registration
    const swRegistration = await navigator.serviceWorker.getRegistration('/firebase-messaging-sw.js');
    const token = await getToken(messaging, {
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration: swRegistration
    });

    if (!token) {
      console.error('No FCM token received');
      return false;
    }

    // Nur updaten wenn sich der Token geändert hat
    if (token === currentToken) {
      console.log('Token already up to date');
      return true;
    }

    console.log('FCM token received:', token);
    
    // Create batch
    const batch = writeBatch(db);

    // Bestimme Device Typ und PWA Status
    const userAgent = navigator.userAgent;
    const deviceData = {
      token,
      type: /iPad|iPhone|iPod/.test(userAgent) ? 'ios' : 
            /Android/.test(userAgent) ? 'android' : 'web',
      pwa: window.matchMedia('(display-mode: standalone)').matches,
      browser: /Safari/.test(userAgent) ? 'Safari' :
               /Firefox/.test(userAgent) ? 'Firefox' :
               /Chrome/.test(userAgent) ? 'Chrome' : 'unknown',
      lastActive: new Date(),
      lastTokenUpdate: new Date()
    };

    // User Document Update
    const userUpdate = {
      fcmToken: token,
      'notificationPreferences.enabled': true,
      'notificationPreferences.lastUpdated': new Date(),
      'notificationPreferences.permission': permission
    };

    // User Document updaten
    batch.set(doc(db, 'users', userId), userUpdate, { merge: true });
    
    // Device Document updaten
    batch.set(doc(db, `users/${userId}/devices`, token), deviceData, { merge: true });
    
    // Alten Token entfernen falls vorhanden
    if (currentToken && currentToken !== token) {
      batch.delete(doc(db, `users/${userId}/devices`, currentToken));
    }
    
    await batch.commit();
    console.log('FCM token saved successfully');
    return true;

  } catch (error) {
    console.error('Error initializing notifications:', error);
    return false;
  }
};

// Initialize collections and default settings
export const initializeCollections = async () => {
  try {
    const batch = writeBatch(db);

    // Initialize user permissions settings if they don't exist
    const settingsRef = doc(db, 'settings', 'userPermissions');
    const settingsDoc = await getDoc(settingsRef);
    if (!settingsDoc.exists()) {
      batch.set(settingsRef, {
        autoApproveUsers: false,
        excludedRoles: ['manager'],
        updatedAt: new Date()
      });
    }

    // Initialize notifications collection if it doesn't exist
    const notificationsRef = doc(db, 'settings', 'notifications');
    const notificationsDoc = await getDoc(notificationsRef);
    if (!notificationsDoc.exists()) {
      batch.set(notificationsRef, {
        initialized: true,
        updatedAt: new Date()
      });
    }

    await batch.commit();
  } catch (error) {
    console.error('Error initializing collections:', error);
  }
};
