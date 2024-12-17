// src/utils/pushNotifications.ts
import { getMessaging, getToken, onMessage } from 'firebase/messaging';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';

// VAPID key from Firebase Console (Cloud Messaging > Web Push certificates)
const VAPID_KEY = 'BAdjapIYdcIaRRMxzyCmBTMNT3wZaccKLYjjJ6d54QsjnsQmDjkwyuxC4LUBgwVH7j2c2lJRflbrrJeJvS3__7k';

export const initializePushNotifications = async (userId: string): Promise<boolean> => {
  try {
    console.log('Initializing push notifications for user:', userId);

    // 1. Check if push notifications are supported
    if (!('Notification' in window)) {
      console.log('Push notifications are not supported');
      return false;
    }

    // 2. Check service worker registration
    if (!('serviceWorker' in navigator)) {
      console.log('Service workers are not supported');
      return false;
    }

    // 3. Request permission
    const permission = await Notification.requestPermission();
    console.log('Notification permission status:', permission);
    
    if (permission !== 'granted') {
      console.log('Notification permission denied');
      return false;
    }

    // 4. Get messaging instance
    const messaging = getMessaging();
    console.log('Firebase Messaging initialized');

    // 5. Get FCM token
    try {
      const currentToken = await getToken(messaging, {
        vapidKey: VAPID_KEY,
        serviceWorkerRegistration: await navigator.serviceWorker.getRegistration()
      });

      if (!currentToken) {
        console.log('No FCM token available');
        return false;
      }

      console.log('FCM Token obtained:', currentToken);

      // 6. Store token in Firestore
      const userDeviceRef = doc(db, 'users', userId, 'devices', currentToken);
      await setDoc(userDeviceRef, {
        token: currentToken,
        type: detectDeviceType(),
        platform: detectPlatform(),
        lastActive: new Date(),
        createdAt: new Date(),
        userAgent: navigator.userAgent
      });

      // 7. Update user preferences
      const userRef = doc(db, 'users', userId);
      await updateDoc(userRef, {
        fcmToken: currentToken,
        notificationPreferences: {
          enabled: true,
          lastUpdated: new Date()
        }
      });

      console.log('Token stored in Firestore');

      // 8. Handle foreground messages
      onMessage(messaging, (payload) => {
        console.log('Received foreground message:', payload);
        
        if (!payload.notification) return;

        const notificationOptions = {
          body: payload.notification.body,
          icon: payload.notification.icon || '/icon-192x192.png',
          badge: '/badge-96x96.png',
          tag: payload.data?.notificationId || 'notification',
          data: payload.data,
          renotify: true,
          requireInteraction: true
        };

        // Show notification even when app is in foreground
        navigator.serviceWorker.ready.then(registration => {
          registration.showNotification(
            payload.notification.title || 'Neue Benachrichtigung',
            notificationOptions
          );
        });
      });

      return true;

    } catch (tokenError) {
      console.error('Error getting FCM token:', tokenError);
      return false;
    }

  } catch (error) {
    console.error('Error initializing push notifications:', error);
    return false;
  }
};

// Helper functions
const detectDeviceType = () => {
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua)) return 'ios';
  if (/android/i.test(ua)) return 'android';
  return 'web';
};

const detectPlatform = () => {
  if (navigator.userAgent.includes('iPhone')) return 'iPhone';
  if (navigator.userAgent.includes('iPad')) return 'iPad';
  if (navigator.userAgent.includes('Android')) return 'Android';
  if (navigator.userAgent.includes('Windows')) return 'Windows';
  if (navigator.userAgent.includes('Macintosh')) return 'MacOS';
  if (navigator.userAgent.includes('Linux')) return 'Linux';
  return 'unknown';
};

// Add this to your app initialization code (e.g., _app.tsx or similar)
export const setupPushNotifications = async (user: any) => {
  if (!user) return;
  
  try {
    const success = await initializePushNotifications(user.uid);
    if (success) {
      console.log('Push notifications successfully initialized');
    } else {
      console.log('Failed to initialize push notifications');
    }
  } catch (error) {
    console.error('Error setting up push notifications:', error);
  }
};
