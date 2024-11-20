import React from 'react';
import { addDays, addWeeks, isSameDay, setHours, setMinutes, isWithinInterval, addMinutes, format, differenceInMinutes } from 'date-fns';
import { de } from 'date-fns/locale';
import { X, ChevronLeft, ChevronRight, Clock, AlertCircle, CheckCircle, Users } from 'lucide-react';

interface BookingStatus {
  status: 'pending' | 'confirmed' | 'cancelled' | 'waitlist' | 'waitlist_promoted';
  waitlistPosition?: number;
}

interface Booking extends BookingStatus {
  id: string;
  facilityId: string;
  horseId: string;
  userId: string;
  startTime: Date;
  endTime: Date;
  horseName: string;
  userDisplayName: string;
  createdAt: Date;
}

interface Facility {
  id: string;
  name: string;
  type: string;
  openingHours: {
    start: string;
    end: string;
    closed: boolean;
  }[];
  blockedTimes: {
    start: Date;
    end: Date;
    reason: string;
    recurring?: boolean;
    recurrenceEnd?: Date;
  }[];
  capacity: number;
  waitlistCapacity: number;
  bookingSettings: {
    defaultDuration: number;
    minBookingNotice: number;
    maxAdvanceBooking: number;
    autoConfirm: boolean;
    enableWaitlist: boolean;
  };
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
  onBlockedTimeSelect: (blockedTime: any) => void;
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
  const isSlotWithinOpeningHours = (date: Date, hour: number, minute: number = 0) => {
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

    return facility.blockedTimes?.find((block) => {
      return isWithinInterval(slotStart, { start: block.start, end: block.end }) ||
             isWithinInterval(slotEnd, { start: block.start, end: block.end });
    });
  };

  const isSlotBookable = (slotStart: Date) => {
    const now = new Date();
    const noticeMinutes = differenceInMinutes(slotStart, now);
    const advanceDays = Math.floor(noticeMinutes / (24 * 60));

    return noticeMinutes >= facility.bookingSettings.minBookingNotice &&
           advanceDays <= facility.bookingSettings.maxAdvanceBooking;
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
    return existingBookings.filter(booking => 
      booking.startTime.getTime() === slotStart.getTime() &&
      booking.status !== 'cancelled'
    );
  };

  const getRegularBookingsCount = (bookings: Booking[]) => {
    return bookings.filter(b => 
      b.status !== 'waitlist' && 
      b.status !== 'cancelled'
    ).length;
  };

  const getWaitlistBookings = (bookings: Booking[]) => {
    return bookings.filter(b => b.status === 'waitlist');
  };

  const getSlotStatus = (date: Date, hour: number, minute: number = 0) => {
    if (!isSlotWithinOpeningHours(date, hour, minute)) {
      return 'closed';
    }
    
    if (getBlockedTime(date, hour, minute)) {
      return 'blocked';
    }
    
    const slotStart = setMinutes(setHours(date, hour), minute);
    if (!isSlotBookable(slotStart)) {
      return 'not_bookable';
    }

    const bookings = getBookingsForSlot(date, hour, minute);
    const regularCount = getRegularBookingsCount(bookings);
    const waitlistBookings = getWaitlistBookings(bookings);

    if (regularCount === 0) {
      return 'available';
    }
    
    if (regularCount < facility.capacity) {
      return 'partially_booked';
    }
    
    if (facility.bookingSettings.enableWaitlist && 
        waitlistBookings.length < facility.waitlistCapacity) {
      return 'waitlist_available';
    }
    
    return 'fully_booked';
  };

