import { collection, addDoc, Timestamp, serverTimestamp, getDocs, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { NotificationType } from '../types/notifications';

interface CreateNotificationOptions {
  recipientId: string;
  priority: 'low' | 'medium' | 'high' | 'urgent';
  metadata: NotificationType;
}

export async function createNotification({
  recipientId,
  priority,
  metadata
}: CreateNotificationOptions): Promise<void> {
  try {
    // Create notification in database
    await addDoc(collection(db, 'notifications'), {
      recipientId,
      priority,
      metadata,
      createdAt: serverTimestamp(),
      readAt: null
    });

    // Get user's FCM token for push notification
    const userRef = collection(db, 'users');
    const q = query(userRef, where('id', '==', recipientId));
    const snapshot = await getDocs(q);
    
    if (!snapshot.empty) {
      const userData = snapshot.docs[0].data();
      const preferences = userData.notificationPreferences;
      const fcmToken = userData.fcmToken;

      // Check if notifications are enabled and user has FCM token
      if (preferences?.enabled && fcmToken) {
        let shouldNotify = false;

        switch (metadata.type) {
          // Booking notifications
          case 'BOOKING_CREATED':
          case 'BOOKING_CONFIRMED':
          case 'BOOKING_CANCELLED':
          case 'BOOKING_REMINDER':
            shouldNotify = true;
            break;

          // Horse notifications
          case 'HORSE_CORIDER_REQUEST':
          case 'HORSE_CORIDER_UPDATE':
          case 'HORSE_VET_REMINDER':
          case 'HORSE_FARRIER_REMINDER':
            shouldNotify = true;
            break;

          // Facility notifications
          case 'FACILITY_MAINTENANCE':
          case 'FACILITY_AVAILABLE':
          case 'FACILITY_BLOCKED':
            shouldNotify = true;
            break;

          // System notifications
          case 'SYSTEM_ANNOUNCEMENT':
          case 'FEATURE_UPDATE':
          case 'MAINTENANCE_MODE':
            shouldNotify = true;
            break;
        }

        if (shouldNotify) {
          // Send a simplified push notification
          await fetch('https://fcm.googleapis.com/fcm/send', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `key=${process.env.FIREBASE_SERVER_KEY}`
            },
            body: JSON.stringify({
              to: fcmToken,
              notification: {
                title: 'Neue Benachrichtigung',
                body: 'Sie haben eine neue Benachrichtigung erhalten',
                icon: '/icon-192x192.png',
                badge: '/badge-96x96.png',
                click_action: `${window.location.origin}/dashboard/notifications`
              },
              data: {
                url: '/dashboard/notifications'
              }
            })
          });
        }
      }
    }
  } catch (error) {
    console.error('Error creating notification:', error);
    throw new Error('Fehler beim Erstellen der Benachrichtigung');
  }
}
