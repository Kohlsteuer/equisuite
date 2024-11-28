// src/utils/pushNotificationFunction.ts
import * as functions from 'firebase-functions';
import * as admin from 'firebase-admin';

export const sendPushNotification = functions.firestore
  .document('notifications/{notificationId}')
  .onCreate(async (snap, context) => {
    const notification = snap.data();
    const userId = notification.recipientId;

    try {
      const userDoc = await admin.firestore()
        .doc(`users/${userId}`)
        .get();

      if (!userDoc.exists) return;

      const userData = userDoc.data();
      const fcmToken = userData?.fcmToken;
      const preferences = userData?.notificationPreferences;

      if (!fcmToken || !preferences?.enabled) return;

      await admin.messaging().send({
        token: fcmToken,
        notification: {
          title: 'Neue Benachrichtigung',
          body: 'Sie haben eine neue Benachrichtigung erhalten'
        },
        webpush: {
          notification: {
            icon: '/icon-192x192.png',
            badge: '/badge-96x96.png'
          },
          fcmOptions: {
            link: '/dashboard/notifications'
          }
        }
      });
    } catch (error) {
      console.error('Error sending push notification:', error);
    }
});
