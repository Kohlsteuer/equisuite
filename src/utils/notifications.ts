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

// Funktion um den Titel der Benachrichtigung zu generieren
const getNotificationTitle = (notification: NotificationType): string => {
  switch (notification.metadata.type) {
    case 'BOOKING_CREATED':
      return 'Neue Buchung erstellt';
    case 'BOOKING_CONFIRMED':
      return 'Buchung bestätigt';
    case 'BOOKING_CANCELLED':
      return 'Buchung storniert';
    case 'BOOKING_REMINDER':
      return 'Buchungserinnerung';
    case 'BOOKING_PENDING_CONFIRMATION':
      return 'Buchung wartet auf Bestätigung';
    case 'HORSE_CREATED':
      return 'Neues Pferd hinzugefügt';
    case 'HORSE_UPDATE':
      return 'Pferd aktualisiert';
    case 'HORSE_DELETED':
      return 'Pferd gelöscht';
    case 'HORSE_CORIDER_REQUEST':
      return 'Neue Reitbeteiligung angefragt';
    case 'HORSE_CORIDER_UPDATE':
      return 'Reitbeteiligung aktualisiert';
    case 'HORSE_VET_REMINDER':
      return 'Tierarzt Erinnerung';
    case 'HORSE_FARRIER_REMINDER':
      return 'Hufschmied Erinnerung';
    case 'FACILITY_MAINTENANCE':
      return 'Anlagenwarnung';
    case 'FACILITY_AVAILABLE':
      return 'Anlage verfügbar';
    case 'FACILITY_BLOCKED':
      return 'Anlage gesperrt';
    case 'SYSTEM_ANNOUNCEMENT':
    case 'FEATURE_UPDATE':
    case 'MAINTENANCE_MODE':
      return notification.metadata.title;
    case 'WAITLIST_ENTRY':
      return 'Wartelisten Eintrag';
    default:
      return 'Neue Benachrichtigung';
  }
};

// Funktion um die Nachricht der Benachrichtigung zu generieren
const getNotificationMessage = (notification: NotificationType): string => {
  switch (notification.metadata.type) {
    case 'BOOKING_CREATED':
    case 'BOOKING_CONFIRMED':
    case 'BOOKING_CANCELLED':
    case 'BOOKING_REMINDER':
    case 'BOOKING_PENDING_CONFIRMATION':
      return `${notification.metadata.horseName} - ${notification.metadata.facilityName} am ${notification.metadata.startTime.toLocaleString()}`;
    case 'HORSE_CREATED':
    case 'HORSE_UPDATE':
    case 'HORSE_DELETED':
      return `${notification.metadata.horseName}`;
    case 'HORSE_CORIDER_REQUEST':
    case 'HORSE_CORIDER_UPDATE':
      return `${notification.metadata.details?.requesterName} - ${notification.metadata.horseName}`;
    case 'HORSE_VET_REMINDER':
    case 'HORSE_FARRIER_REMINDER':
      return `${notification.metadata.horseName} - ${notification.metadata.details?.appointmentDate?.toLocaleString()}`;
    case 'FACILITY_MAINTENANCE':
    case 'FACILITY_AVAILABLE':
    case 'FACILITY_BLOCKED':
      return `${notification.metadata.facilityName} ${notification.metadata.details?.reason ? '- ' + notification.metadata.details.reason : ''}`;
    case 'SYSTEM_ANNOUNCEMENT':
    case 'FEATURE_UPDATE':
    case 'MAINTENANCE_MODE':
      return notification.metadata.message;
    case 'WAITLIST_ENTRY':
      return `${notification.metadata.horseName} - ${notification.metadata.facilityName} am ${notification.metadata.startTime.toLocaleString()}`;
    default:
      return '';
  }
};

// Funktion um die URL der Benachrichtigung zu generieren
const getNotificationUrl = (notification: NotificationType): string => {
  switch (notification.metadata.type) {
    case 'BOOKING_CREATED':
    case 'BOOKING_CONFIRMED':
    case 'BOOKING_CANCELLED':
    case 'BOOKING_REMINDER':
      return `/dashboard/bookings/${notification.metadata.bookingId}`;
    case 'BOOKING_PENDING_CONFIRMATION':
      return `/dashboard/bookings/confirm/${notification.metadata.bookingId}`;
    case 'HORSE_CREATED':
    case 'HORSE_UPDATE':
    case 'HORSE_DELETED':
    case 'HORSE_CORIDER_REQUEST':
    case 'HORSE_CORIDER_UPDATE':
    case 'HORSE_VET_REMINDER':
    case 'HORSE_FARRIER_REMINDER':
      return `/dashboard/horses/${notification.metadata.horseId}`;
    case 'FACILITY_MAINTENANCE':
    case 'FACILITY_AVAILABLE':
    case 'FACILITY_BLOCKED':
      return `/dashboard/facilities/${notification.metadata.facilityId}`;
    case 'SYSTEM_ANNOUNCEMENT':
    case 'FEATURE_UPDATE':
    case 'MAINTENANCE_MODE':
      return notification.metadata.action?.url || '/dashboard/notifications';
    case 'WAITLIST_ENTRY':
      return '/dashboard/bookings';
    default:
      return '/dashboard/notifications';
  }
};

export const createNotification = async (notification: NotificationType): Promise<void> => {
  try {
    const { recipientId, metadata, priority } = notification;
    
    if (!recipientId) {
      throw new Error('recipientId ist erforderlich');
    }

    console.log('Erstelle Benachrichtigung:', { recipientId, metadata, priority });

    // Erweitere die Metadaten für Push-Benachrichtigungen
    const extendedMetadata = {
      ...metadata,
      title: getNotificationTitle(notification),
      message: getNotificationMessage(notification),
      url: getNotificationUrl(notification)
    };

    const notificationData = {
      recipientId,
      metadata: extendedMetadata,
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
