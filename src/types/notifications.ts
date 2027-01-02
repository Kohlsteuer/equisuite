export type NotificationPriority = 'urgent' | 'high' | 'medium' | 'low';

export type NotificationType = 
  | BookingNotification
  | HorseNotification
  | FacilityNotification
  | SystemNotification
  | FeedbackNotification;

interface BaseNotification {
  id: string;
  createdAt: Date;
  recipientId: string;
  priority: NotificationPriority;
}

export interface BookingNotification extends BaseNotification {
  type: 'BOOKING_CREATED' | 'BOOKING_CONFIRMED' | 'BOOKING_CANCELLED' | 'BOOKING_REMINDER';
  bookingId: string;
  facilityName: string;
  horseName: string;
  startTime: Date;
}

export interface HorseNotification extends BaseNotification {
  type: 'HORSE_CREATED' | 'HORSE_UPDATE' | 'HORSE_DELETED' | 'HORSE_CORIDER_REQUEST' | 'HORSE_CORIDER_UPDATE' | 'HORSE_VET_REMINDER' | 'HORSE_FARRIER_REMINDER';
  horseId?: string;
  horseName: string;
  details?: {
    requesterId?: string;
    requesterName?: string;
    appointmentDate?: Date;
    status?: 'approved' | 'denied';
  };
}

export interface FacilityNotification extends BaseNotification {
  type: 'FACILITY_MAINTENANCE' | 'FACILITY_AVAILABLE' | 'FACILITY_BLOCKED';
  facilityId: string;
  facilityName: string;
  details?: {
    startDate?: Date;
    endDate?: Date;
    reason?: string;
  };
}

export interface SystemNotification extends BaseNotification {
  type: 'SYSTEM_ANNOUNCEMENT' | 'FEATURE_UPDATE' | 'MAINTENANCE_MODE';
  title: string;
  message: string;
  action?: {
    label: string;
    url: string;
  };
}

export type FeedbackNotification = BaseNotification & (
  | { type: 'FEEDBACK_NEW'; senderName: string; kind: 'idea' | 'bug' | 'other' }
  | { type: 'FEEDBACK_DONE' | 'FEEDBACK_DECLINED'; excerpt: string; reply?: string }
);