  const getSlotBackgroundColor = (status: string) => {
    switch (status) {
      case 'available':
        return 'bg-green-100 hover:bg-green-200 dark:bg-green-900 dark:hover:bg-green-800';
      case 'partially_booked':
        return 'bg-yellow-100 hover:bg-yellow-200 dark:bg-yellow-900 dark:hover:bg-yellow-800';
      case 'waitlist_available':
        return 'bg-orange-100 hover:bg-orange-200 dark:bg-orange-900 dark:hover:bg-orange-800';
      case 'fully_booked':
        return 'bg-red-100 dark:bg-red-900';
      case 'blocked':
        return 'bg-pink-100 hover:bg-pink-200 dark:bg-pink-900 dark:hover:bg-pink-800 cursor-pointer';
      case 'closed':
      case 'not_bookable':
        return 'bg-gray-100 dark:bg-gray-700';
      default:
        return 'bg-gray-100 dark:bg-gray-700';
    }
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
            >
              <CheckCircle className="h-4 w-4" />
            </button>
          )}
        </div>
      );
    }
    
    if (booking.status === 'waitlist') {
      return (
        <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-xs font-medium bg-orange-100 text-orange-800 dark:bg-orange-900 dark:text-orange-200">
          <Users className="h-3 w-3 mr-1" />
          Warteliste #{booking.waitlistPosition}
        </span>
      );
    }

    return null;
  };

  const renderTimeSlot = (date: Date, hour: number, minute: number = 0) => {
    const slotStart = setMinutes(setHours(date, hour), minute);
    const bookings = getBookingsForSlot(date, hour, minute);
    const status = getSlotStatus(date, hour, minute);
    const blockedTime = getBlockedTime(date, hour, minute);
    const regularCount = getRegularBookingsCount(bookings);
    const waitlistBookings = getWaitlistBookings(bookings);
    
    const isSelected = selectedTimeSlot && 
      isSameDay(selectedTimeSlot.start, slotStart) &&
      selectedTimeSlot.start.getHours() === hour &&
      selectedTimeSlot.start.getMinutes() === minute;

    const handleSlotClick = () => {
      if (blockedTime) {
        onBlockedTimeSelect(blockedTime);
      } else if (status !== 'fully_booked' && status !== 'closed' && status !== 'not_bookable') {
        onTimeSlotSelect(isSelected ? null : { 
          start: slotStart,
          end: addMinutes(slotStart, facility.bookingSettings.defaultDuration)
        });
      }
    };

    const slotClasses = `
      relative border-b border-gray-200 dark:border-gray-700 
      ${view === 'week' ? 'h-16' : 'min-h-[5rem]'}
      ${getSlotBackgroundColor(status)}
      ${isSelected ? 'ring-2 ring-indigo-500 dark:ring-indigo-400' : ''}
      ${status !== 'fully_booked' && status !== 'closed' && status !== 'not_bookable' ? 'cursor-pointer' : 'cursor-not-allowed'}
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

      if (status === 'closed') {
        return (
          <div className="font-medium text-gray-500 dark:text-gray-400">
            Geschlossen
          </div>
        );
      }

      if (status === 'not_bookable') {
        return (
          <div className="flex items-center justify-center">
            <AlertCircle className="h-4 w-4 text-gray-400 dark:text-gray-500 mr-1" />
            <div className="font-medium text-gray-500 dark:text-gray-400 text-xs">
              {getBookingRestrictionMessage(slotStart)}
            </div>
          </div>
        );
      }

      if (status === 'fully_booked') {
        return (
          <div className="font-medium text-gray-700 dark:text-gray-200">
            Ausgebucht
          </div>
        );
      }

      if (status === 'waitlist_available') {
        return (
          <div>
            <div className="font-medium text-gray-700 dark:text-gray-200">
              Ausgebucht
            </div>
            <div className="text-sm text-orange-800 dark:text-orange-200">
              Warteliste: {waitlistBookings.length}/{facility.waitlistCapacity}
            </div>
          </div>
        );
      }

      const availableSlots = facility.capacity - regularCount;
      return (
        <div className="font-medium text-gray-700 dark:text-gray-200">
          {availableSlots} {availableSlots === 1 ? 'Platz' : 'Plätze'} frei
        </div>
      );
    };

    return (
      <div
        key={`${date.toISOString()}-${hour}-${minute}`}
        className={slotClasses}
        onClick={handleSlotClick}
      >

    {view === 'week' ? (
          <div className="absolute inset-0 flex items-center justify-center p-1">
            <div className="text-center">
              {getSlotContent()}
            </div>
          </div>
        ) : (
          <div className="h-full flex flex-col">
            {bookings.length > 0 ? (
              <div className="flex-1 flex flex-col p-2">
                <div className="text-center mb-2">
                  {getSlotContent()}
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
          minute: i * duration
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
      days.some(day => isSlotWithinOpeningHours(day, hour, minute))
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
