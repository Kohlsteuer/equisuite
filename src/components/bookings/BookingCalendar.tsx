// src/components/BookingCalendar.tsx

import React, { useState } from 'react';
import {
  addDays,
  addWeeks,
  isSameDay,
  startOfWeek,
  setHours,
  setMinutes,
  isWithinInterval,
  addMinutes,
  format,
  differenceInMinutes,
  setSeconds,
  setMilliseconds
} from 'date-fns';
import { de } from 'date-fns/locale';
import { ChevronDown, ChevronLeft, ChevronRight, Lock, Plus, Users } from 'lucide-react';
import { Logo } from '../common/Logo';
import { BlockedTimeModal } from './BlockedTimeModal';
import DatePickerModule from 'react-datepicker';
import { unwrapDefault } from '../../lib/interop';
const DatePicker: typeof import('react-datepicker').default = unwrapDefault(DatePickerModule);
import 'react-datepicker/dist/react-datepicker.css';
import { useSwipeable } from 'react-swipeable';
import { motion } from 'framer-motion';

interface BlockedTime {
  start: Date | { toDate: () => Date };
  end: Date | { toDate: () => Date };
  reason: string;
  recurring?: boolean;
  recurrenceEnd?: Date | { toDate: () => Date };
}

interface Booking {
  id: string;
  horseId: string;
  userId: string;
  userDisplayName: string;
  status: 'confirmed' | 'pending' | 'waitlist' | 'pending-confirmation';
  startTime: Date;
  endTime: Date;
  horseName?: string;
  createdAt?: Date;
  confirmationDeadline?: Date;
}

interface WaitlistEntry {
  id: string;
  facilityId: string;
  horseId: string;
  userId: string;
  startTime: Date;
  endTime: Date;
  createdAt: Date;
  status: string;
  userDisplayName: string;
  horseName?: string;
}

interface BookingCalendarProps {
  selectedDate: Date;
  onDateChange: (date: Date) => void;
  facility: {
    openingHours: Array<{ closed: boolean; start: string; end: string }>;
    capacity: number;
    bookingSettings: {
      defaultDuration: number;
      minBookingNotice: number;
      maxAdvanceBooking: number;
      autoConfirm?: boolean; // Falls verwendet
    };
    blockedTimes?: BlockedTime[];
  };
  existingBookings: Booking[];
  waitlistEntries: WaitlistEntry[]; 
  onTimeSlotSelect: (slot: { start: Date; end: Date } | null) => void;
  selectedTimeSlot: { start: Date; end: Date } | null;
  view: 'day' | 'week';
  isManager: boolean;
  unlimitedAdvance?: boolean;
  userId?: string;
  loading?: boolean;
}

