// BookingCalendar.tsx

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
  Plus,
  List,
} from 'lucide-react';
import { db } from '../../lib/firebase';
import {
  doc,
  getDoc,
  updateDoc,
  deleteDoc,
  setDoc,
  collection,
  addDoc,
} from 'firebase/firestore';
import { createNotification } from '../../utils/notifications';
import { WaitlistModal } from './WaitlistModal';
import { useAuth } from '../../contexts/AuthContext';

interface BookingCalendarProps {
  selectedDate: Date;
  onDateChange: (date: Date) => void;
  facility: any;
  existingBookings: any[];
  onTimeSlotSelect: (slot: { start: Date; end: Date } | null) => void;
  selectedTimeSlot: { start: Date; end: Date } | null;
  view: 'day' | 'week';
  isManager: boolean;
  canCancelBooking: (booking: any) => boolean;
}

const normalizeDate = (date: Date): Date => {
  const normalized = new Date(date);
  normalized.setSeconds(0, 0);
  return normalized;
};

export const BookingCalendar: React.FC<BookingCalendarProps> = ({
  selectedDate,
  onDateChange,
  facility,
  existingBookings,
  onTimeSlotSelect,
  selectedTimeSlot,
  view,
  isManager,
  canCancelBooking,
}) => {
  const [isAddingToWaitlist, setIsAddingToWaitlist] = useState(false);
  const [waitlistError, setWaitlistError] = useState<string | null>(null);
  const [isWaitlistModalOpen, setIsWaitlistModalOpen] = useState(false);
  const [waitlistSlotStart, setWaitlistSlotStart] = useState<Date | null>(null);
  const [slotBookings, setSlotBookings] = useState<any[]>([]);
  const { user } = useAuth();
  const [horsesById, setHorsesById] = useState<{ [key: string]: any }>({});

  // Funktion zum Abrufen und Cachen von Pferdedaten
  const fetchHorseData = async (horseId: string) => {
    if (horsesById[horseId]) return; // Bereits geladen
    try {
      const horseDocRef = doc(db, 'horses', horseId);
      const horseDoc = await getDoc(horseDocRef);
      if (horseDoc.exists()) {
        setHorsesById((prev) => ({
          ...prev,
          [horseId]: { id: horseId, ...horseDoc.data() },
        }));
      }
    } catch (error) {
      console.error('Fehler beim Laden des Pferdes:', error);
    }
  };

  // Überprüfen, ob der Slot innerhalb der Öffnungszeiten liegt
  const isSlotWithinOpeningHours = (
    date: Date,
    hour: number,
    minute = 0
  ) => {
    const dayOfWeek = (date.getDay() + 6) % 7; // Montag = 0, Sonntag = 6
    const dayHours = facility.openingHours[dayOfWeek];

    if (dayHours.closed) return false;

    const [openHour] = dayHours.start.split(':').map(Number);
    const [closeHour] = dayHours.end.split(':').map(Number);
    return hour >= openHour && hour < closeHour;
  };

  // Überprüfen, ob der Slot blockiert ist
  const getBlockedTime = (date: Date, hour: number, minute = 0) => {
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

  // Überprüfen, ob der Slot verfügbar ist
  const isSlotAvailable = (date: Date, hour: number, minute = 0) => {
    if (!isSlotWithinOpeningHours(date, hour, minute)) return false;
    if (getBlockedTime(date, hour, minute)) return false;

    const bookingsInSlot = getBookingsForSlot(date, hour, minute);
    return bookingsInSlot.length < facility.capacity;
  };

  // Überprüfen, ob der Slot buchbar ist
  const isSlotBookable = (slotStart: Date) => {
    const now = new Date();
    const noticeMinutes = differenceInMinutes(slotStart, now);
    const advanceDays = Math.floor(noticeMinutes / (24 * 60));

    return (
      noticeMinutes >= facility.bookingSettings.minBookingNotice &&
      advanceDays <= facility.bookingSettings.maxAdvanceBooking
    );
  };

  // Nachricht für Buchungsbeschränkungen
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

  // Buchungen für einen bestimmten Slot abrufen
  const getBookingsForSlot = (date: Date, hour: number, minute = 0) => {
    const slotStart = normalizeDate(setMinutes(setHours(date, hour), minute));
    return existingBookings.filter((booking) => {
      const bookingStart = normalizeDate(
        booking.startTime instanceof Date
          ? booking.startTime
          : booking.startTime.toDate()
      );
      return (
        isSameDay(bookingStart, slotStart) &&
        bookingStart.getHours() === hour &&
        bookingStart.getMinutes() === minute
      );
    });
  };

  // Hintergrundfarbe für den Slot bestimmen
  const getSlotBackgroundColor = (
    date: Date,
    hour: number,
    minute = 0
  ) => {
    const slotStart = setMinutes(setHours(date, hour), minute);
    const bookings = getBookingsForSlot(date, hour, minute);
    const isOpen = isSlotAvailable(date, hour, minute);
    const blockedTime = getBlockedTime(date, hour, minute);
    const canBook = isSlotBookable(slotStart);

    if (!isSlotWithinOpeningHours(date, hour, minute)) {
      return 'bg-gray-100 dark:bg-gray-700';
    }

    if (blockedTime) {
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

  // Pferd zur Warteliste hinzufügen
  const handleAddToWaitlist = async (slotStart: Date, horseId: string) => {
    setIsAddingToWaitlist(true);
    setWaitlistError(null);

    if (!horseId) {
      setWaitlistError('Kein Pferd ausgewählt.');
      setIsAddingToWaitlist(false);
      return;
    }

    try {
      const normalizedSlotStart = normalizeDate(slotStart);
      let existingBooking = existingBookings.find((booking) => {
        const bookingStart = normalizeDate(
          booking.startTime instanceof Date
            ? booking.startTime
            : booking.startTime.toDate()
        );
        return (
          isSameDay(bookingStart, normalizedSlotStart) &&
          bookingStart.getHours() === normalizedSlotStart.getHours() &&
          bookingStart.getMinutes() === normalizedSlotStart.getMinutes()
        );
      });

      if (!existingBooking || !existingBooking.id) {
        // Neue Buchung erstellen, um die Warteliste zu verwalten
        const newBookingRef = await addDoc(collection(db, 'bookings'), {
          startTime: normalizedSlotStart,
          endTime: addMinutes(
            normalizedSlotStart,
            facility.bookingSettings.defaultDuration
          ),
          facilityId: facility.id,
          waitlist: [horseId],
        });
        existingBooking = { id: newBookingRef.id, waitlist: [horseId] };
      } else {
        const bookingRef = doc(db, 'bookings', existingBooking.id);
        const bookingDoc = await getDoc(bookingRef);

        if (!bookingDoc.exists()) {
          setWaitlistError('Buchung wurde nicht gefunden.');
          return;
        }

        const bookingData = bookingDoc.data();
        const currentWaitlist = Array.isArray(bookingData.waitlist)
          ? bookingData.waitlist
          : [];

        if (currentWaitlist.includes(horseId)) {
          setWaitlistError('Dieses Pferd ist bereits auf der Warteliste.');
          return;
        }

        if (currentWaitlist.length >= 1) {
          setWaitlistError('Die Warteliste ist bereits voll.');
          return;
        }

        // Zur Warteliste hinzufügen
        const updatedWaitlist = [...currentWaitlist, horseId];
        await updateDoc(bookingRef, {
          waitlist: updatedWaitlist,
        });

        // Lokale Buchung aktualisieren
        existingBooking.waitlist = updatedWaitlist;
      }

      // Pferdedaten abrufen
      await fetchHorseData(horseId);

      setWaitlistError(null);
    } catch (error) {
      console.error('Fehler beim Hinzufügen zur Warteliste:', error);
      setWaitlistError('Fehler beim Hinzufügen zur Warteliste.');
    } finally {
      setIsAddingToWaitlist(false);
    }
  };

  // Buchung stornieren
  const handleCancelBooking = async (booking: any) => {
    try {
      // Buchung löschen
      const bookingRef = doc(db, 'bookings', booking.id);
      await deleteDoc(bookingRef);

      // Wenn eine Warteliste vorhanden ist
      if (booking.waitlist && booking.waitlist.length > 0) {
        const nextHorseId = booking.waitlist[0];
        const updatedWaitlist = booking.waitlist.slice(1);

        // Pferdedaten abrufen
        await fetchHorseData(nextHorseId);

        // Neue Buchung für das Pferd auf der Warteliste erstellen
        const newBooking = {
          ...booking,
          horseId: nextHorseId,
          horseName: horsesById[nextHorseId]?.name || 'Pferd',
          userId: horsesById[nextHorseId]?.owner?.id || booking.userId,
          userDisplayName:
            horsesById[nextHorseId]?.owner?.displayName ||
            booking.userDisplayName,
          status: 'confirmed',
          waitlist: updatedWaitlist,
        };

        // Neue Buchung speichern
        const newBookingRef = doc(db, 'bookings', booking.id);
        await setDoc(newBookingRef, newBooking);

        // Benutzer benachrichtigen
        await createNotification({
          recipientId: newBooking.userId,
          priority: 'high',
          metadata: {
            type: 'BOOKING_CONFIRMED_FROM_WAITLIST',
            bookingId: newBooking.id,
            facilityName: facility.name,
            horseName: newBooking.horseName,
            startTime: newBooking.startTime,
          },
        });
      } else {
        // Keine Warteliste vorhanden, Slot wird frei
      }

      // Buchungen neu laden oder Zustand aktualisieren
      // Implementieren Sie ggf. eine Funktion zum Neuladen der Buchungen
    } catch (error) {
      console.error('Fehler beim Stornieren der Buchung:', error);
      // Fehlerbehandlung und Benutzerbenachrichtigung
    }
  };

  // Pferd von der Warteliste entfernen
  const handleRemoveFromWaitlist = async (
    bookingId: string,
    horseId: string
  ) => {
    try {
      const bookingRef = doc(db, 'bookings', bookingId);
      const bookingDoc = await getDoc(bookingRef);

      if (!bookingDoc.exists()) {
        console.error('Buchung nicht gefunden.');
        return;
      }

      const bookingData = bookingDoc.data();
      const currentWaitlist = Array.isArray(bookingData.waitlist)
        ? bookingData.waitlist
        : [];

      const updatedWaitlist = currentWaitlist.filter((id) => id !== horseId);

      await updateDoc(bookingRef, {
        waitlist: updatedWaitlist,
      });

      // Lokale Anzeige aktualisieren
      setSlotBookings((prev) =>
        prev.map((booking) =>
          booking.id === bookingId
            ? { ...booking, waitlist: updatedWaitlist }
            : booking
        )
      );
    } catch (error) {
      console.error('Fehler beim Entfernen von der Warteliste:', error);
    }
  };

  // Buchungsstatus rendern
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
                // Implementieren Sie die Funktion zur Bestätigung der Buchung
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

  // Zeitslot rendern
  const renderTimeSlot = (date: Date, hour: number, minute = 0) => {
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

    // Pferd auf der Warteliste ermitteln
    let waitlistHorseId = null;
    if (bookings.length > 0) {
      const booking = bookings[0]; // Annahme: Ein Booking pro Slot
      if (booking.waitlist && booking.waitlist.length > 0) {
        waitlistHorseId = booking.waitlist[0];
      }
    }

    // Pferdedaten abrufen, falls erforderlich
    useEffect(() => {
      if (waitlistHorseId && !horsesById[waitlistHorseId]) {
        fetchHorseData(waitlistHorseId);
      }
    }, [waitlistHorseId]);

    const waitlistHorseName = waitlistHorseId
      ? horsesById[waitlistHorseId]?.name || 'Pferd'
      : null;

    const handleSlotClick = () => {
      if (blockedTime) {
        // Handle blocked time click if necessary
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
          <div className="font-medium text-gray-500 dark:text-gray-400">-</div>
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
          <div className="font-medium text-gray-700 dark:text-gray-200">
            Voll
          </div>
        );
      }

      const availableSlots = facility.capacity - bookings.length;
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
        title={!canBook ? restrictionMessage : undefined}
      >
        <div className="p-2">
          <div className="text-center mb-2">{getSlotContent()}</div>
          <div>
            <div className="space-y-1">
              {bookings.map((booking, index) => {
                const isLastBooking = index === bookings.length - 1;
                return (
                  <div
                    key={booking.id}
                    className="flex items-center justify-between bg-white/50 dark:bg-gray-800/50 rounded px-2 py-1"
                  >
                    {/* Buchungsdetails */}
                    <div className="flex flex-col min-w-0 flex-1">
                      <div className="flex items-center space-x-1">
                        <span className="font-medium text-sm truncate dark:text-gray-200">
                          {booking.horseName}
                        </span>
                        {renderBookingStatus(booking)}
                      </div>
                      <span className="text-xs text-gray-600 dark:text-gray-400 truncate">
                        {booking.userDisplayName}
                      </span>
                    </div>
                    <div className="flex items-center space-x-1">
                      {canCancelBooking(booking) && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleCancelBooking(booking);
                          }}
                          className="ml-2 p-1.5 rounded-full hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                        >
                          <X className="h-4 w-4 text-gray-600 dark:text-gray-400" />
                        </button>
                      )}
                      {isLastBooking && (
                        <>
                          {waitlistHorseId ? (
                            // Anzeige des wartenden Pferdes rechts neben der letzten Buchung
                            <div className="ml-2 flex items-center px-2 py-1 bg-white/50 dark:bg-gray-800/50 rounded">
                              <List className="h-4 w-4 text-gray-600 dark:text-gray-400" />
                              <span className="ml-1 font-medium text-sm truncate dark:text-gray-200">
                                {waitlistHorseName}
                              </span>
                              {/* Optional: Stornieren-Button für Wartelistenpferd */}
                              {user?.id ===
                                horsesById[waitlistHorseId]?.owner?.id && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleRemoveFromWaitlist(
                                      booking.id,
                                      waitlistHorseId
                                    );
                                  }}
                                  className="ml-2 p-1.5 rounded-full hover:bg-gray-200 dark:hover:bg-gray-600 transition-colors"
                                >
                                  <X className="h-4 w-4 text-gray-600 dark:text-gray-400" />
                                </button>
                              )}
                            </div>
                          ) : bookings.length >= facility.capacity ? (
                            // "+ Warteliste" Button rechts neben der letzten Buchung
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setWaitlistSlotStart(slotStart);
                                const slotBookings = getBookingsForSlot(
                                  date,
                                  hour,
                                  minute
                                );
                                setSlotBookings(slotBookings);
                                setIsWaitlistModalOpen(true);
                              }}
                              className="ml-2 flex items-center px-2 py-1 bg-blue-500 text-white rounded hover:bg-blue-600 transition-colors"
                              title="Zur Warteliste hinzufügen"
                            >
                              <Plus className="h-4 w-4" />
                              <span className="hidden sm:block">Warteliste</span>
                            </button>
                          ) : null}
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            {waitlistError && (
              <div className="text-red-500 text-xs mt-1">{waitlistError}</div>
            )}
          </div>
        </div>
      );
    };

  // Zeitslots generieren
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

  // Tagesansicht rendern
  const renderDayView = () => {
    const timeSlots = getTimeSlots();
    const visibleSlots = timeSlots.filter(({ hour, minute }) =>
      isSlotWithinOpeningHours(selectedDate, hour, minute)
    );

    return (
      <div className="grid grid-cols-[3rem_1fr] divide-x divide-gray-200 dark:divide-gray-700">
        {/* Uhrzeitspalte */}
        <div className="flex flex-col">
          <div className="h-12 flex items-center justify-center font-medium text-gray-500 dark:text-gray-400 text-xs">
            Uhr
          </div>
          {visibleSlots.map(({ hour, minute }) => (
            <div
              key={`time-${hour}-${minute}`}
              className="flex items-center justify-center text-gray-500 dark:text-gray-400 text-xs border-b border-gray-200 dark:border-gray-700"
            >
              {format(setMinutes(setHours(new Date(), hour), minute), 'HH:mm')}
            </div>
          ))}
        </div>
        {/* Slot-Spalte */}
        <div className="flex flex-col">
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
          {visibleSlots.map(({ hour, minute }) => (
            <div
              key={`slot-${hour}-${minute}`}
              className="border-b border-gray-200 dark:border-gray-700"
            >
              {renderTimeSlot(selectedDate, hour, minute)}
            </div>
          ))}
        </div>
      </div>
    );
  };

  // Wochenansicht rendern
  const renderWeekView = () => {
    const days = Array.from({ length: 7 }, (_, i) => addDays(selectedDate, i));
    const timeSlots = getTimeSlots();
    const visibleSlots = timeSlots.filter(({ hour, minute }) =>
      days.some((day) => isSlotWithinOpeningHours(day, hour, minute))
    );

    return (
      <div className="grid grid-cols-[3rem_repeat(7,1fr)] divide-x divide-gray-200 dark:divide-gray-700">
        {/* Uhrzeitspalte */}
        <div className="flex flex-col">
          <div className="h-12 flex items-center justify-center font-medium text-gray-500 dark:text-gray-400 text-xs">
            Uhr
          </div>
          {visibleSlots.map(({ hour, minute }) => (
            <div
              key={`time-${hour}-${minute}`}
              className="flex items-center justify-center text-gray-500 dark:text-gray-400 text-xs border-b border-gray-200 dark:border-gray-700"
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
            {visibleSlots.map(({ hour, minute }) => (
              <div
                key={`slot-${day.toISOString()}-${hour}-${minute}`}
                className="border-b border-gray-200 dark:border-gray-700"
              >
                {renderTimeSlot(day, hour, minute)}
              </div>
            ))}
          </div>
        ))}
      </div>
    );
  };

  // Haupt-Render-Funktion
  return (
    <div className="w-full">
      {/* Navigationsleiste */}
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

      {/* Kalenderansicht */}
      <div className="w-full overflow-x-auto">
        {view === 'week' ? renderWeekView() : renderDayView()}
      </div>

      {/* Wartelisten-Modal */}
      {isWaitlistModalOpen && waitlistSlotStart && (
        <WaitlistModal
          isOpen={isWaitlistModalOpen}
          onClose={() => {
            setIsWaitlistModalOpen(false);
            setWaitlistSlotStart(null);
          }}
          onAddToWaitlist={async (horseId: string) => {
            await handleAddToWaitlist(waitlistSlotStart!, horseId);
          }}
          existingBookings={slotBookings}
          facility={facility}
        />
      )}
    </div>
  );
};
