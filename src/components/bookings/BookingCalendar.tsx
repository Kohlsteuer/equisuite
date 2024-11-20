// BookingCalendar.tsx
import React, { useState } from 'react';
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
import {
  X,
  ChevronLeft,
  ChevronRight,
  Clock,
  AlertCircle,
  CheckCircle,
  Plus,
} from 'lucide-react';
import {
  db,
  updateDoc,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
} from '../../lib/firebase'; // Passen Sie den Pfad nach Bedarf an

interface BookingCalendarProps {
  selectedDate: Date;
  onDateChange: (date: Date) => void;
  facility: any;
  existingBookings: any[];
  onTimeSlotSelect: (slot: { start: Date; end: Date } | null) => void;
  selectedTimeSlot: { start: Date; end: Date } | null;
  view: 'day' | 'week';
  onCancelBooking: (booking: any) => void;
  onConfirmBooking: (booking: any) => Promise<void>;
  isManager: boolean;
  canCancelBooking: (booking: any) => boolean;
  onBlockedTimeSelect: (blockedTime: any) => void;
  currentHorseId: string; // Neue Prop für die aktuelle horseId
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
  onBlockedTimeSelect,
  currentHorseId, // Neue Prop verwenden
}) => {
  const [isAddingToWaitlist, setIsAddingToWaitlist] = useState<boolean>(false);
  const [waitlistError, setWaitlistError] = useState<string | null>(null);

  const isSlotWithinOpeningHours = (
    date: Date,
    hour: number,
    minute: number = 0
  ) => {
    const dayOfWeek = (date.getDay() + 6) % 7;
    const dayHours = facility.openingHours[dayOfWeek];
    if (dayHours.closed) return false;

    const [openHour] = dayHours.start.split(':').map(Number);
    const [closeHour] = dayHours.end.split(':').map(Number);
    return hour >= openHour && hour < closeHour;
  };

  const getBlockedTime = (date: Date, hour: number, minute: number = 0) => {
    const slotStart = setMinutes(setHours(date, hour), minute);
    const slotEnd = addMinutes(slotStart, facility.bookingSettings.defaultDuration);

    return facility.blockedTimes?.find((block: any) => {
      const blockStart =
        block.start instanceof Date ? block.start : block.start.toDate();
      const blockEnd =
        block.end instanceof Date ? block.end : block.end.toDate();
      return (
        isWithinInterval(slotStart, { start: blockStart, end: blockEnd }) ||
        isWithinInterval(slotEnd, { start: blockStart, end: blockEnd })
      );
    });
  };

  const isSlotAvailable = (date: Date, hour: number, minute: number = 0) => {
    const slotStart = setMinutes(setHours(date, hour), minute);
    const slotEnd = addMinutes(slotStart, facility.bookingSettings.defaultDuration);

    if (!isSlotWithinOpeningHours(date, hour, minute)) return false;
    if (getBlockedTime(date, hour, minute)) return false;

    const bookingsInSlot = getBookingsForSlot(date, hour, minute);
    return bookingsInSlot.length < facility.capacity;
  };

  const isSlotBookable = (slotStart: Date) => {
    const now = new Date();
    const noticeMinutes = differenceInMinutes(slotStart, now);
    const advanceDays = Math.floor(noticeMinutes / (24 * 60));

    if (noticeMinutes < facility.bookingSettings.minBookingNotice) {
      return false;
    }

    if (advanceDays > facility.bookingSettings.maxAdvanceBooking) {
      return false;
    }

    return true;
  };

  const getBookingRestrictionMessage = (slotStart: Date) => {
    const now = new Date();
    const noticeMinutes = differenceInMinutes(slotStart, now);
    const advanceDays = Math.floor(noticeMinutes / (24 * 60));

    if (noticeMinutes < facility.bookingSettings.minBookingNotice) {
      return `Mindestens ${facility.bookingSettings.minBookingNotice} Min. Vorlauf`;
    }

    if (advanceDays > facility.bookingSettings.maxAdvanceBooking) {
      return `Max. ${facility.bookingSettings.maxAdvanceBooking} Tage im Voraus`;
    }

    return '';
  };

  const getBookingsForSlot = (date: Date, hour: number, minute: number = 0) => {
    const slotStart = setMinutes(setHours(date, hour), minute);
    return existingBookings.filter((booking) => {
      const bookingStart =
        booking.startTime instanceof Date
          ? booking.startTime
          : booking.startTime.toDate();
      return (
        isSameDay(bookingStart, slotStart) &&
        bookingStart.getHours() === hour &&
        bookingStart.getMinutes() === minute
      );
    });
  };

  const getSlotBackgroundColor = (
    date: Date,
    hour: number,
    minute: number = 0
  ) => {
    if (!isSlotWithinOpeningHours(date, hour, minute)) {
      return 'bg-gray-100 dark:bg-gray-700';
    }

    const bookings = getBookingsForSlot(date, hour, minute);
    const isOpen = isSlotAvailable(date, hour, minute);
    const isBlocked = getBlockedTime(date, hour, minute);
    const canBook = isSlotBookable(
      setMinutes(setHours(date, hour), minute)
    );

    if (isBlocked) {
      return 'bg-pink-100 hover:bg-pink-200 dark:bg-pink-900 dark:hover:bg-pink-800 cursor-pointer';
    }

    if (!canBook || !isOpen) {
      return 'bg-gray-100 dark:bg-gray-700';
    }

    if (bookings.length === 0) {
      return 'bg-green-100 hover:bg-green-200 dark:bg-green-900 dark:hover:bg-green-800';
    }

    if (bookings.length >= facility.capacity) {
      return 'bg-red-100 dark:bg-red-900';
    }

    return 'bg-yellow-100 hover:bg-yellow-200 dark:bg-yellow-900 dark:hover:bg-yellow-800';
  };

  const renderBookingStatus = (booking: any) => {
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
            >
              <CheckCircle className="h-4 w-4" />
            </button>
          )}
        </div>
      );
    }
    return null;
  };

  // Funktion zum Hinzufügen des Wartelistenplatzes
  const handleAddToWaitlist = async (slotStart: Date, horseId: string) => {
    setIsAddingToWaitlist(true);
    setWaitlistError(null);
    const slotRef = doc(db, 'bookings', `${slotStart.toISOString()}`);
    const slotDoc = await getDoc(slotRef);

    if (!slotDoc.exists()) {
      setWaitlistError('Slot wurde nicht gefunden.');
      setIsAddingToWaitlist(false);
      return;
    }

    const slotData = slotDoc.data();
    if (slotData?.waitlist?.length >= 1) {
      setWaitlistError('Wartelistenplatz ist bereits belegt.');
      setIsAddingToWaitlist(false);
      return;
    }

    // Überprüfen, ob der Benutzer bereits auf der Warteliste ist
    if (slotData?.waitlist?.includes(horseId)) {
      setWaitlistError('Sie sind bereits auf der Warteliste.');
      setIsAddingToWaitlist(false);
      return;
    }

    try {
      await updateDoc(slotRef, {
        waitlist: [...(slotData.waitlist || []), horseId],
      });
      alert('Wartelistenplatz erfolgreich hinzugefügt.');
    } catch (error) {
      console.error('Fehler beim Hinzufügen zur Warteliste:', error);
      setWaitlistError('Fehler beim Hinzufügen zur Warteliste.');
    } finally {
      setIsAddingToWaitlist(false);
    }
  };

  // Funktion zum Abbrechen der Buchung mit Warteliste
  const handleCancelBookingWithWaitlist = async (bookingId: string) => {
    const bookingRef = doc(db, 'bookings', bookingId);
    const bookingDoc = await getDoc(bookingRef);

    if (!bookingDoc.exists()) {
      console.error('Buchung nicht gefunden.');
      return;
    }

    const bookingData = bookingDoc.data();
    if (bookingData.waitlist && bookingData.waitlist.length > 0) {
      const nextHorseId = bookingData.waitlist[0];

      try {
        await updateDoc(bookingRef, {
          bookings: [...(bookingData.bookings || []), nextHorseId],
          waitlist: bookingData.waitlist.slice(1),
        });
        alert('Wartelistenplatz wurde nachgerückt.');
      } catch (error) {
        console.error('Fehler beim Nachrücken der Warteliste:', error);
      }
    }

    await deleteDoc(bookingRef);
  };

  const renderTimeSlot = (date: Date, hour: number, minute: number = 0) => {
    const slotStart = setMinutes(setHours(date, hour), minute);
    const bookings = getBookingsForSlot(date, hour, minute);
    const isOpen = isSlotAvailable(date, hour, minute);
    const blockedTime = getBlockedTime(date, hour, minute);
    const isSelected =
      selectedTimeSlot &&
      isSameDay(selectedTimeSlot.start, slotStart) &&
      selectedTimeSlot.start.getHours() === hour &&
      selectedTimeSlot.start.getMinutes() === minute;

    const canBook = isSlotBookable(slotStart);
    const restrictionMessage = getBookingRestrictionMessage(slotStart);

    const handleSlotClick = () => {
      if (blockedTime) {
        onBlockedTimeSelect(blockedTime);
      } else if (isOpen && canBook) {
        onTimeSlotSelect(
          isSelected
            ? null
            : {
                start: slotStart,
                end: addMinutes(slotStart, facility.bookingSettings.defaultDuration),
              }
        );
      }
    };

    const slotClasses = `
      relative border-b border-gray-200 dark:border-gray-700 
      ${view === 'week' ? 'h-16' : 'min-h-[5rem]'}
      ${getSlotBackgroundColor(date, hour, minute)}
      ${
        isSelected
          ? 'ring-2 ring-indigo-500 dark:ring-indigo-400'
          : ''
      }
      ${(isOpen && canBook) || blockedTime
        ? 'cursor-pointer'
        : 'cursor-not-allowed'}
      transition-colors duration-200
    `;

    const getSlotContent = () => {
      if (blockedTime) {
        return (
          <div className="font-medium text-gray-700 dark:text-gray-200">
            Gesperrt
          </div>
        );
      }

      if (!isSlotWithinOpeningHours(date, hour, minute)) {
        return (
          <div className="font-medium text-gray-500 dark:text-gray-400">
            -
          </div>
        );
      }

      if (!canBook) {
        return (
          <div className="flex items-center justify-center">
            <AlertCircle className="h-4 w-4 text-gray-400 dark:text-gray-500 mr-1" />
            <div className="font-medium text-gray-500 dark:text-gray-400 text-xs">
              {restrictionMessage}
            </div>
          </div>
        );
      }

      if (bookings.length >= facility.capacity) {
        return (
          <div className="flex flex-col items-center justify-center h-full">
            <div className="font-medium text-gray-700 dark:text-gray-200">
              Voll
            </div>
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleAddToWaitlist(slotStart, currentHorseId);
              }}
              className="mt-1 flex items-center px-2 py-1 bg-blue-500 text-white rounded hover:bg-blue-600 transition-colors"
              disabled={isAddingToWaitlist}
              title="Zur Warteliste hinzufügen"
            >
              <Plus className="h-4 w-4 mr-1" />
              Warteliste
            </button>
            {waitlistError && (
              <div className="text-red-500 text-xs mt-1">{waitlistError}</div>
            )}
          </div>
        );
      }

      const availableSlots = facility.capacity - bookings.length;
      return (
        <div className="font-medium text-gray-700 dark:text-gray-200">
          {availableSlots}{' '}
          {availableSlots === 1 ? 'Platz' : 'Plätze'} frei
        </div>
      );
    };

    return (
      <div
        key={`${date.toISOString()}-${hour}-${minute}`}
        className={slotClasses}
        onClick={handleSlotClick}
        title={!canBook ? restrictionMessage : undefined}
      >
        {view === 'week' ? (
          <div className="absolute inset-0 flex items-center justify-center p-1">
            <div className="text-center">{getSlotContent()}</div>
          </div>
        ) : (
          <div className="h-full flex flex-col">
            {bookings.length > 0 ? (
              <div className="flex-1 flex flex-col p-2">
                <div className="text-center mb-2">{getSlotContent()}</div>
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
                        >
                          <X className="h-4 w-4 text-gray-600 dark:text-gray-400" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="absolute inset-0 flex items-center justify-center">
                {getSlotContent()}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const getTimeSlots = () => {
    const slots: { hour: number; minute: number }[] = [];
    const duration = facility.bookingSettings.defaultDuration;
    const slotsPerHour = 60 / duration;

    for (let hour = 0; hour < 24; hour++) {
      for (let i = 0; i < slotsPerHour; i++) {
        slots.push({
          hour,
          minute: i * duration,
        });
      }
    }

    return slots;
  };

  const renderDayView = () => {
    const timeSlots = getTimeSlots();
    const visibleSlots = timeSlots.filter(({ hour, minute }) =>
      isSlotWithinOpeningHours(selectedDate, hour, minute)
    );

    return (
      <div className="grid grid-cols-[3rem_1fr] divide-x divide-gray-200 dark:divide-gray-700">
        <div>
          <div className="h-12 flex items-center justify-center font-medium text-gray-500 dark:text-gray-400 text-xs">
            Uhr
          </div>
          {visibleSlots.map(({ hour, minute }) => (
            <div
              key={`time-${hour}-${minute}`}
              className="h-20 flex items-center justify-center text-gray-500 dark:text-gray-400 text-xs"
            >
              {format(setMinutes(setHours(new Date(), hour), minute), 'HH:mm')}
            </div>
          ))}
        </div>
        <div>
          <div className="h-12 flex items-center justify-center border-b border-gray-200 dark:border-gray-700">
            <div className="text-center">
              <div className="font-medium text-gray-900 dark:text-white text-sm">
                {format(selectedDate, 'EEEE', { locale: de })}
              </div>
              <div className="text-xs text-gray-500 dark:text-gray-400">
                {format(selectedDate, 'dd.MM.yyyy')}
              </div>
            </div>
          </div>
          {visibleSlots.map(({ hour, minute }) =>
            renderTimeSlot(selectedDate, hour, minute)
          )}
        </div>
      </div>
    );
  };

  const renderWeekView = () => {
    const days = Array.from({ length: 7 }, (_, i) => addDays(selectedDate, i));
    const timeSlots = getTimeSlots();
    const visibleSlots = timeSlots.filter(({ hour, minute }) =>
      days.some((day) => isSlotWithinOpeningHours(day, hour, minute))
    );

    return (
      <div className="grid grid-cols-[3rem_repeat(7,1fr)] divide-x divide-gray-200 dark:divide-gray-700">
        <div>
          <div className="h-12 flex items-center justify-center font-medium text-gray-500 dark:text-gray-400 text-xs">
            Uhr
          </div>
          {visibleSlots.map(({ hour, minute }) => (
            <div
              key={`time-${hour}-${minute}`}
              className="h-16 flex items-center justify-center text-gray-500 dark:text-gray-400 text-xs"
            >
              {format(setMinutes(setHours(new Date(), hour), minute), 'HH:mm')}
            </div>
          ))}
        </div>
        {days.map((day) => (
          <div key={day.toISOString()}>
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
            {visibleSlots.map(({ hour, minute }) =>
              renderTimeSlot(day, hour, minute)
            )}
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="w-full">
      <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700">
        <div className="flex items-center space-x-2">
          <button
            onClick={() =>
              onDateChange(
                view === 'week'
                  ? addWeeks(selectedDate, -1)
                  : addDays(selectedDate, -1)
              )
            }
            className="p-1 rounded-full hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300"
            title={view === 'week' ? 'Vorherige Woche' : 'Vorheriger Tag'}
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            onClick={() =>
              onDateChange(
                view === 'week'
                  ? addWeeks(selectedDate, 1)
                  : addDays(selectedDate, 1)
              )
            }
            className="p-1 rounded-full hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300"
            title={view === 'week' ? 'Nächste Woche' : 'Nächster Tag'}
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        {view === 'week' ? renderWeekView() : renderDayView()}
      </div>
    </div>
  );
};
