import { getMessaging, getToken, onMessage } from 'firebase/messaging';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';

// VAPID key aus Firebase Console (Cloud Messaging > Web Push certificates)
const VAPID_KEY = 'BAdjapIYdcIaRRMxzyCmBTMNT3wZaccKLYjjJ6d54QsjnsQmDjkwyuxC4LUBgwVH7j2c2lJRflbrrJeJvS3__7k';

export const initializePushNotifications = async (userId: string): Promise<boolean> => {
  try {
    console.log('Initialisiere Push-Benachrichtigungen für Benutzer:', userId);

    // 1. Prüfen ob Push-Benachrichtigungen unterstützt werden
    if (!('Notification' in window)) {
      console.log('Push-Benachrichtigungen werden nicht unterstützt');
      return false;
    }

    // 2. Service Worker Registrierung prüfen
    if (!('serviceWorker' in navigator)) {
      console.log('Service Worker werden nicht unterstützt');
      return false;
    }

    // 3. Berechtigung anfragen
    const permission = await Notification.requestPermission();
    console.log('Benachrichtigungsberechtigung Status:', permission);
    
    if (permission !== 'granted') {
      console.log('Benachrichtigungsberechtigung verweigert');
      return false;
    }

    // 4. Messaging Instanz holen
    const messaging = getMessaging();
    console.log('Firebase Messaging initialisiert');

    // 5. FCM Token generieren
    try {
      const currentToken = await getToken(messaging, {
        vapidKey: VAPID_KEY,
        serviceWorkerRegistration: await navigator.serviceWorker.getRegistration()
      });

      if (!currentToken) {
        console.log('Kein FCM Token verfügbar');
        return false;
      }

      console.log('FCM Token erhalten:', currentToken);

      // 6. Token in Firestore speichern
      const userDeviceRef = doc(db, 'users', userId, 'devices', currentToken);
      await setDoc(userDeviceRef, {
        token: currentToken,
        type: detectDeviceType(),
        platform: detectPlatform(),
        lastActive: new Date(),
        createdAt: new Date(),
        userAgent: navigator.userAgent
      });

      // 7. Benutzereinstellungen aktualisieren
      const userRef = doc(db, 'users', userId);
      await updateDoc(userRef, {
        fcmToken: currentToken,
        notificationPreferences: {
          enabled: true,
          lastUpdated: new Date()
        }
      });

      console.log('Token in Firestore gespeichert');

      // 8. Vordergrund-Nachrichten behandeln
      onMessage(messaging, (payload) => {
        console.log('Vordergrund-Nachricht erhalten:', payload);
        
        if (!payload.notification) return;

        const notificationOptions = {
          body: payload.notification.body,
          icon: payload.notification.icon || '/icon-192x192.png',
          badge: '/badge-96x96.png',
          tag: payload.data?.notificationId || 'notification',
          data: payload.data,
          renotify: true,
          requireInteraction: true,
          actions: payload.notification.actions || [{
            action: 'open',
            title: 'Öffnen'
          }]
        };

        // Benachrichtigung auch anzeigen, wenn App im Vordergrund ist
        navigator.serviceWorker.ready.then(registration => {
          registration.showNotification(
            payload.notification.title || 'Neue Benachrichtigung',
            notificationOptions
          );
        });
      });

      return true;

    } catch (tokenError) {
      console.error('Fehler beim Abrufen des FCM Tokens:', tokenError);
      return false;
    }

  } catch (error) {
    console.error('Fehler bei der Initialisierung der Push-Benachrichtigungen:', error);
    return false;
  }
};

// Hilfsfunktionen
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

// Setup-Funktion für die App-Initialisierung
export const setupPushNotifications = async (user: any) => {
  if (!user) return;
  
  try {
    const success = await initializePushNotifications(user.uid);
    if (success) {
      console.log('Push-Benachrichtigungen erfolgreich initialisiert');
    } else {
      console.log('Initialisierung der Push-Benachrichtigungen fehlgeschlagen');
    }
  } catch (error) {
    console.error('Fehler beim Setup der Push-Benachrichtigungen:', error);
  }
};
