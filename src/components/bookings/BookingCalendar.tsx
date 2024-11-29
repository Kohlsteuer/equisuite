// BookingCalendar.tsx
import React, { useMemo, useCallback, useState } from 'react';
import {
  addDays,
  addWeeks,
  isSameDay,
  setHours,
  setMinutes,
  addMinutes,
  format,
  differenceInMinutes,
  areIntervalsOverlapping
} from 'date-fns';
import { de } from 'date-fns/locale';
import {
  X,
  ChevronLeft,
  ChevronRight,
  Clock,
  CheckCircle
} from 'lucide-react';
import { Tooltip } from 'react-tooltip';
import 'react-tooltip/dist/react-tooltip.css'; // CSS-Import für react-tooltip

// Interfaces für Buchungen und blockierte Zeiten
interface Booking {
  id: string;
  startTime: Date | { toDate: () => Date };
  horseName: string;
  userDisplayName: string;
  status: 'pending' | 'confirmed' | 'cancelled';
  // Fügen Sie weitere relevante Felder hinzu
}

interface BlockedTime {
  start: Date | { toDate: () => Date };
  end: Date | { toDate: () => Date };
}

interface OpeningHour {
  closed: boolean;
  start: string; // "HH:mm"
  end: string;   // "HH:mm"
}

interface BookingSettings {
  defaultDuration: number;      // in Minuten
  minBookingNotice: number;     // in Minuten
  maxAdvanceBooking: number;    // in Tagen
}

interface Facility {
  openingHours: OpeningHour[];
  capacity: number;
  bookingSettings: BookingSettings;
  blockedTimes?: BlockedTime[];
}

interface SelectedTimeSlot {
  start: Date;
  end: Date;
}

