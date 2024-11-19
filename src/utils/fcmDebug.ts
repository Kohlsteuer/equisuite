import { getMessaging, getToken, isSupported } from 'firebase/messaging';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';

export async function debugFCM(userId: string) {
  try {
    // 1. Check if FCM is supported
    const isMessagingSupported = await isSupported();
    console.log('FCM Supported:', isMessagingSupported);
    
    if (!isMessagingSupported) {
      console.error('FCM is not supported in this environment');
      return {
        success: false,
        error: 'FCM_NOT_SUPPORTED'
      };
    }

    // 2. Check notification permission
    const permission = await Notification.requestPermission();
    console.log('Notification Permission:', permission);

    // 3. Check service worker registration
    const swRegistration = await navigator.serviceWorker.getRegistration('/sw.js');
    console.log('Service Worker Registration:', swRegistration ? 'Found' : 'Not Found');

    // 4. Try to get FCM token
    const messaging = getMessaging();
    const currentToken = await getToken(messaging, {
      vapidKey: 'BAdjapIYdcIaRRMxzyCmBTMNT3wZaccKLYjjJ6d54QsjnsQmDjkwyuxC4LUBgwVH7j2c2lJRflbrrJeJvS3__7k',
      serviceWorkerRegistration: swRegistration
    });
    console.log('FCM Token:', currentToken ? 'Generated' : 'Failed');

    // 5. Check if token is stored in Firestore
    const userDoc = await getDoc(doc(db, 'users', userId));
    const storedToken = userDoc.data()?.fcmToken;
    const tokenMatch = currentToken === storedToken;
    console.log('Token stored in Firestore:', storedToken ? 'Yes' : 'No');
    console.log('Tokens match:', tokenMatch);

    return {
      success: true,
      details: {
        fcmSupported: isMessagingSupported,
        notificationPermission: permission,
        serviceWorkerRegistered: !!swRegistration,
        tokenGenerated: !!currentToken,
        tokenStored: !!storedToken,
        tokensMatch: tokenMatch,
        currentToken: currentToken,
        storedToken: storedToken
      }
    };
  } catch (error) {
    console.error('FCM Debug Error:', error);
    return {
      success: false,
      error: error.message
    };
  }
}