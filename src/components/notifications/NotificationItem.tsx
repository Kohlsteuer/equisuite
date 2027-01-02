// src/components/NotificationItem.tsx

import React from 'react';
import { Logo } from '../common/Logo';
import { format } from 'date-fns';
import { de } from 'date-fns/locale';
import { Bell, Calendar, Building2, Info, AlertTriangle, MessageSquarePlus } from 'lucide-react';
import type { NotificationType } from '../../types/notifications';

const formatDateTime = (date: string | Date | { seconds: number; nanoseconds: number }) => {
  let dateObj: Date;

  if (date instanceof Date) {
    dateObj = date;
  } else if (typeof date === 'string') {
    dateObj = new Date(date);
  } else if (date && 'seconds' in date) {
    // Handle Firestore Timestamp
    dateObj = new Date(date.seconds * 1000);
  } else {
    // Fallback für ungültige Daten
    return { date: 'Unbekannt', time: 'Unbekannt' };
  }

  try {
    return {
      date: format(dateObj, 'dd. MMMM yyyy', { locale: de }),
      time: format(dateObj, 'HH:mm', { locale: de })
    };
  } catch (error) {
    console.error('Error formatting date:', error);
    return { date: 'Unbekannt', time: 'Unbekannt' };
  }
};

interface NotificationItemProps {
  id: string;
  metadata: NotificationType;
  createdAt: Date;
  readAt?: Date | null;
  priority: string;
  onMarkAsRead: (id: string) => void;
  onDelete: (id: string) => void; // Neue prop für die Löschfunktion
}

