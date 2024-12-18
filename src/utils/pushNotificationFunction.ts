import * as functions from 'firebase-functions';
import * as admin from 'firebase-admin';

export const sendPushNotification = functions.firestore
  .document('notifications/{notificationId}')
  .onCreate(async (snap, context) => {
    try {
      const notification = snap.data();
      const userId = notification.recipientId;

      console.log('Neue Benachrichtigung empfangen:', { notification, userId });

      // Benutzer abrufen
      const userDoc = await admin.firestore()
        .doc(`users/${userId}`)
        .get();

      if (!userDoc.exists) {
        console.log(`User ${userId} nicht gefunden`);
        return;
      }

      const userData = userDoc.data();
      const fcmToken = userData?.fcmToken;
      const preferences = userData?.notificationPreferences;

      if (!fcmToken || !preferences?.enabled) {
        console.log('FCM Token nicht gefunden oder Benachrichtigungen deaktiviert');
        return;
      }

      // Nachrichteninhalt basierend auf dem Notification-Typ erstellen
      const messageContent = getNotificationContent(notification.metadata);

      // Push-Nachricht senden
      const message = {
        token: fcmToken,
        notification: {
          title: messageContent.title,
          body: messageContent.body,
        },
        data: {
          notificationId: context.params.notificationId,
          type: notification.metadata.type,
          url: messageContent.url || '/dashboard/notifications'
        },
        webpush: {
          notification: {
            icon: '/icon-192.svg',
            badge: '/badge.svg',
            renotify: true,
            requireInteraction: true,
            tag: notification.metadata.type,
            actions: messageContent.actions
          },
          fcmOptions: {
            link: messageContent.url || '/dashboard/notifications'
          }
        },
        apns: {
          headers: {
            'apns-priority': '10',
            'apns-push-type': 'alert'
          },
          payload: {
            aps: {
              alert: {
                title: messageContent.title,
                body: messageContent.body,
                'launch-image': '/icon-512.svg'
              },
              'mutable-content': 1,
              'content-available': 1,
              sound: 'default',
              badge: 1,
              category: notification.metadata.type
            },
            notificationId: context.params.notificationId,
            type: notification.metadata.type,
            url: messageContent.url || '/dashboard/notifications'
          },
          fcmOptions: {
            imageUrl: '/icon-192.svg'
          }
        },
        android: {
          notification: {
            icon: '/icon-192.svg',
            color: '#4f46e5',
            priority: 'high',
            defaultSound: true,
            channelId: 'default'
          }
        }
      };

      const response = await admin.messaging().send(message);
      console.log('Push-Benachrichtigung erfolgreich gesendet:', response);

      // Benachrichtigungsstatus aktualisieren
      await snap.ref.update({
        pushSent: true,
        pushSentAt: admin.firestore.FieldValue.serverTimestamp()
      });

    } catch (error) {
      console.error('Fehler beim Senden der Push-Benachrichtigung:', error);
      // Fehler im Dokument vermerken
      await snap.ref.update({
        pushError: {
          message: error.message,
          timestamp: admin.firestore.FieldValue.serverTimestamp()
        }
      });
    }
});

function getNotificationContent(metadata: any) {
  switch (metadata.type) {
    case 'BOOKING_CANCELLED':
      return {
        title: 'Buchung storniert',
        body: `Die Buchung für ${metadata.horseName} in ${metadata.facilityName} wurde storniert.`,
        url: '/dashboard/bookings',
        actions: [{
          action: 'open',
          title: 'Öffnen'
        }]
      };

    case 'BOOKING_CREATED':
      return {
        title: 'Neue Buchung',
        body: `Neue Buchung für ${metadata.horseName} in ${metadata.facilityName}`,
        url: '/dashboard/bookings',
        actions: [{
          action: 'open',
          title: 'Öffnen'
        }]
      };

    case 'BOOKING_CONFIRMED':
      return {
        title: 'Buchung bestätigt',
        body: `Ihre Buchung für ${metadata.horseName} wurde bestätigt.`,
        url: '/dashboard/bookings',
        actions: [{
          action: 'open',
          title: 'Öffnen'
        }]
      };

    case 'BOOKING_PENDING_CONFIRMATION':
      return {
        title: 'Buchung wartet auf Bestätigung',
        body: `Ein Platz für ${metadata.horseName} ist nun verfügbar.`,
        url: '/dashboard/bookings',
        actions: [
          {
            action: 'confirm',
            title: 'Bestätigen'
          },
          {
            action: 'cancel',
            title: 'Ablehnen'
          }
        ]
      };

    case 'HORSE_CREATED':
      return {
        title: 'Neues Pferd registriert',
        body: `Ein neues Pferd "${metadata.horseName}" wurde registriert.`,
        url: '/dashboard/horses',
        actions: [{
          action: 'open',
          title: 'Öffnen'
        }]
      };

    case 'FACILITY_MAINTENANCE':
      return {
        title: 'Anlagenwartung',
        body: metadata.details?.reason || 'Eine Anlage wird gewartet.',
        url: '/dashboard/facilities',
        actions: [{
          action: 'open',
          title: 'Details'
        }]
      };

    default:
      return {
        title: 'Neue Benachrichtigung',
        body: 'Sie haben eine neue Benachrichtigung erhalten.',
        url: '/dashboard/notifications',
        actions: [{
          action: 'open',
          title: 'Öffnen'
        }]
      };
  }
}
