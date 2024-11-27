import React, { useState, useEffect } from 'react';
import { collection, query, onSnapshot, addDoc, deleteDoc, doc, getDoc, updateDoc, Timestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { useUserRole } from '../../hooks/useUserRole';
import { useHorseAccess } from '../../hooks/useHorseAccess';
import { validateBooking } from '../../utils/bookingValidation';
import { createNotification } from '../../utils/notifications';
import { BookingCalendar } from './BookingCalendar';
import { BookingModal } from './BookingModal';
import { ErrorModal } from '../common/ErrorModal';
import { BlockedTimeModal } from './BlockedTimeModal';
import { ChevronLeft, Calendar, CalendarDays } from 'lucide-react';

interface BookingCalendarViewProps {
  facilityId: string;
  onBack: () => void;
}

export const BookingCalendarView: React.FC<BookingCalendarViewProps> = ({
  facilityId,
  onBack
}) => {
  const { user } = useAuth();
  const { isManager } = useUserRole();
  const { canManageHorse } = useHorseAccess();
  const [facility, setFacility] = useState<any>(null);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [selectedTimeSlot, setSelectedTimeSlot] = useState<{ start: Date; end: Date } | null>(null);
  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
  const [error, setError] = useState<{ title: string; message: string } | null>(null);
  const [bookings, setBookings] = useState<any[]>([]);
  const [view, setView] = useState<'day' | 'week'>('day');
  const [isMobile, setIsMobile] = useState(false);
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);
  const [selectedSlotBookings, setSelectedSlotBookings] = useState<any[]>([]);

  // Handle window resize
  useEffect(() => {
    const handleResize = () => {
      const width = window.innerWidth;
      setIsMobile(width < 768);
      setWindowWidth(width);
    };

    window.addEventListener('resize', handleResize);
    handleResize(); // Initial check
    
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Handle view changes based on window width
  useEffect(() => {
    if (windowWidth < 768 && view === 'week') {
      setView('day');
    }
  }, [windowWidth]);

  useEffect(() => {
    const unsubscribe = onSnapshot(
      query(collection(db, 'bookings')),
      async (snapshot) => {
        const bookingsData = await Promise.all(
          snapshot.docs
            .filter(doc => doc.data().facilityId === facilityId)
            .map(async docSnapshot => {
              const bookingData = docSnapshot.data();
              const horseDoc = await getDoc(doc(db, 'horses', bookingData.horseId));
              const horseData = horseDoc.data();
              const userDoc = await getDoc(doc(db, 'users', bookingData.userId));
              const userData = userDoc.data();

              return {
                id: docSnapshot.id,
                ...bookingData,
                startTime: bookingData.startTime.toDate(),
                endTime: bookingData.endTime.toDate(),
                horseName: horseData?.name || 'Unbekanntes Pferd',
                userDisplayName: userData?.name || userData?.email || 'Unbekannter Benutzer',
                horseId: bookingData.horseId,
                userId: bookingData.userId,
                horseOwnerId: horseData?.owner?.id,
                status: bookingData.status || 'pending'
              };
            })
        );
        setBookings(bookingsData);

        // Update selected slot bookings if modal is open
        if (selectedTimeSlot) {
          const slotBookings = bookingsData.filter(booking => {
            const bookingHour = booking.startTime.getHours();
            const bookingMinute = booking.startTime.getMinutes();
            const slotHour = selectedTimeSlot.start.getHours();
            const slotMinute = selectedTimeSlot.start.getMinutes();
            
            return bookingHour === slotHour && 
                   bookingMinute === slotMinute && 
                   booking.startTime.toDateString() === selectedTimeSlot.start.toDateString();
          });
          setSelectedSlotBookings(slotBookings);
        }
      }
    );

    return () => unsubscribe();
  }, [facilityId, selectedTimeSlot]);

  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, 'facilities', facilityId),
      (snapshot) => {
        if (snapshot.exists()) {
          const facilityData = snapshot.data();
          setFacility({
            id: facilityId,
            ...facilityData,
            blockedTimes: facilityData.blockedTimes?.map((block: any) => ({
              ...block,
              start: block.start.toDate(),
              end: block.end.toDate(),
              recurrenceEnd: block.recurrenceEnd?.toDate()
            })) || []
          });
        }
      }
    );

    return () => unsubscribe();
  }, [facilityId]);

  const handleBooking = async (horseId: string) => {
    if (!selectedTimeSlot || !facility || !user) return;

    try {
      await validateBooking(
        facilityId,
        horseId,
        selectedTimeSlot.start,
        selectedTimeSlot.end,
        facility.bookingSettings,
        isManager
      );

      const bookingData = {
        facilityId,
        horseId,
        userId: user.uid,
        startTime: Timestamp.fromDate(selectedTimeSlot.start),
        endTime: Timestamp.fromDate(selectedTimeSlot.end),
        createdAt: Timestamp.now(),
        status: facility.bookingSettings.autoConfirm ? 'confirmed' : 'pending'
      };

      const bookingRef = await addDoc(collection(db, 'bookings'), bookingData);
      setSelectedTimeSlot(null);
      setIsBookingModalOpen(false);

      // Send notification after successful booking
      const horseDoc = await getDoc(doc(db, 'horses', horseId));
      const horseData = horseDoc.data();

      // Notify horse owner
      if (horseData?.owner?.id !== user.uid) {
        await createNotification({
          recipientId: horseData?.owner?.id,
          priority: 'high',
          metadata: {
            type: 'BOOKING_CREATED',
            bookingId: bookingRef.id,
            facilityName: facility.name,
            horseName: horseData?.name,
            startTime: selectedTimeSlot.start
          }
        });
      }

      // Notify co-riders
      if (horseData?.coRiders) {
        await Promise.all(
          Object.entries(horseData.coRiders)
            .filter(([_, coRider]: [string, any]) => coRider.status === 'approved')
            .map(([coRiderId]) => 
              createNotification({
                recipientId: coRiderId,
                priority: 'medium',
                metadata: {
                  type: 'BOOKING_CREATED',
                  bookingId: bookingRef.id,
                  facilityName: facility.name,
                  horseName: horseData?.name,
                  startTime: selectedTimeSlot.start
                }
              })
            )
        );
      }

    } catch (error: any) {
      console.error('Error creating booking:', error);
      setError({
        title: 'Fehler bei der Buchung',
        message: error.message || 'Die Buchung konnte nicht erstellt werden.'
      });
    }
  };

  const handleConfirmBooking = async (booking: any) => {
    if (!isManager) return;

    try {
      await updateDoc(doc(db, 'bookings', booking.id), {
        status: 'confirmed'
      });

      await createNotification({
        recipientId: booking.userId,
        priority: 'high',
        metadata: {
          type: 'BOOKING_CONFIRMED',
          bookingId: booking.id,
          facilityName: facility.name,
          horseName: booking.horseName,
          startTime: booking.startTime
        }
      });
    } catch (error: any) {
      console.error('Error confirming booking:', error);
      setError({
        title: 'Fehler bei der Bestätigung',
        message: error.message || 'Die Buchung konnte nicht bestätigt werden.'
      });
    }
  };

