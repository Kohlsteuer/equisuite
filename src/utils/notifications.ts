import { addDoc, collection } from 'firebase/firestore';
import { db } from '../lib/firebase';

export type NotificationPriority = 'urgent' | 'high' | 'medium' | 'low';

export type NotificationType = 
  | BookingNotification
  | HorseNotification
  | FacilityNotification
  | SystemNotification
  | WaitlistNotification
  | BookingPendingConfirmationNotification;

interface BaseNotification {
  recipientId: string;
  createdAt: Date;
  priority: NotificationPriority;
  readAt?: Date | null;
}

export interface BookingNotification extends BaseNotification {
  type: 'BOOKING_CREATED' | 'BOOKING_CONFIRMED' | 'BOOKING_CANCELLED' | 'BOOKING_REMINDER';
  metadata: {
    type: 'BOOKING_CREATED' | 'BOOKING_CONFIRMED' | 'BOOKING_CANCELLED' | 'BOOKING_REMINDER';
    bookingId: string;
    facilityName: string;
    horseName: string;
    startTime: Date;
  };
}

export interface BookingPendingConfirmationNotification extends BaseNotification {
  type: 'BOOKING_PENDING_CONFIRMATION';
  metadata: {
    type: 'BOOKING_PENDING_CONFIRMATION';
    bookingId: string;
    facilityName: string;
    horseName: string;
    startTime: Date;
  };
}

export interface HorseNotification extends BaseNotification {
  type: 'HORSE_CREATED' | 'HORSE_UPDATE' | 'HORSE_DELETED' | 'HORSE_CORIDER_REQUEST' | 'HORSE_CORIDER_UPDATE' | 'HORSE_VET_REMINDER' | 'HORSE_FARRIER_REMINDER';
  metadata: {
    type: 'HORSE_CREATED' | 'HORSE_UPDATE' | 'HORSE_DELETED' | 'HORSE_CORIDER_REQUEST' | 'HORSE_CORIDER_UPDATE' | 'HORSE_VET_REMINDER' | 'HORSE_FARRIER_REMINDER';
    horseId?: string;
    horseName: string;
    details?: {
      requesterId?: string;
      requesterName?: string;
      appointmentDate?: Date;
      status?: 'approved' | 'denied';
    };
  };
}

export interface FacilityNotification extends BaseNotification {
  type: 'FACILITY_MAINTENANCE' | 'FACILITY_AVAILABLE' | 'FACILITY_BLOCKED';
  metadata: {
    type: 'FACILITY_MAINTENANCE' | 'FACILITY_AVAILABLE' | 'FACILITY_BLOCKED';
    facilityId: string;
    facilityName: string;
    details?: {
      startDate?: Date;
      endDate?: Date;
      reason?: string;
    };
  };
}

export interface SystemNotification extends BaseNotification {
  type: 'SYSTEM_ANNOUNCEMENT' | 'FEATURE_UPDATE' | 'MAINTENANCE_MODE';
  metadata: {
    type: 'SYSTEM_ANNOUNCEMENT' | 'FEATURE_UPDATE' | 'MAINTENANCE_MODE';
    title: string;
    message: string;
    action?: {
      label: string;
      url: string;
    };
  };
}

export interface WaitlistNotification extends BaseNotification {
  type: 'WAITLIST_ENTRY';
  metadata: {
    type: 'WAITLIST_ENTRY';
    facilityName: string;
    horseName: string;
    startTime: Date;
  };
}

export const createNotification = async (notification: NotificationType): Promise<void> => {
  try {
    const { recipientId, metadata, priority } = notification;
    
    if (!recipientId) {
      throw new Error('recipientId ist erforderlich');
    }

    console.log('Erstelle Benachrichtigung:', { recipientId, metadata, priority });

    const notificationData = {
      recipientId,
      metadata,
      priority,
      createdAt: new Date(),
      readAt: null
    };

    await addDoc(collection(db, 'notifications'), notificationData);
    console.log('Benachrichtigung erfolgreich erstellt');
  } catch (error) {
    console.error('Fehler beim Erstellen der Benachrichtigung:', error);
    throw new Error('Fehler beim Erstellen der Benachrichtigung');
  }
};
