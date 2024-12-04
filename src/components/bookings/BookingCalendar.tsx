// src/components/BookingCalendar.tsx

import React, { useState, useEffect } from 'react';
import {
  addDays,
  addWeeks,
  isSameDay,
  setHours,
  setMinutes,
  isWithinInterval,
  addMinutes,
  format,
  differenceInMinutes,
} from 'date-fns';
import { de } from 'date-fns/locale';
import { X, ChevronLeft, ChevronRight, Clock, CheckCircle } from 'lucide-react';
import { BlockedTimeModal } from './BlockedTimeModal';
import { db } from '../../lib/firebase';
import { collection, query, where, getDocs, addDoc, serverTimestamp } from 'firebase/firestore';

interface BlockedTime {
  start: Date;
  end: Date;
  reason: string;
  recurring?: boolean;
  recurrenceEnd?: Date;
}

interface Booking {
  id: string;
  horseName: string;
  userDisplayName: string;
  status: 'pending' | 'confirmed' | 'cancelled';
  startTime: Date;
  endTime: Date;
  // Weitere relevante Felder
}

interface Facility {
  openingHours: Array<{ closed: boolean; start: string; end: string }>;
  capacity: number;
  bookingSettings: {
    defaultDuration: number;
    minBookingNotice: number;
    maxAdvanceBooking: number;
    autoConfirm: boolean;
  };
  blockedTimes?: BlockedTime[];
  ownerId: string;
  name: string;
  // Weitere relevante Felder
}

interface BookingCalendarProps {
  selectedDate: Date;
  onDateChange: (date: Date) => void;
  facility: Facility;
  existingBookings: Booking[];
  onTimeSlotSelect: (slot: { start: Date; end: Date } | null) => void;
  selectedTimeSlot: { start: Date; end: Date } | null;
  view: 'day' | 'week';
  onCancelBooking: (booking: Booking) => void;
  onConfirmBooking: (booking: Booking) => Promise<void>;
  isManager: boolean;
  canCancelBooking: (booking: Booking) => Promise<boolean>;
  
  // Neue Props für Warteliste
  onJoinWaitlist?: (bookingSlotId: string) => Promise<void>;
  userWaitlistEntries?: { [bookingSlotId: string]: number };
}