const canCancelBooking = async (booking: any) => {
  if (!user) return false;
  if (isManager) return true;
  if (booking.userId === user.uid) return true;

  try {
    const horseDoc = await getDoc(doc(db, 'horses', booking.horseId));
    if (!horseDoc.exists()) return false;
    
    const horseData = horseDoc.data();
    // Prüfe ob der User der Besitzer des Pferdes ist
    if (horseData.owner?.id === user.uid) return true;
    
    return canManageHorse(horseData);
  } catch (error) {
    console.error('Error checking booking permissions:', error);
    return false;
  }
};

  const handleCancelBooking = async (booking: any) => {
    try {
      if (!(await canCancelBooking(booking))) {
        setError({
          title: 'Keine Berechtigung',
          message: 'Sie haben keine Berechtigung, diese Buchung zu stornieren.'
        });
        return;
      }

      await deleteDoc(doc(db, 'bookings', booking.id));

      await createNotification({
        recipientId: booking.userId,
        priority: 'high',
        metadata: {
          type: 'BOOKING_CANCELLED',
          bookingId: booking.id,
          facilityName: facility.name,
          horseName: booking.horseName,
          startTime: booking.startTime
        }
      });
    } catch (error: any) {
      console.error('Error canceling booking:', error);
      setError({
        title: 'Fehler beim Stornieren',
        message: error.message || 'Die Buchung konnte nicht storniert werden.'
      });
    }
  };

  const handleTimeSlotSelect = (slot: { start: Date; end: Date } | null) => {
    setSelectedTimeSlot(slot);
    if (slot) {
      const slotBookings = bookings.filter(booking => {
        const bookingHour = booking.startTime.getHours();
        const bookingMinute = booking.startTime.getMinutes();
        const slotHour = slot.start.getHours();
        const slotMinute = slot.start.getMinutes();
        
        return bookingHour === slotHour && 
               bookingMinute === slotMinute && 
               booking.startTime.toDateString() === slot.start.toDateString();
      });
      console.log('Selected slot bookings:', slotBookings);
      setSelectedSlotBookings(slotBookings);
      setIsBookingModalOpen(true);
    }
  };

  if (!facility) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4">
        <button
          onClick={onBack}
          className="inline-flex items-center text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white"
        >
          <ChevronLeft className="h-5 w-5 mr-1" />
          Zurück
        </button>
        <h2 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-white">{facility.name}</h2>
      </div>

      <div className="bg-white dark:bg-gray-800 rounded-lg shadow">
        <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700">
          <div className="flex items-center space-x-2">
            <button
              onClick={() => setView('day')}
              className={`inline-flex items-center px-3 py-1.5 rounded-md text-sm ${
                view === 'day'
                  ? 'bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-200'
                  : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
              }`}
              title="Tagesansicht"
            >
              <Calendar className="h-4 w-4 mr-1.5" />
              <span className="hidden sm:inline">Tag</span>
            </button>

            {!isMobile && (
              <button
                onClick={() => setView('week')}
                className={`inline-flex items-center px-3 py-1.5 rounded-md text-sm ${
                  view === 'week'
                    ? 'bg-indigo-100 dark:bg-indigo-900 text-indigo-700 dark:text-indigo-200'
                    : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                }`}
                title="Wochenansicht"
              >
                <CalendarDays className="h-4 w-4 mr-1.5" />
                <span className="hidden sm:inline">Woche</span>
              </button>
            )}
          </div>
        </div>

        <div className="relative w-full">
          <BookingCalendar
            selectedDate={selectedDate}
            onDateChange={setSelectedDate}
            facility={facility}
            existingBookings={bookings}
            onTimeSlotSelect={handleTimeSlotSelect}
            selectedTimeSlot={selectedTimeSlot}
            view={view}
            onCancelBooking={handleCancelBooking}
            onConfirmBooking={handleConfirmBooking}
            isManager={isManager}
            canCancelBooking={canCancelBooking}
            onBlockedTimeSelect={() => {}}
          />
        </div>
      </div>

      <BookingModal
        isOpen={isBookingModalOpen}
        onClose={() => {
          setIsBookingModalOpen(false);
          setSelectedTimeSlot(null);
          setSelectedSlotBookings([]);
        }}
        onBook={handleBooking}
        selectedSlot={selectedTimeSlot}
        existingBookings={selectedSlotBookings}
        onCancelBooking={handleCancelBooking}
        onConfirmBooking={handleConfirmBooking}
        isManager={isManager}
        facility={facility}
        canCancelBooking={canCancelBooking}
      />

      <ErrorModal
        isOpen={!!error}
        onClose={() => setError(null)}
        title={error?.title || 'Fehler'}
        message={error?.message || 'Ein unerwarteter Fehler ist aufgetreten.'}
      />
    </div>
  );
};