export const BookingCalendar: React.FC<BookingCalendarProps> = ({
  selectedDate,
  onDateChange,
  facility,
  existingBookings,
  waitlistEntries,
  onTimeSlotSelect,
  selectedTimeSlot,
  view,
  isManager,
  unlimitedAdvance = false,
  userId,
  loading = false,
}) => {
  const [blockedTimeModalOpen, setBlockedTimeModalOpen] = useState(false);
  const [selectedBlockedTime, setSelectedBlockedTime] = useState<BlockedTime | null>(null);

  // Hilfsfunktion zum Vergleichen von Slots bis zur Minute
  const isSameSlot = (date1: Date, date2: Date) => {
    return (
      date1.getFullYear() === date2.getFullYear() &&
      date1.getMonth() === date2.getMonth() &&
      date1.getDate() === date2.getDate() &&
      date1.getHours() === date2.getHours() &&
      date1.getMinutes() === date2.getMinutes()
    );
  };

  // Funktion zum Abrufen der Öffnungs- und Schließzeiten für ein bestimmtes Datum
  const getOpeningAndClosingTimes = (date: Date) => {
    const dayOfWeek = (date.getDay() + 6) % 7; 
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

    while (currentMinutes < endMinutes) {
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

    return slotTime >= openTime && slotTime < closeTime;
  };

  const getBlockedTime = (date: Date, hour: number, minute: number = 0) => {
    const slotStart = setMinutes(setHours(date, hour), minute);
    const slotEnd = addMinutes(slotStart, facility.bookingSettings.defaultDuration);

    return facility.blockedTimes?.find((block) => {
      const blockStart = block.start instanceof Date ? block.start : block.start.toDate();
      const blockEnd = block.end instanceof Date ? block.end : block.end.toDate();
      return (
        isWithinInterval(slotStart, { start: blockStart, end: blockEnd }) ||
        isWithinInterval(slotEnd, { start: blockStart, end: blockEnd }) ||
        (blockStart <= slotStart && blockEnd >= slotEnd)
      );
    });
  };

  const isSlotBookable = (slotStart: Date) => {
    const now = new Date();
    const noticeMinutes = differenceInMinutes(slotStart, now);
    const advanceMinutes = differenceInMinutes(slotStart, now);
    const advanceDays = advanceMinutes / (24 * 60);

    return (
      noticeMinutes >= facility.bookingSettings.minBookingNotice &&
      (unlimitedAdvance || advanceDays <= facility.bookingSettings.maxAdvanceBooking)
    );
  };

  const getBookingRestrictionMessage = (slotStart: Date) => {
    const now = new Date();
    const noticeMinutes = differenceInMinutes(slotStart, now);
    const advanceMinutes = differenceInMinutes(slotStart, now);
    const advanceDays = advanceMinutes / (24 * 60);

    if (slotStart < now) return 'Vorbei';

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
      return isSameSlot(booking.startTime, slotStart);
    });
  };

  const getWaitlistEntriesForSlot = (date: Date, hour: number, minute: number = 0) => {
    const slotStart = setMinutes(setHours(date, hour), minute);
    return waitlistEntries.filter((entry) => {
      return isSameSlot(entry.startTime, slotStart);
    });
  };

  /** Alles, was ein Platz im Kalender zeigt, für Tages- und Wochenansicht gleich */
  const getSlot = (date: Date, hour: number, minute: number) => {
    const start = setMinutes(setHours(date, hour), minute);
    const open = isSlotWithinOpeningHours(date, hour, minute);
    const blocked = open ? getBlockedTime(date, hour, minute) : undefined;
    const bookable = open && !blocked && isSlotBookable(start);
    const bookings = getBookingsForSlot(date, hour, minute);
    const waiting = getWaitlistEntriesForSlot(date, hour, minute);
    const free = Math.max(0, facility.capacity - bookings.length);

    let note = '';
    if (!open) note = 'Geschlossen';
    else if (blocked) note = 'Gesperrt';
    else if (!bookable) note = getBookingRestrictionMessage(start);

    return { start, open, blocked, bookable, bookings, waiting, free, note };
  };
  type Slot = ReturnType<typeof getSlot>;

  const selectSlot = ({ start, blocked }: Slot) => {
    if (blocked) {
      setSelectedBlockedTime(blocked);
      setBlockedTimeModalOpen(true);
      return;
    }
    const cleanStart = setSeconds(setMilliseconds(start, 0), 0);
    onTimeSlotSelect({ start: cleanStart, end: addMinutes(cleanStart, facility.bookingSettings.defaultDuration) });
  };

  // Reiter können hier nichts tun, Verwalter dürfen die Buchungsregeln übergehen
  const isIdle = (slot: Slot) => !slot.blocked && !slot.bookable && !isManager && slot.bookings.length === 0 && slot.waiting.length === 0;
  const isOwn = (booking: Booking) => !!userId && booking.userId === userId;

  const waitingText = ({ waiting }: Slot) => {
    if (waiting.length > 1) return `${waiting.length} warten`;
    return waiting[0].userId === userId ? 'Du wartest' : '1 wartet';
  };

  const describe = (slot: Slot) => [
    `${format(slot.start, 'HH:mm')} Uhr`,
    ...slot.bookings.map((b) => `${b.horseName}, ${isOwn(b) ? 'deine Buchung' : b.userDisplayName}`),
    slot.blocked ? `Gesperrt: ${slot.blocked.reason}` : slot.note || (slot.free > 0 ? 'Frei' : 'Belegt'),
    ...(slot.waiting.length > 0 ? [waitingText(slot)] : [])
  ].join(', ');

  const slotButton = 'block w-full text-left transition active:scale-[0.98] disabled:active:scale-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500';
  const ownColors = 'bg-indigo-600 text-white dark:bg-indigo-500';
  const takenColors = 'bg-gray-200/60 text-gray-900 dark:bg-gray-700 dark:text-white';
  const freeColors = 'border border-gray-200 bg-white text-gray-900 dark:border-gray-700 dark:bg-gray-800 dark:text-white';
  const noteColors = 'bg-gray-200/40 text-gray-600 dark:bg-gray-800/50 dark:text-gray-400';
  const block = 'flex min-h-[52px] items-center justify-between gap-3 rounded-md px-3.5 py-2';

  const PENDING: Partial<Record<Booking['status'], string>> = {
    pending: 'Ausstehend',
    'pending-confirmation': 'Bestätigung ausstehend',
    waitlist: 'Warteliste'
  };

  const renderWaiting = (slot: Slot) => slot.waiting.length > 0 && (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-amber-100 px-2.5 py-1.5 text-xs font-semibold text-amber-900 dark:bg-amber-900/60 dark:text-amber-100">
      <Users className="h-4 w-4" />
      {waitingText(slot)}
    </span>
  );

  /** Ein Platz der Tagesansicht: je Buchung ein Block, darunter die noch freien Plätze */
  const renderDaySlot = (date: Date, hour: number, minute: number) => {
    const slot = getSlot(date, hour, minute);
    const showRest = slot.bookings.length === 0 || (slot.free > 0 && slot.bookable);
    const isSelected = selectedTimeSlot && isSameSlot(selectedTimeSlot.start, slot.start);

    return (
      <button
        type="button"
        onClick={() => selectSlot(slot)}
        disabled={isIdle(slot)}
        aria-label={describe(slot)}
        className={`${slotButton} space-y-1 rounded-md ${isSelected ? 'ring-2 ring-indigo-500' : ''}`}
      >
        {slot.bookings.map((booking, index) => {
          const own = isOwn(booking);
          return (
            <span key={booking.id} className={`${block} ${own ? ownColors : takenColors}`}>
              <span className="min-w-0">
                <span className={`block truncate ${own ? 'font-heading text-lg font-bold leading-tight' : 'font-semibold'}`}>{booking.horseName}</span>
                <span className={`block truncate text-sm ${own ? 'text-indigo-100' : 'text-gray-600 dark:text-gray-300'}`}>
                  {own ? `Deine Buchung bis ${format(booking.endTime, 'HH:mm')}` : booking.userDisplayName}
                  {PENDING[booking.status] && ` · ${PENDING[booking.status]}`}
                </span>
              </span>
              {!showRest && index === slot.bookings.length - 1 && renderWaiting(slot)}
              {own && slot.waiting.length === 0 && <Logo className="h-9 w-9 shrink-0" />}
            </span>
          );
        })}
        {showRest && (
          <span className={`${block} ${slot.bookable ? freeColors : noteColors}`}>
            <span className="min-w-0">
              <span className={`block ${slot.blocked ? 'font-semibold' : ''}`}>
                {slot.note || (slot.bookings.length > 0 ? `Noch ${slot.free} frei` : 'Frei')}
              </span>
              {slot.blocked?.reason && <span className="block truncate text-sm">{slot.blocked.reason}</span>}
            </span>
            <span className="flex shrink-0 items-center gap-3">
              {renderWaiting(slot)}
              {slot.bookable && <Plus className="h-5 w-5 text-indigo-600 dark:text-indigo-300" />}
              {slot.blocked && <Lock className="h-5 w-5" />}
            </span>
          </span>
        )}
      </button>
    );
  };

  /** Ein Platz der Wochenansicht, gleiche Farben auf kleinem Raum */
  const renderWeekSlot = (date: Date, hour: number, minute: number) => {
    const slot = getSlot(date, hour, minute);
    const own = slot.bookings.find(isOwn);
    const names = (own ? [own, ...slot.bookings.filter((b) => b !== own)] : slot.bookings).map((b) => b.horseName).join(', ');
    const colors = own ? ownColors : slot.bookings.length > 0 && slot.free === 0 ? takenColors : slot.bookable ? freeColors : noteColors;

    return (
      <button
        key={`${date.toISOString()}-${hour}-${minute}`}
        type="button"
        onClick={() => selectSlot(slot)}
        disabled={isIdle(slot)}
        aria-label={`${format(date, 'EEEE', { locale: de })}, ${describe(slot)}`}
        title={describe(slot)}
        className={`${slotButton} relative flex h-14 flex-col items-center justify-center overflow-hidden rounded-md px-1.5 text-center text-xs ${colors}`}
      >
        {names && <span className="w-full truncate text-sm font-semibold">{names}</span>}
        {names && slot.free > 0 && slot.bookable && <span className="w-full truncate">Noch {slot.free} frei</span>}
        {!names && slot.bookable && <Plus className="h-4 w-4 text-indigo-600 dark:text-indigo-300" />}
        {!names && slot.blocked && <Lock className="h-4 w-4" />}
        {slot.waiting.length > 0 && (
          <span className="mt-0.5 inline-flex max-w-full items-center gap-1 rounded bg-amber-100 px-1.5 font-semibold text-amber-900 dark:bg-amber-900 dark:text-amber-100">
            <Users className="h-3 w-3 shrink-0" />
            {slot.waiting.length}
          </span>
        )}
      </button>
    );
  };

  const closedNotice = (
    <p className={`rounded-md px-4 py-10 text-center ${noteColors}`}>Geschlossen</p>
  );

  const daySlots = (date: Date) => {
    const times = getOpeningAndClosingTimes(date);
    return times ? getTimeSlots(times.openHour, times.openMinute, times.closeHour, times.closeMinute) : [];
  };

  // Tagesansicht
  const renderDayView = () => {
    const timeSlots = daySlots(selectedDate);
    if (timeSlots.length === 0) return closedNotice;

    return (
      <div className="space-y-2">
        {timeSlots.map(({ hour, minute }) => (
          <div key={`slot-${hour}-${minute}`} className="flex gap-3">
            <div className="w-11 shrink-0 pt-4 text-sm font-medium text-gray-600 dark:text-gray-400">
              {format(setMinutes(setHours(selectedDate, hour), minute), 'HH:mm')}
            </div>
            <div className="min-w-0 flex-1">{renderDaySlot(selectedDate, hour, minute)}</div>
          </div>
        ))}
      </div>
    );
  };

  // Wochenansicht
  const renderWeekView = () => {
    const days = Array.from({ length: 7 }, (_, i) => addDays(selectedDate, i));
    const earliest = getEarliestOpeningTime(days);
    const latest = getLatestClosingTime(days);
    if (!earliest || !latest) return closedNotice;
    const timeSlots = getTimeSlots(earliest.hour, earliest.minute, latest.hour, latest.minute);

    return (
      <div className="grid min-w-[640px] grid-cols-[2.75rem_repeat(7,minmax(0,1fr))] gap-1.5">
        <div className="space-y-1.5">
          <div className="h-12" />
          {timeSlots.map(({ hour, minute }) => (
            <div key={`time-${hour}-${minute}`} className="flex h-14 items-center text-sm font-medium text-gray-600 dark:text-gray-400">
              {format(setMinutes(setHours(new Date(), hour), minute), 'HH:mm')}
            </div>
          ))}
        </div>
        {days.map((day) => (
          <div key={day.toISOString()} className="min-w-0 space-y-1.5">
            <div className={`flex h-12 flex-col items-center justify-center rounded-md ${isSameDay(day, new Date()) ? 'bg-indigo-100 text-indigo-600 dark:bg-indigo-900 dark:text-indigo-200' : 'text-gray-900 dark:text-white'}`}>
              <span className="text-xs">{format(day, 'EEEEEE', { locale: de })}</span>
              <span className="font-heading font-bold leading-tight">{format(day, 'd.M.')}</span>
            </div>
            {timeSlots.map(({ hour, minute }) => renderWeekSlot(day, hour, minute))}
          </div>
        ))}
      </div>
    );
  };

  /** Mo bis So der gewählten Woche zum direkten Antippen */
  const renderDayStrip = () => {
    const monday = startOfWeek(selectedDate, { weekStartsOn: 1 });
    return (
      <div className="-mx-2 flex gap-0.5 sm:mx-0 sm:gap-2">
        {Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((day) => {
          const active = isSameDay(day, selectedDate);
          const today = isSameDay(day, new Date());
          return (
            <button
              key={day.toDateString()}
              type="button"
              onClick={() => onDateChange(day)}
              aria-label={format(day, 'EEEE, d. MMMM', { locale: de })}
              aria-pressed={active}
              aria-current={today ? 'date' : undefined}
              className={`flex min-h-[60px] min-w-0 flex-1 flex-col items-center justify-center rounded-md transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${active
                ? ownColors
                : `hover:bg-gray-200/60 active:bg-gray-200 dark:hover:bg-gray-800 dark:active:bg-gray-700 ${today ? 'text-indigo-600 dark:text-indigo-300' : 'text-gray-900 dark:text-white'}`}`}
            >
              <span className={`text-xs ${active ? 'text-indigo-100' : today ? '' : 'text-gray-600 dark:text-gray-400'}`}>{format(day, 'EEEEEE', { locale: de })}</span>
              <span className="font-heading text-lg font-bold leading-tight">{format(day, 'd')}</span>
            </button>
          );
        })}
      </div>
    );
  };

  const freeCount = daySlots(selectedDate).filter(({ hour, minute }) => {
    const slot = getSlot(selectedDate, hour, minute);
    return slot.bookable && slot.free > 0;
  }).length;

  const dateLabel = view === 'week'
    ? `${format(selectedDate, 'd. MMM', { locale: de })} – ${format(addDays(selectedDate, 6), 'd. MMM', { locale: de })}`
    : format(selectedDate, 'EEEE, d. MMMM', { locale: de });
  const arrow = 'inline-flex h-11 w-11 items-center justify-center rounded-md text-gray-700 transition hover:bg-gray-200/60 active:bg-gray-200 dark:text-gray-300 dark:hover:bg-gray-800 dark:active:bg-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500';

  // Swipe-Gesten
  const handlePrevious = () => {
    onDateChange(view === 'week' ? addWeeks(selectedDate, -1) : addDays(selectedDate, -1));
  };

  const handleNext = () => {
    onDateChange(view === 'week' ? addWeeks(selectedDate, 1) : addDays(selectedDate, 1));
  };

  const handlers = useSwipeable({
    onSwipedLeft: () => handleNext(),
    onSwipedRight: () => handlePrevious(),
    preventDefaultTouchmoveEvent: true,
    trackMouse: true,
  });

  return (
    <div className="relative w-full space-y-4" {...handlers}>
      {view === 'day' && renderDayStrip()}

      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <DatePicker
            selected={selectedDate}
            onChange={(date: Date | null) => date && onDateChange(date)}
            locale={de}
            popperClassName="!z-20"
            title="Datum auswählen"
            customInput={
              <button
                type="button"
                className="inline-flex min-h-[44px] items-center gap-1 rounded-md text-left font-heading text-lg font-bold leading-tight tracking-tight text-gray-900 dark:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 sm:text-xl"
              >
                {dateLabel}
                <ChevronDown className="h-5 w-5 shrink-0 text-gray-500 dark:text-gray-400" />
              </button>
            }
          />
        </div>
        <div className="flex shrink-0 items-center">
          {view === 'day' && !loading && freeCount > 0 && (
            <span className="mr-1 whitespace-nowrap text-sm text-gray-600 dark:text-gray-400">{freeCount} frei</span>
          )}
          <button type="button" onClick={handlePrevious} className={arrow} title={view === 'week' ? 'Vorherige Woche' : 'Vorheriger Tag'} aria-label={view === 'week' ? 'Vorherige Woche' : 'Vorheriger Tag'}>
            <ChevronLeft className="h-6 w-6" />
          </button>
          <button type="button" onClick={handleNext} className={arrow} title={view === 'week' ? 'Nächste Woche' : 'Nächster Tag'} aria-label={view === 'week' ? 'Nächste Woche' : 'Nächster Tag'}>
            <ChevronRight className="h-6 w-6" />
          </button>
        </div>
      </div>

      {/* Ohne Ausblenden: Der alte Tag darf nach dem Wechsel nicht mehr antippbar sein */}
      <motion.div
        key={`${view}-${selectedDate.toDateString()}`}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.12 }}
        className="-m-1 overflow-x-auto p-1"
      >
        {/* Bis die Buchungen da sind, zurückhaltend: Ein Platz könnte noch belegt sein */}
        <div aria-busy={loading} className={`transition-opacity ${loading ? 'opacity-40' : ''}`}>
          {view === 'week' ? renderWeekView() : renderDayView()}
        </div>
      </motion.div>

      <BlockedTimeModal
        isOpen={blockedTimeModalOpen}
        onClose={() => setBlockedTimeModalOpen(false)}
        blockedTime={selectedBlockedTime}
      />
    </div>
  );
};
