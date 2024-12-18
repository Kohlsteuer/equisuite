// hooks/usePushNotifications.ts
import { useEffect, useState } from 'react';
import { getToken, onMessage } from 'firebase/messaging';
import { doc, setDoc } from 'firebase/firestore';
import { db, messaging } from '../lib/firebase';
import { useToast } from '@/components/ui/use-toast'; // Falls du shadcn/ui verwendest

export function usePushNotifications(userId: string | undefined) {
  const [pushToken, setPushToken] = useState<string | null>(null);
  const [pushPermission, setPushPermission] = useState<NotificationPermission>('default');
  const { toast } = useToast();

  useEffect(() => {
    if (!userId || !messaging) return;

    const initializePushNotifications = async () => {
      try {
        const permission = await Notification.requestPermission();
        setPushPermission(permission);

        if (permission === 'granted') {
          const token = await getToken(messaging, {
            vapidKey: 'DEIN_VAPID_KEY' // Aus Firebase Console
          });

          if (token) {
            setPushToken(token);
            await setDoc(doc(db, 'users', userId), {
              pushToken: token,
              lastTokenUpdate: new Date()
            }, { merge: true });
          }
        }
      } catch (error) {
        console.error('Push-Benachrichtigungen Setup fehlgeschlagen:', error);
      }
    };

    // Foreground message handler
    const unsubscribeMessage = onMessage(messaging, (payload) => {
      // Toast-Benachrichtigung anzeigen
      toast({
        title: payload.notification?.title || 'Neue Benachrichtigung',
        description: payload.notification?.body,
        duration: 5000,
        action: payload.data?.url ? {
          label: "Anzeigen",
          onClick: () => window.location.href = payload.data.url
        } : undefined
      });

      // Optional: NotificationCenter aktualisieren
      // Dies geschieht automatisch durch deinen Firestore listener
    });

    initializePushNotifications();

    return () => {
      unsubscribeMessage();
    };
  }, [userId]);

  return { pushPermission, pushToken };
}

// Cloud Function (functions/src/notifications.ts)
import * as functions from 'firebase-functions';
import * as admin from 'firebase-admin';

export const sendPushNotification = functions.firestore
  .document('notifications/{notificationId}')
  .onCreate(async (snap, context) => {
    const notification = snap.data();
    const userId = notification.recipientId;

    try {
      const userDoc = await admin.firestore().doc(`users/${userId}`).get();
      const pushToken = userDoc.data()?.pushToken;

      if (!pushToken) return;

      let actions = [];
      let url = '/dashboard/notifications';

      // Spezielle Aktionen basierend auf dem Benachrichtigungstyp
      if (notification.metadata.type === 'BOOKING_PENDING_CONFIRMATION') {
        actions = [
          {
            action: 'confirm',
            title: 'Bestätigen'
          },
          {
            action: 'cancel',
            title: 'Ablehnen'
          }
        ];
        url = `/dashboard/bookings/confirm/${notification.metadata.bookingId}`;
      }

      const message = {
        token: pushToken,
        notification: {
          title: notification.metadata.title || 'Neue Benachrichtigung',
          body: notification.metadata.message || '',
        },
        data: {
          notificationId: context.params.notificationId,
          type: notification.metadata.type,
          url,
          ...notification.metadata // Weitere Metadaten durchreichen
        },
        webpush: {
          headers: {
            Urgency: notification.priority === 'high' ? 'high' : 'normal'
          },
          notification: {
            icon: '/icon-192x192.png',
            badge: '/badge-96x96.png',
            actions,
            tag: context.params.notificationId,
            renotify: true,
            requireInteraction: true
          }
        }
      };

      await admin.messaging().send(message);
    } catch (error) {
      console.error('Error sending push notification:', error);
    }
  });
Last edited vor 2 Stunden