export const BookingCalendar: React.FC<BookingCalendarProps> = ({
  selectedDate,
  onDateChange,
  facility,
  existingBookings,
  onTimeSlotSelect,
  selectedTimeSlot,
  view,
  onCancelBooking,
  onConfirmBooking,
  isManager,
  canCancelBooking,
  onJoinWaitlist,
  userWaitlistEntries = {},
}) => {
  const [blockedTimeModalOpen, setBlockedTimeModalOpen] = useState(false);
  const [selectedBlockedTime, setSelectedBlockedTime] = useState<BlockedTime | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Utility function to safely get Date object
  const getDate = (date: Date | { toDate: () => Date }): Date => {
    return date instanceof Date ? date : date.toDate();
  };

  // Funktion zum Abrufen der Öffnungs- und Schließzeiten für ein bestimmtes Datum
  const getOpeningAndClosingTimes = (date: Date) => {
    const dayOfWeek = (date.getDay() + 6) % 7; // Umrechnung, falls Sonntag als 0 dargestellt wird
    const dayHours = facility.openingHours[dayOfWeek];
    if (dayHours.closed) return null;

    const [openHourStr, openMinuteStr = '0'] = dayHours.start.split(':');
    const [closeHourStr, closeMinuteStr = '0'] = dayHours.end.split(':');

    return {
      openHour: parseInt(openHourStr, 10),
      openMinute: parseInt(openMinuteStr, 10),
      closeHour: parseInt(closeHourStr, 10),
      closeMinute: parseInt(closeMinuteStr, 10),
    };
  };

  const getEarliestOpeningTime = (dates: Date[]) => {
    let earliestTimeInMinutes = Infinity;

    dates.forEach((date) => {
      const times = getOpeningAndClosingTimes(date);
      if (times) {
        const openTimeInMinutes = times.openHour * 60 + times.openMinute;
        if (openTimeInMinutes < earliestTimeInMinutes) {
          earliestTimeInMinutes = openTimeInMinutes;
        }
      }
    });

    if (earliestTimeInMinutes === Infinity) {
      return null;
    }

    return {
      hour: Math.floor(earliestTimeInMinutes / 60),
      minute: earliestTimeInMinutes % 60,
    };
  };

  const getLatestClosingTime = (dates: Date[]) => {
    let latestTimeInMinutes = -Infinity;

    dates.forEach((date) => {
      const times = getOpeningAndClosingTimes(date);
      if (times) {
        const closeTimeInMinutes = times.closeHour * 60 + times.closeMinute;
        if (closeTimeInMinutes > latestTimeInMinutes) {
          latestTimeInMinutes = closeTimeInMinutes;
        }
      }
    });

    if (latestTimeInMinutes === -Infinity) {
      return null;
    }

    return {
      hour: Math.floor(latestTimeInMinutes / 60),
      minute: latestTimeInMinutes % 60,
    };
  };

  const getTimeSlots = (
    startHour: number,
    startMinute: number,
    endHour: number,
    endMinute: number
  ) => {
    const slots: { hour: number; minute: number }[] = [];
    const duration = facility.bookingSettings.defaultDuration;
    let currentMinutes = startHour * 60 + startMinute;
    const endMinutes = endHour * 60 + endMinute;

    while (currentMinutes + duration <= endMinutes) {
      const hour = Math.floor(currentMinutes / 60);
      const minute = currentMinutes % 60;
      slots.push({ hour, minute });
      currentMinutes += duration;
    }

    return slots;
  };

  const isSlotWithinOpeningHours = (date: Date, hour: number, minute: number = 0) => {
    const dayOfWeek = (date.getDay() + 6) % 7;
    const dayHours = facility.openingHours[dayOfWeek];
    if (dayHours.closed) return false;

    const [openHour, openMinute = '0'] = dayHours.start.split(':').map(Number);
    const [closeHour, closeMinute = '0'] = dayHours.end.split(':').map(Number);

    const slotTime = hour * 60 + minute;
    const openTime = openHour * 60 + Number(openMinute);
    const closeTime = closeHour * 60 + Number(closeMinute);

    return slotTime >= openTime && slotTime + facility.bookingSettings.defaultDuration <= closeTime;
  };

  const getBlockedTime = (date: Date, hour: number, minute: number = 0) => {
    const slotStart = setMinutes(setHours(date, hour), minute);
    const slotEnd = addMinutes(slotStart, facility.bookingSettings.defaultDuration);

    return facility.blockedTimes?.find((block) => {
      return (
        isWithinInterval(slotStart, { start: block.start, end: block.end }) ||
        isWithinInterval(slotEnd, { start: block.start, end: block.end }) ||
        (block.start <= slotStart && block.end >= slotEnd)
      );
    });
  };

  const isSlotBookable = (slotStart: Date) => {
    const now = new Date();
    const noticeMinutes = differenceInMinutes(slotStart, now);
    const advanceDays = differenceInMinutes(slotStart, now) / (24 * 60);

    return (
      noticeMinutes >= facility.bookingSettings.minBookingNotice &&
      advanceDays <= facility.bookingSettings.maxAdvanceBooking
    );
  };

  const getBookingRestrictionMessage = (slotStart: Date) => {
    const now = new Date();
    const noticeMinutes = differenceInMinutes(slotStart, now);
    const advanceDays = differenceInMinutes(slotStart, now) / (24 * 60);

    if (noticeMinutes < facility.bookingSettings.minBookingNotice) {
      return `Mindestens ${facility.bookingSettings.minBookingNotice} Min. Vorlauf`;
    }

    if (advanceDays > facility.bookingSettings.maxAdvanceBooking) {
      return `Max. ${facility.bookingSettings.maxAdvanceBooking} Tage im Voraus`;
    }

    return '';
  };

  const getBookingsForSlot = (date: Date, hour: number, minute: number = 0) => {
    return existingBookings.filter((booking) => {
      return (
        isSameDay(booking.startTime, date) &&
        booking.startTime.getHours() === hour &&
        booking.startTime.getMinutes() === minute
      );
    });
  };

  const getSlotBackgroundColor = (date: Date, hour: number, minute: number = 0) => {
    const isWithinHours = isSlotWithinOpeningHours(date, hour, minute);
    const isBlocked = getBlockedTime(date, hour, minute);
    const canBook = isSlotBookable(setMinutes(setHours(date, hour), minute));
    const bookings = getBookingsForSlot(date, hour, minute);

    if (!isWithinHours) {
      return 'bg-gray-100 dark:bg-gray-700';
    }

    if (isBlocked) {
      return 'bg-pink-100 hover:bg-pink-200 dark:bg-pink-900 dark:hover:bg-pink-800 cursor-pointer';
    }

    if (!canBook) {
      return 'bg-gray-100 dark:bg-gray-700';
    }

    if (bookings.length === 0) {
      return 'bg-green-100 hover:bg-green-200 dark:bg-green-900 dark:hover:bg-green-800';
    }

    if (bookings.length >= facility.capacity) {
      return 'bg-red-100 hover:bg-red-200 dark:bg-red-900 dark:hover:bg-red-800';
    }

    return 'bg-yellow-100 hover:bg-yellow-200 dark:bg-yellow-900 dark:hover:bg-yellow-800';
  };

  const renderBookingStatus = (booking: Booking) => {
    if (booking.status === 'pending') {
      return (
        <div className="flex items-center">
          <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200">
            <Clock className="h-3 w-3 mr-1" />
            Ausstehend
          </span>
          {isManager && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onConfirmBooking(booking);
              }}
              className="ml-1 p-0.5 rounded-full text-green-600 hover:text-green-700 dark:text-green-400 dark:hover:text-green-300 hover:bg-green-100 dark:hover:bg-green-900/50"
              title="Buchung bestätigen"
              aria-label="Buchung bestätigen"
            >
              <CheckCircle className="h-4 w-4" />
            </button>
          )}
        </div>
      );
    }
    return null;
  };

  const onBlockedTimeSelect = (blockedTime: BlockedTime) => {
    setSelectedBlockedTime(blockedTime);
    setBlockedTimeModalOpen(true);
  };

  // Hilfsfunktion zur Generierung einer eindeutigen ID für einen Buchungszeitslot
  const generateBookingSlotId = (slot: { start: Date; end: Date }) => {
    return `${slot.start.toISOString()}-${slot.end.toISOString()}`;
  };

  // Funktion zum Rendern eines einzelnen Zeit-Slots
  const renderTimeSlot = (date: Date, hour: number, minute: number = 0) => {
    const slotStart = setMinutes(setHours(date, hour), minute);
    const slotEnd = addMinutes(slotStart, facility.bookingSettings.defaultDuration);
    const bookings = getBookingsForSlot(date, hour, minute);
    const isFull = bookings.length >= facility.capacity;
    const blockedTime = getBlockedTime(date, hour, minute);
    const canBook = isSlotBookable(slotStart);
    const bookingRestrictionMessage = getBookingRestrictionMessage(slotStart);
    const bookingSlotId = generateBookingSlotId({ start: slotStart, end: slotEnd });
    const userWaitlistPosition = userWaitlistEntries[bookingSlotId] || null;
    const isSelected =
      selectedTimeSlot &&
      isSameDay(selectedTimeSlot.start, slotStart) &&
      selectedTimeSlot.start.getHours() === hour &&
      selectedTimeSlot.start.getMinutes() === minute;

    const slotClasses = `
      relative border-b border-gray-200 dark:border-gray-700 
      ${view === 'week' ? 'h-16' : 'min-h-[5rem]'}
      ${getSlotBackgroundColor(date, hour, minute)}
      ${isSelected ? 'ring-2 ring-indigo-500 dark:ring-indigo-400' : ''}
      cursor-pointer
      transition-colors duration-200
    `;

    const getSlotStatus = () => {
      if (!isSlotWithinOpeningHours(date, hour, minute)) return 'Geschlossen';
      if (blockedTime) return 'Gesperrt';
      if (!canBook) return bookingRestrictionMessage;
      if (isFull) return 'Ausgebucht';
      return 'Verfügbar';
    };

    const handleSlotClick = () => {
      if (blockedTime) {
        onBlockedTimeSelect(blockedTime);
        return;
      }

      if (isFull && onJoinWaitlist) {
        // Öffnen Sie die Wartelistenfunktion
        onJoinWaitlist(bookingSlotId);
        return;
      }

      onTimeSlotSelect({
        start: slotStart,
        end: slotEnd,
      });
    };

    return (
      <div
        key={`${date.toISOString()}-${hour}-${minute}`}
        className={slotClasses}
        onClick={handleSlotClick}
        role="button"
        tabIndex={0}
        onKeyPress={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            handleSlotClick();
          }
        }}
        aria-label={`Zeitslot ${format(slotStart, 'HH:mm')} Uhr ${getSlotStatus()}`}
      >
        {view === 'week' ? (
          <div className="absolute inset-0 flex items-center justify-center p-1">
            <div className="text-center text-sm">
              {getSlotStatus()}
              {/* Anzeige der Wartelistenposition, falls vorhanden */}
              {isFull && userWaitlistPosition && (
                <span className="block text-xs text-gray-500 dark:text-gray-400">
                  Warteliste: Nr. {userWaitlistPosition}
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="h-full flex flex-col">
            {bookings.length > 0 ? (
              <div className="flex-1 flex flex-col p-2">
                <div className="text-center mb-2">
                  {getSlotStatus()}
                </div>
                <div className="space-y-1 flex-1">
                  {bookings.map((booking) => (
                    <div
                      key={booking.id}
                      className="flex items-center justify-between bg-white/50 dark:bg-gray-800/50 rounded px-2 py-1"
                    >
                      <div className="flex flex-col min-w-0 flex-1">
                        <div className="flex items-center justify-center space-x-1">
                          <span className="font-medium text-sm truncate dark:text-gray-200">
                            {booking.horseName}
                          </span>
                          {renderBookingStatus(booking)}
                        </div>
                        <span className="text-xs text-center text-gray-600 dark:text-gray-400 truncate">
                          {booking.userDisplayName}
                        </span>
                      </div>
                      {canCancelBooking(booking) && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onCancelBooking(booking);
                          }}
                          className="ml-2 p-1.5 rounded-full hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                          aria-label="Buchung stornieren"
                        >
                          <X className="h-4 w-4 text-red-600 dark:text-red-400" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="absolute inset-0 flex items-center justify-center">
                {getSlotStatus()}
                {/* Anzeige der Wartelistenposition, falls vorhanden */}
                {isFull && userWaitlistPosition && (
                  <span className="block text-xs text-gray-500 dark:text-gray-400">
                    Warteliste: Nr. {userWaitlistPosition}
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  // Funktion zum Rendern der Tagesansicht
  const renderDayView = () => {
    const times = getOpeningAndClosingTimes(selectedDate);
    if (!times) {
      return (
        <div className="text-center py-8">
          <span className="text-lg font-medium">Geschlossen</span>
        </div>
      );
    }

    const timeSlots = getTimeSlots(
      times.openHour,
      times.openMinute,
      times.closeHour,
      times.closeMinute
    );

    return (
      <div className="flex flex-col divide-y divide-gray-200 dark:divide-gray-700">
        {timeSlots.map(({ hour, minute }) => (
          <div
            key={`slot-${hour}-${minute}`}
            className="flex items-center border-b border-gray-200 dark:border-gray-700 relative"
            style={{ height: '100%' }}
          >
            {/* Zeitlabel */}
            <div className="w-16 flex-shrink-0 flex items-center justify-center text-gray-500 dark:text-gray-400 text-xs font-medium">
              {format(setMinutes(setHours(selectedDate, hour), minute), 'HH:mm')}
            </div>
            {/* Slot-Inhalt */}
            <div className="flex-1">
              {renderTimeSlot(selectedDate, hour, minute)}
            </div>
          </div>
        ))}
      </div>
    );
  };

  // Funktion zum Rendern der Wochenansicht
  const renderWeekView = () => {
    const days = Array.from({ length: 7 }, (_, i) => addDays(selectedDate, i));

    const earliestOpeningTime = getEarliestOpeningTime(days);
    const latestClosingTime = getLatestClosingTime(days);

    if (!earliestOpeningTime || !latestClosingTime) {
      return (
        <div className="text-center py-8">
          <span className="text-lg font-medium">Geschlossen</span>
        </div>
      );
    }

    const timeSlots = getTimeSlots(
      earliestOpeningTime.hour,
      earliestOpeningTime.minute,
      latestClosingTime.hour,
      latestClosingTime.minute
    );

    return (
      <div className="grid grid-cols-8 divide-x divide-gray-200 dark:divide-gray-700">
        {/* Zeitspalte */}
        <div className="flex flex-col">
          <div className="h-12 flex items-center justify-center font-medium text-gray-500 dark:text-gray-400 text-xs border-b border-gray-200 dark:border-gray-700">
            Uhr
          </div>
          {timeSlots.map(({ hour, minute }) => (
            <div
              key={`time-${hour}-${minute}`}
              className="flex items-center justify-center text-gray-500 dark:text-gray-400 text-xs border-b border-gray-200 dark:border-gray-700"
              style={{ height: '4rem' }}
            >
              {format(setMinutes(setHours(new Date(), hour), minute), 'HH:mm')}
            </div>
          ))}
        </div>
        {/* Wochentage */}
        {days.map((day) => (
          <div key={day.toISOString()} className="flex flex-col">
            <div className="h-12 flex items-center justify-center border-b border-gray-200 dark:border-gray-700">
              <div className="text-center">
                <div className="font-medium text-gray-900 dark:text-white text-sm">
                  {format(day, 'EEE', { locale: de })}
                </div>
                <div className="text-xs text-gray-500 dark:text-gray-400">
                  {format(day, 'dd.MM.')}
                </div>
              </div>
            </div>
            {timeSlots.map(({ hour, minute }) => renderTimeSlot(day, hour, minute))}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="w-full">
      {/* Kopfbereich mit Navigationsbuttons */}
      <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700">
        <div className="flex items-center space-x-2">
          <button
            onClick={() =>
              onDateChange(view === 'week' ? addWeeks(selectedDate, -1) : addDays(selectedDate, -1))
            }
            className="p-1 rounded-full hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300"
            title={view === 'week' ? 'Vorherige Woche' : 'Vorheriger Tag'}
            aria-label={view === 'week' ? 'Vorherige Woche' : 'Vorheriger Tag'}
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            onClick={() =>
              onDateChange(view === 'week' ? addWeeks(selectedDate, 1) : addDays(selectedDate, 1))
            }
            className="p-1 rounded-full hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300"
            title={view === 'week' ? 'Nächste Woche' : 'Nächster Tag'}
            aria-label={view === 'week' ? 'Nächste Woche' : 'Nächster Tag'}
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
        {/* Optional: Hier könnten zusätzliche Steuerungselemente hinzugefügt werden */}
        <div className="flex items-center space-x-2">
          <button
            onClick={() => onDateChange(new Date())}
            className="px-2 py-1 rounded-md bg-indigo-600 text-white text-sm hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600 transition-colors"
            aria-label="Heute"
          >
            Heute
          </button>
          <button
            onClick={() => {
              // Wechsel zwischen 'day' und 'week'
              const newView = view === 'day' ? 'week' : 'day';
              // Annahme: Eine Funktion zum Wechseln des Views existiert
              // Da der View-Status bereits im Parent verwaltet wird, müssen wir hier nichts tun.
              // Alternativ kann eine callback-Funktion hinzugefügt werden.
            }}
            className="px-2 py-1 rounded-md bg-gray-200 dark:bg-gray-600 text-gray-700 dark:text-gray-200 text-sm hover:bg-gray-300 dark:hover:bg-gray-500 transition-colors"
            aria-label="Ansicht wechseln"
          >
            {view === 'day' ? 'Woche' : 'Tag'}
          </button>
        </div>
      </div>

      {/* Kalenderansicht */}
      <div className="w-full overflow-x-auto">
        {view === 'week' ? renderWeekView() : renderDayView()}
      </div>

      {/* Modal für gesperrte Zeiten */}
      <BlockedTimeModal
        isOpen={blockedTimeModalOpen}
        onClose={() => setBlockedTimeModalOpen(false)}
        blockedTime={selectedBlockedTime}
      />

      {/* Fehleranzeige */}
      {error && (
        <div className="mt-4 p-4 bg-red-50 dark:bg-red-900/50 rounded-md">
          <p className="text-sm text-red-700 dark:text-red-200">{error}</p>
        </div>
      )}
    </div>
  );
};

export default BookingCalendar;