interface BookingCalendarProps {
  selectedDate: Date;
  onDateChange: (date: Date) => void;
  facility: Facility;
  existingBookings: Booking[];
  onTimeSlotSelect: (slot: SelectedTimeSlot | null) => void;
  selectedTimeSlot: SelectedTimeSlot | null;
  view: 'day' | 'week';
  onCancelBooking: (booking: Booking) => void;
  onConfirmBooking: (booking: Booking) => Promise<void>;
  isManager: boolean;
  canCancelBooking: (booking: Booking) => boolean;
  onBlockedTimeSelect: (blockedTime: BlockedTime) => void;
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
  onBlockedTimeSelect
}) => {
  // Tooltip-Management
  const [tooltipContent, setTooltipContent] = useState<string>('');
  const [tooltipId] = useState<string>('slot-tooltip');

  // Funktion zur Überprüfung der Öffnungszeiten
  const isSlotWithinOpeningHours = useCallback((date: Date, hour: number, minute: number = 0) => {
    const dayOfWeek = (date.getDay() + 6) % 7; // Montag = 0
    const dayHours = facility.openingHours[dayOfWeek];
    if (dayHours.closed) return false;

    const [openHour, openMinute] = dayHours.start.split(':').map(Number);
    const [closeHour, closeMinute] = dayHours.end.split(':').map(Number);
    const slotTime = setMinutes(setHours(date, hour), minute);

    const openTime = setMinutes(setHours(date, openHour), openMinute);
    const closeTime = setMinutes(setHours(date, closeHour), closeMinute);

    return slotTime >= openTime && slotTime < closeTime;
  }, [facility.openingHours]);

  // Funktion zur Überprüfung blockierter Zeiten
  const getBlockedTime = useCallback((date: Date, hour: number, minute: number = 0) => {
    const slotStart = setMinutes(setHours(date, hour), minute);
    const slotEnd = addMinutes(slotStart, facility.bookingSettings.defaultDuration);

    return facility.blockedTimes?.find((block) => {
      const blockStart = block.start instanceof Date ? block.start : block.start.toDate();
      const blockEnd = block.end instanceof Date ? block.end : block.end.toDate();
      return areIntervalsOverlapping(
        { start: slotStart, end: slotEnd },
        { start: blockStart, end: blockEnd }
      );
    });
  }, [facility.blockedTimes, facility.bookingSettings.defaultDuration]);

  // Funktion zur Überprüfung, ob der Slot buchbar ist
  const isSlotBookable = useCallback((slotStart: Date) => {
    const now = new Date();
    const noticeMinutes = differenceInMinutes(slotStart, now);
    const advanceDays = Math.floor(noticeMinutes / (24 * 60));

    return noticeMinutes >= facility.bookingSettings.minBookingNotice &&
           advanceDays <= facility.bookingSettings.maxAdvanceBooking;
  }, [facility.bookingSettings.minBookingNotice, facility.bookingSettings.maxAdvanceBooking]);

  // Funktion zur Generierung der Buchungsbeschränkungsnachricht
  const getBookingRestrictionMessage = useCallback((slotStart: Date) => {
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
  }, [facility.bookingSettings.minBookingNotice, facility.bookingSettings.maxAdvanceBooking]);

  // Funktion zur Abrufung der Buchungen für einen bestimmten Slot
  const getBookingsForSlot = useCallback((date: Date, hour: number, minute: number = 0) => {
    const slotStart = setMinutes(setHours(date, hour), minute);
    return existingBookings.filter(booking => {
      const bookingStart = booking.startTime instanceof Date ? booking.startTime : booking.startTime.toDate();
      return isSameDay(bookingStart, slotStart) && 
             bookingStart.getHours() === hour &&
             bookingStart.getMinutes() === minute &&
             booking.status !== 'cancelled';
    });
  }, [existingBookings]);

  // Funktion zur Bestimmung der Hintergrundfarbe basierend auf dem Slot-Status
  const getSlotBackgroundColor = useCallback((status: string) => {
    const colorMap: { [key: string]: string } = {
      'geschlossen': 'bg-gray-100 dark:bg-gray-700',
      'blockiert': 'bg-pink-100 hover:bg-pink-200 dark:bg-pink-900 dark:hover:bg-pink-800 cursor-pointer',
      'nichtBuchbar': 'bg-gray-100 dark:bg-gray-700',
      'verfügbar': 'bg-green-100 hover:bg-green-200 dark:bg-green-900 dark:hover:bg-green-800',
      'voll': 'bg-red-100 hover:bg-red-200 dark:bg-red-900 dark:hover:bg-red-800'
    };
    return colorMap[status] || 'bg-gray-100 dark:bg-gray-700';
  }, []);

  // Funktion zur Ermittlung des Slot-Status ohne "teilweiseBelegt"
  const determineSlotStatus = useCallback((date: Date, hour: number, minute: number = 0): string => {
    const slotStart = setMinutes(setHours(date, hour), minute);
    const bookings = getBookingsForSlot(date, hour, minute);
    const blockedTime = getBlockedTime(date, hour, minute);
    const canBook = isSlotBookable(slotStart);

    if (!isSlotWithinOpeningHours(date, hour, minute)) {
      return 'geschlossen';
    }

    if (blockedTime) {
      return 'blockiert';
    }

    if (!canBook) {
      return 'nichtBuchbar';
    }

    if (bookings.length >= facility.capacity) {
      return 'voll';
    }

    // Wenn Buchungen vorhanden sind, aber nicht die Kapazität erreicht ist, gilt der Slot weiterhin als verfügbar
    return 'verfügbar';
  }, [getBookingsForSlot, getBlockedTime, isSlotBookable, isSlotWithinOpeningHours, facility.capacity]);

  // Funktion zur Darstellung des Buchungsstatus
  const renderBookingStatus = useCallback((booking: Booking) => {
    if (booking.status === 'pending') {
      return (
        <div className="flex items-center">
          <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-xs font-medium bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200">
            <Clock className="h-3 w-3 mr-1" />
            Ausstehend
          </span>
          {isManager && (
            <button
              onClick={async (e) => {
                e.stopPropagation();
                await onConfirmBooking(booking);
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
  }, [isManager, onConfirmBooking]);

  // Funktion zur Darstellung eines einzelnen Zeit-Slots
  const renderTimeSlot = useCallback((date: Date, hour: number, minute: number = 0) => {
    const slotStart = setMinutes(setHours(date, hour), minute);
    const bookings = getBookingsForSlot(date, hour, minute);
    const blockedTime = getBlockedTime(date, hour, minute);
    const isSelected = selectedTimeSlot && 
      isSameDay(selectedTimeSlot.start, slotStart) &&
      selectedTimeSlot.start.getHours() === hour &&
      selectedTimeSlot.start.getMinutes() === minute;

    const slotStatus = determineSlotStatus(date, hour, minute);
    const slotClasses = `
      relative border-b border-gray-200 dark:border-gray-700 
      ${view === 'week' ? 'h-16' : 'min-h-[5rem]'}
      ${getSlotBackgroundColor(slotStatus)}
      ${isSelected ? 'ring-2 ring-indigo-500 dark:ring-indigo-400' : ''}
      cursor-pointer
      transition-colors duration-200
    `;

    const handleSlotClick = (e: React.MouseEvent<HTMLDivElement, MouseEvent>) => {
      e.preventDefault();
      if (blockedTime) {
        onBlockedTimeSelect(blockedTime);
      } else if (slotStatus === 'verfügbar') {
        onTimeSlotSelect({ 
          start: slotStart,
          end: addMinutes(slotStart, facility.bookingSettings.defaultDuration)
        });
      }
    };

    const handleTooltip = (content: string) => {
      setTooltipContent(content);
    };

    const renderSlotContent = () => {
      switch(slotStatus) {
        case 'verfügbar':
          return (
            <div
              className="absolute inset-0 flex items-center justify-center"
              data-tooltip-id={tooltipId}
              data-tooltip-content="Verfügbar"
              onMouseEnter={() => handleTooltip('Verfügbar')}
            >
              Verfügbar
            </div>
          );
        case 'voll':
          return (
            <div
              className="absolute inset-0 flex items-center justify-center text-red-600"
              data-tooltip-id={tooltipId}
              data-tooltip-content="Voll"
              onMouseEnter={() => handleTooltip('Voll')}
            >
              Voll
            </div>
          );
        case 'blockiert':
          return (
            <div
              className="absolute inset-0 flex items-center justify-center text-pink-600"
              data-tooltip-id={tooltipId}
              data-tooltip-content="Blockiert"
              onMouseEnter={() => handleTooltip('Blockiert')}
            >
              Blockiert
            </div>
          );
        case 'nichtBuchbar':
          return (
            <div
              className="absolute inset-0 flex items-center justify-center text-gray-500"
              data-tooltip-id={tooltipId}
              data-tooltip-content={getBookingRestrictionMessage(slotStart)}
              onMouseEnter={() => handleTooltip(getBookingRestrictionMessage(slotStart))}
            >
              Nicht buchbar
            </div>
          );
        case 'geschlossen':
          return (
            <div
              className="absolute inset-0 flex items-center justify-center text-gray-500"
              data-tooltip-id={tooltipId}
              data-tooltip-content="Geschlossen"
              onMouseEnter={() => handleTooltip('Geschlossen')}
            >
              Geschlossen
            </div>
          );
        default:
          return null;
      }
    };

    return (
      <div
        key={`${date.toISOString()}-${hour}-${minute}`}
        className={slotClasses}
        onClick={handleSlotClick}
      >
        {view === 'week' ? (
          <div
            className="absolute inset-0 flex items-center justify-center p-1"
            data-tooltip-id={tooltipId}
            data-tooltip-content={`${bookings.length} von ${facility.capacity} belegt`}
            onMouseEnter={() => handleTooltip(`${bookings.length} von ${facility.capacity} belegt`)}
          >
            <div className="text-center">
              {bookings.length} / {facility.capacity}
            </div>
          </div>
        ) : (
          <div className="h-full flex flex-col">
            {renderSlotContent()}
            {bookings.length > 0 && (
              <div className="flex-1 flex flex-col p-2 space-y-1">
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
                        title="Buchung stornieren"
                      >
                        <X className="h-4 w-4 text-gray-600 dark:text-gray-400" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {/* Tooltip */}
        <Tooltip id={tooltipId} place="top" effect="solid" />
      </div>
    );
  }, [
    canCancelBooking,
    determineSlotStatus,
    facility.bookingSettings.defaultDuration,
    facility.capacity,
    getBookingRestrictionMessage,
    getSlotBackgroundColor,
    getBookingsForSlot,
    getBlockedTime,
    isSlotWithinOpeningHours,
    onBlockedTimeSelect,
    onCancelBooking,
    onConfirmBooking,
    onTimeSlotSelect,
    renderBookingStatus,
    selectedTimeSlot,
    view,
    tooltipId
  ]);

  // Funktion zur Generierung der Zeit-Slots basierend auf der Buchungslänge
  const getTimeSlots = useCallback(() => {
    const slots: { hour: number; minute: number }[] = [];
    const duration = facility.bookingSettings.defaultDuration;
    const slotsPerHour = 60 / duration;

    if (60 % duration !== 0) {
      throw new Error('defaultDuration muss 60 ohne Rest teilen');
    }

    for (let hour = 0; hour < 24; hour++) {
      for (let i = 0; i < slotsPerHour; i++) {
        slots.push({
          hour,
          minute: i * duration
        });
      }
    }

    return slots;
  }, [facility.bookingSettings.defaultDuration]);

  // Memoisierung der Zeit-Slots
  const timeSlots = useMemo(() => getTimeSlots(), [getTimeSlots]);

  // Generierung der Wochentage
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(selectedDate, i)), [selectedDate]);

  // Generierung der sichtbaren Slots für die Wochenansicht
  const visibleWeekSlots = useMemo(() => {
    return timeSlots.filter(({ hour, minute }) => 
      days.some(day => isSlotWithinOpeningHours(day, hour, minute))
    );
  }, [days, isSlotWithinOpeningHours, timeSlots]);

  // Funktion zur Darstellung der Tagesansicht
  const renderDayView = useCallback(() => {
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
  }, [isSlotWithinOpeningHours, renderTimeSlot, selectedDate, timeSlots]);

  // Funktion zur Darstellung der Wochenansicht
  const renderWeekView = useCallback(() => {
    return (
      <div className="grid grid-cols-[3rem_repeat(7,1fr)] divide-x divide-gray-200 dark:divide-gray-700">
        <div>
          <div className="h-12 flex items-center justify-center font-medium text-gray-500 dark:text-gray-400 text-xs">
            Uhr
          </div>
          {visibleWeekSlots.map(({ hour, minute }) => (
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
            {timeSlots.map(({ hour, minute }) => 
              renderTimeSlot(day, hour, minute)
            )}
          </div>
        ))}
      </div>
    );
  }, [days, renderTimeSlot, visibleWeekSlots, timeSlots]);

  // Funktion zum Abrufen der nächsten/d vorherigen Woche oder Tag
  const handleDateChange = useCallback((direction: 'next' | 'previous') => {
    if (view === 'week') {
      onDateChange(direction === 'next' ? addWeeks(selectedDate, 1) : addWeeks(selectedDate, -1));
    } else {
      onDateChange(direction === 'next' ? addDays(selectedDate, 1) : addDays(selectedDate, -1));
    }
  }, [view, onDateChange, selectedDate]);

  return (
    <div className="w-full">
      {/* Header mit Navigation */}
      <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700">
        <div className="flex items-center space-x-2">
          <button
            onClick={() => handleDateChange('previous')}
            className="p-1 rounded-full hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300"
            title={view === 'week' ? 'Vorherige Woche' : 'Vorheriger Tag'}
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            onClick={() => handleDateChange('next')}
            className="p-1 rounded-full hover:bg-gray-100 dark:hover:bg-gray-700 text-gray-600 dark:text-gray-300"
            title={view === 'week' ? 'Nächste Woche' : 'Nächster Tag'}
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Kalenderansicht */}
      <div className="w-full overflow-x-auto">
        {view === 'week' ? renderWeekView() : renderDayView()}
      </div>

      {/* Tooltip-Komponente */}
      <Tooltip id={tooltipId} />
    </div>
  );
};
