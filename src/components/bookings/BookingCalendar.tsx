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
import {
  X,
  ChevronLeft,
  ChevronRight,
  Clock,
  AlertCircle,
  CheckCircle,
  List,
} from 'lucide-react';
import { WaitlistModal } from './WaitlistModal'; // Import the WaitlistModal component
import { createNotification } from '../../lib/notifications'; // Import the notification function
import { db } from '../../lib/firebase'; // Firebase Firestore instance
import {
  collection,
  doc,
  updateDoc,
  arrayUnion,
  arrayRemove,
  onSnapshot,
} from 'firebase/firestore';
import { useAuth } from '../../contexts/AuthContext';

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
}) => {
  const { user } = useAuth();
  const [waitlistModalOpen, setWaitlistModalOpen] = useState(false);
  const [selectedSlotForWaitlist, setSelectedSlotForWaitlist] = useState<
    { date: Date; hour: number; minute: number }
  >();
  const [waitlistEntries, setWaitlistEntries] = useState<any[]>([]);

  // Function to check if a slot is within opening hours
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

  // Function to get blocked times
  const getBlockedTime = (
    date: Date,
    hour: number,
    minute: number = 0
  ) => {
    const slotStart = setMinutes(setHours(date, hour), minute);
    const slotEnd = addMinutes(
      slotStart,
      facility.bookingSettings.defaultDuration
    );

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

  // Function to check if a slot is available
  const isSlotAvailable = (
    date: Date,
    hour: number,
    minute: number = 0
  ) => {
    const slotStart = setMinutes(setHours(date, hour), minute);
    const slotEnd = addMinutes(
      slotStart,
      facility.bookingSettings.defaultDuration
    );

    if (!isSlotWithinOpeningHours(date, hour, minute)) return false;
    if (getBlockedTime(date, hour, minute)) return false;

    const bookingsInSlot = getBookingsForSlot(date, hour, minute);
    return bookingsInSlot.length < facility.capacity;
  };

  // Function to check if a slot is bookable based on booking settings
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

  // Function to get booking restriction messages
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

  // Function to get bookings and waitlist entries for a slot
  const getBookingsForSlot = (
    date: Date,
    hour: number,
    minute: number = 0
  ) => {
    const slotStart = setMinutes(setHours(date, hour), minute);
    const slotBookings = existingBookings.filter((booking) => {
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

    // Retrieve waitlist entries for this slot
    const slotWaitlist = waitlistEntries.filter((entry) => {
      const entryDate = new Date(entry.date);
      return (
        isSameDay(entryDate, slotStart) &&
        entryDate.getHours() === hour &&
        entryDate.getMinutes() === minute
      );
    });

    return { bookings: slotBookings, waitlist: slotWaitlist };
  };

  // Function to get the background color of a slot based on its status
  const getSlotBackgroundColor = (
    date: Date,
    hour: number,
    minute: number = 0
  ) => {
    if (!isSlotWithinOpeningHours(date, hour, minute)) {
      return 'bg-gray-100 dark:bg-gray-700';
    }

    const { bookings } = getBookingsForSlot(date, hour, minute);
    const isOpen = isSlotAvailable(date, hour, minute);
    const isBlocked = getBlockedTime(date, hour, minute);
    const canBook = isSlotBookable(setMinutes(setHours(date, hour), minute));

    if (isBlocked) {
      return 'bg-pink-100 hover:bg-pink-200 dark:bg-pink-900 dark:hover:bg-pink-800 cursor-pointer';
    }

    if (!canBook || !isOpen) {
      return 'bg-gray-100 dark:bg-gray-700';
    }

    if (bookings.length === 0) {
      return 'bg-green-100 hover:bg-green-200 dark:bg-green-900 dark:hover:bg-green-800';
    }

    if (bookings.length === facility.capacity) {
      return 'bg-red-100 dark:bg-red-900';
    }

    return 'bg-yellow-100 hover:bg-yellow-200 dark:bg-yellow-900 dark:hover:bg-yellow-800';
  };

  // Function to render booking status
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

  // Function to render a time slot
  const renderTimeSlot = (
    date: Date,
    hour: number,
    minute: number = 0
  ) => {
    const slotStart = setMinutes(setHours(date, hour), minute);
    const { bookings, waitlist } = getBookingsForSlot(date, hour, minute);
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
                end: addMinutes(
                  slotStart,
                  facility.bookingSettings.defaultDuration
                ),
              }
        );
      }
    };

    const slotClasses = `
      relative border-b border-gray-200 dark:border-gray-700 
      ${view === 'week' ? 'h-16' : 'min-h-[5rem]'}
      ${getSlotBackgroundColor(date, hour, minute)}
      ${isSelected ? 'ring-2 ring-indigo-500 dark:ring-indigo-400' : ''}
      ${(isOpen && canBook) || blockedTime ? 'cursor-pointer' : 'cursor-not-allowed'}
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

      if (bookings.length === facility.capacity) {
        return (
          <div className="font-medium text-gray-700 dark:text-gray-200">
            Voll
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

    // Function to handle adding to waitlist
    const handleAddToWaitlist = () => {
      setSelectedSlotForWaitlist({ date, hour, minute });
      setWaitlistModalOpen(true);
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
                  {/* Display waitlist entries */}
                  {waitlist.length > 0 && (
                    <div className="mt-2">
                      {waitlist.map((entry, index) => (
                        <div
                          key={entry.id}
                          className="flex items-center justify-between bg-gray-50 dark:bg-gray-700/50 rounded px-2 py-1"
                        >
                          <div className="flex flex-col min-w-0 flex-1">
                            <div className="flex items-center justify-center space-x-1">
                              <List className="h-4 w-4 text-gray-500 dark:text-gray-400" />
                              <span className="font-medium text-sm truncate dark:text-gray-200">
                                {entry.horseName} (Position {index + 1})
                              </span>
                            </div>
                            <span className="text-xs text-center text-gray-600 dark:text-gray-400 truncate">
                              {entry.userDisplayName}
                            </span>
                          </div>
                          {/* Allow users to remove their own waitlist entries */}
                          {user && entry.userId === user.uid && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                removeFromWaitlist(entry);
                              }}
                              className="ml-2 p-1.5 rounded-full hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                            >
                              <X className="h-4 w-4 text-gray-600 dark:text-gray-400" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                {/* Show "+ Warteliste" button if slot is full */}
                {bookings.length === facility.capacity && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleAddToWaitlist();
                    }}
                    className="mt-2 w-full inline-flex items-center justify-center px-2 py-1 border border-transparent text-xs font-medium rounded-md text-indigo-700 bg-indigo-100 hover:bg-indigo-200 dark:bg-indigo-900 dark:hover:bg-indigo-800 dark:text-indigo-200"
                  >
                    + Warteliste
                  </button>
                )}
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

  // Function to get all time slots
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

  // Render day view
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
              {format(
                setMinutes(setHours(new Date(), hour), minute),
                'HH:mm'
              )}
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

  // Render week view
  const renderWeekView = () => {
    const days = Array.from({ length: 7 }, (_, i) =>
      addDays(selectedDate, i)
    );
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
              {format(
                setMinutes(setHours(new Date(), hour), minute),
                'HH:mm'
              )}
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

  // Function to add a horse to the waitlist
  const addToWaitlist = async (horseId: string, horseName: string) => {
    if (!selectedSlotForWaitlist || !user) return;

    const { date, hour, minute } = selectedSlotForWaitlist;
    const slotStart = setMinutes(setHours(date, hour), minute);

    const waitlistEntry = {
      id: `${user.uid}-${horseId}-${slotStart.toISOString()}`,
      userId: user.uid,
      userDisplayName: user.displayName,
      horseId,
      horseName,
      date: slotStart.toISOString(),
      createdAt: new Date().toISOString(),
    };

    try {
      const waitlistRef = collection(db, 'waitlists');
      await updateDoc(doc(waitlistRef, facility.id), {
        entries: arrayUnion(waitlistEntry),
      });
      setWaitlistModalOpen(false);
    } catch (error) {
      console.error('Error adding to waitlist:', error);
    }
  };

  // Function to remove a horse from the waitlist
  const removeFromWaitlist = async (entry: any) => {
    try {
      const waitlistRef = collection(db, 'waitlists');
      await updateDoc(doc(waitlistRef, facility.id), {
        entries: arrayRemove(entry),
      });
    } catch (error) {
      console.error('Error removing from waitlist:', error);
    }
  };

  // Listen for changes in the waitlist
  useEffect(() => {
    const waitlistRef = doc(db, 'waitlists', facility.id);
    const unsubscribe = onSnapshot(waitlistRef, (doc) => {
      const data = doc.data();
      setWaitlistEntries(data?.entries || []);
    });

    return () => unsubscribe();
  }, [facility.id]);

  return (
    <div className="w-full">
      {/* Waitlist Modal */}
      {waitlistModalOpen && (
        <WaitlistModal
          isOpen={waitlistModalOpen}
          onClose={() => setWaitlistModalOpen(false)}
          onAddToWaitlist={addToWaitlist}
        />
      )}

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