export const NotificationItem: React.FC<NotificationItemProps> = ({
  id,
  metadata,
  createdAt,
  readAt,
  priority,
  onMarkAsRead,
  onDelete
}) => {
  const getNotificationContent = (metadata: NotificationType) => {
    switch (metadata.type) {
      // Horse notifications
      case 'HORSE_CREATED':
        return {
          icon: Logo,
          title: 'Neues Pferd registriert',
          message: `Ein neues Pferd "${metadata.horseName}" wurde in Ihrem Stall registriert.`
        };
      case 'HORSE_UPDATE':
        return {
          icon: Logo,
          title: 'Pferdedaten aktualisiert',
          message: `Die Daten von "${metadata.horseName}" wurden aktualisiert.`
        };
      case 'HORSE_DELETED':
        return {
          icon: AlertTriangle,
          title: 'Pferd entfernt',
          message: `Das Pferd "${metadata.horseName}" wurde aus dem System entfernt.`
        };
      case 'HORSE_CORIDER_REQUEST':
        return {
          icon: Logo,
          title: 'Neue Reitbeteiligungsanfrage',
          message: `${metadata.details?.requesterName} möchte Reitbeteiligung für "${metadata.horseName}" werden.`
        };
      case 'HORSE_CORIDER_UPDATE':
        return {
          icon: Logo,
          title: 'Status der Reitbeteiligung aktualisiert',
          message: metadata.details?.status === 'approved'
            ? `Ihre Anfrage für eine Reitbeteiligung bei "${metadata.horseName}" wurde angenommen.`
            : `Ihre Reitbeteiligung für "${metadata.horseName}" wurde beendet.`
        };
      case 'HORSE_VET_REMINDER':
        return {
          icon: Logo,
          title: 'Erinnerung: Tierarzttermin',
          message: `Für "${metadata.horseName}" steht ein Tierarzttermin am ${metadata.details?.appointmentDate?.toLocaleDateString('de-DE')} an.`
        };
      case 'HORSE_FARRIER_REMINDER':
        return {
          icon: Logo,
          title: 'Erinnerung: Hufschmiedtermin',
          message: `Für "${metadata.horseName}" steht ein Hufschmiedtermin am ${metadata.details?.appointmentDate?.toLocaleDateString('de-DE')} an.`
        };

      // Booking notifications
      case 'BOOKING_CREATED':
        const bookingTime = formatDateTime(metadata.startTime);
        return {
          icon: Calendar,
          title: 'Neue Buchung',
          message: `Neue Buchung für ${metadata.horseName} in ${metadata.facilityName} am ${bookingTime.date} um ${bookingTime.time} Uhr`
        };
      case 'BOOKING_CONFIRMED':
        const confirmedTime = formatDateTime(metadata.startTime);
        return {
          icon: Calendar,
          title: 'Buchung bestätigt',
          message: `Ihre Buchung für ${metadata.horseName} am ${confirmedTime.date} um ${confirmedTime.time} Uhr wurde bestätigt`
        };
      case 'BOOKING_CANCELLED':
        const cancelledTime = formatDateTime(metadata.startTime);
        return {
          icon: Calendar,
          title: 'Buchung storniert',
          message: `Die Buchung für ${metadata.horseName} am ${cancelledTime.date} um ${cancelledTime.time} Uhr wurde storniert`
        };
      case 'BOOKING_REMINDER':
        const reminderTime = formatDateTime(metadata.startTime);
        return {
          icon: Calendar,
          title: 'Brauchst du den Platz noch?',
          message: `Buchung am ${reminderTime.date} um ${reminderTime.time} Uhr mit "${metadata.horseName}" in "${metadata.facilityName}"`
        };

      // Facility notifications
      case 'FACILITY_MAINTENANCE':
        return {
          icon: Building2,
          title: 'Anlagenwartung',
          message: metadata.message
        };
      case 'FACILITY_AVAILABLE':
        return {
          icon: Building2,
          title: 'Anlage verfügbar',
          message: `${metadata.facilityName} ist wieder verfügbar`
        };
      case 'FACILITY_BLOCKED':
        return {
          icon: Building2,
          title: 'Neue Sperrzeit',
          message: `${metadata.facilityName}: Neue Sperrzeit eingetragen`
        };

      // System notifications
      case 'SYSTEM_ANNOUNCEMENT':
        return {
          icon: Bell,
          title: metadata.title || 'Systemankündigung',
          message: metadata.message
        };
      case 'FEATURE_UPDATE':
        return {
          icon: Bell,
          title: 'Neue Funktionen',
          message: metadata.message
        };
      case 'MAINTENANCE_MODE':
        return {
          icon: AlertTriangle,
          title: 'Wartungsmodus',
          message: metadata.message
        };

      // Benachrichtigungstyp für pending-confirmation Buchungen
      case 'BOOKING_PENDING_CONFIRMATION':
        const pendingBookingTime = formatDateTime(metadata.startTime);
        return {
          icon: Calendar,
          title: 'Buchung ausstehend',
          message: `Ihre Buchung für "${metadata.horseName}" am ${pendingBookingTime.date} um ${pendingBookingTime.time} Uhr in "${metadata.facilityName}" wartet auf Ihre Bestätigung.`
        };

      case 'WAITLIST_SLOT_AVAILABLE':
        const freeTime = formatDateTime(metadata.startTime);
        return {
          icon: Calendar,
          title: 'Platz frei geworden',
          message: `In "${metadata.facilityName}" ist am ${freeTime.date} um ${freeTime.time} Uhr ein Platz für "${metadata.horseName}" frei. Bitte jetzt selbst buchen – wer zuerst bucht, erhält den Platz.`
        };

      case 'FEEDBACK_NEW':
        return {
          icon: MessageSquarePlus,
          title: { idea: 'Neue Idee', bug: 'Fehler gemeldet', other: 'Neues Feedback' }[metadata.kind],
          message: `${metadata.senderName} hat dir Feedback zur App geschickt. Du findest es unter Einstellungen, Feedback.`
        };
      case 'FEEDBACK_DONE':
        return {
          icon: MessageSquarePlus,
          title: 'Dein Feedback ist erledigt',
          message: [`Danke für deinen Hinweis: „${metadata.excerpt}“`, metadata.reply && `Antwort: ${metadata.reply}`].filter(Boolean).join('\n')
        };
      case 'FEEDBACK_DECLINED':
        return {
          icon: MessageSquarePlus,
          title: 'Dein Feedback wird nicht umgesetzt',
          message: [`Danke trotzdem für deinen Hinweis: „${metadata.excerpt}“`, metadata.reply && `Begründung: ${metadata.reply}`].filter(Boolean).join('\n')
        };

      default:
        return {
          icon: Info,
          title: 'Neue Benachrichtigung',
          message: 'Sie haben eine neue Benachrichtigung erhalten'
        };
    }
  };

  const content = getNotificationContent(metadata);
  const Icon = content.icon;

  const important = priority === 'urgent' || priority === 'high';

  return (
    <div
      className={`
        bg-white dark:bg-gray-800 rounded-lg p-4
        hover:shadow-md transition-shadow duration-200
      `}
    >
      <div className="flex items-start space-x-4">
        <div className="flex-shrink-0">
          <div className={`flex h-11 w-11 items-center justify-center rounded-md ${readAt
            ? 'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400'
            : 'bg-indigo-100 text-indigo-600 dark:bg-indigo-900 dark:text-indigo-200'}`}>
            <Icon className="h-6 w-6" />
          </div>
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between">
            <p className="font-semibold text-gray-900 dark:text-white">
              {content.title}
            </p>
            {important && !readAt && (
              <span className="ml-2 shrink-0 rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:bg-indigo-900 dark:text-indigo-200">
                Wichtig
              </span>
            )}
          </div>
          <p className="mt-0.5 whitespace-pre-line break-words text-sm text-gray-600 dark:text-gray-300">
            {content.message}
          </p>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-x-3">
            <span className="text-xs text-gray-500 dark:text-gray-400">
              {format(createdAt, 'PPp', { locale: de })}
            </span>
            <div className="-mr-3 ml-auto flex items-center">
              {!readAt && (
                <button
                  onClick={() => onMarkAsRead(id)}
                  className="min-h-[44px] rounded-md px-3 text-sm font-semibold transition text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
                >
                  Als gelesen markieren
                </button>
              )}
              <button
                onClick={() => onDelete(id)}
                className="min-h-[44px] rounded-md px-3 text-sm font-semibold transition text-red-600 hover:text-red-500 dark:text-red-400 dark:hover:text-red-300"
              >
                Löschen
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
