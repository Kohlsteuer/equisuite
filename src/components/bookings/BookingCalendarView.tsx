// src/components/BookingCalendarView.tsx

import React, { useState, useEffect } from 'react';
import {
  collection,
  query,
  onSnapshot,
  addDoc,
  deleteDoc,
  doc,
  getDoc,
  updateDoc,
  Timestamp,
  orderBy,
  where,
  limit,
} from 'firebase/firestore';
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

interface WaitlistEntry {
  id: string;
  bookingSlotId: string;
  userId: string;
  createdAt: Timestamp;
  status: 'pending' | 'notified' | 'confirmed' | 'cancelled';
  notificationSentAt?: Timestamp;
  confirmationDeadline?: Timestamp;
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
  const [error, setError] = useState<string | null>(null);
  const [isWaitlistModalOpen, setIsWaitlistModalOpen] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);
  const [bookings, setBookings] = useState<any[]>([]);
  const [view, setView] = useState<'day' | 'week'>('day');
  const [isMobile, setIsMobile] = useState(false);
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);
  const [selectedSlotBookings, setSelectedSlotBookings] = useState<any[]>([]);
  
  // Neue States für Wartelisten
  const [waitlistEntries, setWaitlistEntries] = useState<WaitlistEntry[]>([]);
  const [userWaitlistPositions, setUserWaitlistPositions] = useState<{ [bookingSlotId: string]: number }>({});

  useEffect(() => {
    const handleResize = () => {
      const width = window.innerWidth;
      setIsMobile(width < 768);
      setWindowWidth(width);
    };

    window.addEventListener('resize', handleResize);
    handleResize();
    
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (windowWidth < 768 && view === 'week') {
      setView('day');
    }
  }, [windowWidth, view]);

  useEffect(() => {
    const unsubscribeBookings = onSnapshot(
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

    const unsubscribeWaitlist = onSnapshot(
      query(collection(db, 'waitlists'), where('facilityId', '==', facilityId)),
      (snapshot) => {
        const waitlistData: WaitlistEntry[] = snapshot.docs.map(docSnapshot => ({
          id: docSnapshot.id,
          ...docSnapshot.data(),
        })) as WaitlistEntry[];
        setWaitlistEntries(waitlistData);

        // Berechne die Wartelistenpositionen des aktuellen Benutzers
        if (user) {
          const userEntries = waitlistData
            .filter(entry => entry.userId === user.uid)
            .sort((a, b) => a.createdAt.toMillis() - b.createdAt.toMillis());

          const positions: { [bookingSlotId: string]: number } = {};

          userEntries.forEach(entry => {
            const sameSlotEntries = waitlistData
              .filter(e => e.bookingSlotId === entry.bookingSlotId && e.status === 'pending')
              .sort((a, b) => a.createdAt.toMillis() - b.createdAt.toMillis());

            const position = sameSlotEntries.findIndex(e => e.id === entry.id) + 1;
            positions[entry.bookingSlotId] = position;
          });

          setUserWaitlistPositions(positions);
        }
      }
    );

    return () => {
      unsubscribeBookings();
      unsubscribeWaitlist();
    };
  }, [facilityId, selectedTimeSlot, user]);

  useEffect(() => {
    const unsubscribeFacility = onSnapshot(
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

    return () => unsubscribeFacility();
  }, [facilityId]);

  const canCancelBooking = async (booking: any): Promise<boolean> => {
    if (!user) {
      console.log('No user logged in');
      return false;
    }

    console.log('Checking cancel permissions:', {
      userId: user.uid,
      isManager,
      bookingUserId: booking.userId,
      horseId: booking.horseId
    });

    if (isManager) {
      console.log('User is manager - allowing cancel');
      return true;
    }
    
    if (booking.userId === user.uid) {
      console.log('User is booking creator - allowing cancel');
      return true;
    }

    try {
      const horseDoc = await getDoc(doc(db, 'horses', booking.horseId));
      if (!horseDoc.exists()) {
        console.log('Horse document not found');
        return false;
      }
      
      const horseData = horseDoc.data();
      console.log('Horse data:', {
        ownerId: horseData.owner?.id,
        currentUserId: user.uid,
        coRiders: horseData.coRiders
      });

      // Besitzer darf immer stornieren
      if (horseData.owner?.id === user.uid) {
        console.log('User is horse owner - allowing cancel');
        return true;
      }
      
      // Co-Riders dürfen stornieren, wenn sie approved sind
      const isApprovedCoRider = horseData.coRiders?.[user.uid]?.status === 'approved';
      if (isApprovedCoRider) {
        console.log('User is approved co-rider - allowing cancel');
        return true;
      }
      
      console.log('No permission found for cancellation');
      return false;
    } catch (error) {
      console.error('Error checking booking permissions:', error);
      return false;
    }
  };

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

      const horseDoc = await getDoc(doc(db, 'horses', horseId));
      const horseData = horseDoc.data();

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
      setError(error.message || 'Die Buchung konnte nicht erstellt werden.');
    }
  };

  const handleJoinWaitlist = async (bookingSlotId: string) => {
    if (!user) {
      setError('Sie müssen eingeloggt sein, um sich auf die Warteliste zu setzen.');
      return;
    }

    try {
      // Prüfen, ob der Benutzer bereits auf der Warteliste für diesen Slot ist
      const waitlistRef = collection(db, 'waitlists');
      const existingEntryQuery = query(
        waitlistRef,
        where('bookingSlotId', '==', bookingSlotId),
        where('userId', '==', user.uid)
      );
      const existingEntrySnap = await getDocs(existingEntryQuery);
      if (!existingEntrySnap.empty) {
        setError('Sie sind bereits auf der Warteliste für diesen Slot.');
        return;
      }

      // Finde die aktuelle Anzahl der Wartelisten-Einträge für diesen Slot
      const countQuery = query(
        waitlistRef,
        where('bookingSlotId', '==', bookingSlotId),
        orderBy('createdAt'),
        limit(1)
      );
      const countSnap = await getDocs(countQuery);
      const currentCount = countSnap.size;

      // Erstelle einen neuen Wartelisten-Eintrag
      const newWaitlistEntryRef = await addDoc(waitlistRef, {
        facilityId,
        bookingSlotId,
        userId: user.uid,
        startTime: Timestamp.fromDate(selectedTimeSlot!.start),
        endTime: Timestamp.fromDate(selectedTimeSlot!.end),
        createdAt: Timestamp.now(),
        status: 'pending'
      });

      // Aktualisiere die Wartelistenposition
      setUserWaitlistPositions(prev => ({
        ...prev,
        [bookingSlotId]: currentCount + 1,
      }));

      setSuccess('Sie wurden erfolgreich auf die Warteliste gesetzt.');
      setSelectedTimeSlot(null);
      setIsBookingModalOpen(false);

      // Benachrichtigen Sie den Facility-Inhaber
      await createNotification({
        recipientId: facility.ownerId, // Stellen Sie sicher, dass facility.ownerId korrekt ist
        priority: 'medium',
        metadata: {
          type: 'WAITLIST_ENTRY',
          facilityName: facility.name,
          startTime: selectedTimeSlot!.start
        }
      });
    } catch (error: any) {
      console.error('Error joining waitlist:', error);
      setError('Sie konnten nicht auf die Warteliste gesetzt werden.');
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
      setError(error.message || 'Die Buchung konnte nicht bestätigt werden.');
    }
  };

  const handleCancelBooking = async (booking: any) => {
    try {
      console.log('Attempting to cancel booking:', {
        bookingId: booking.id,
        horseId: booking.horseId,
        userId: user?.uid,
        horseOwnerId: booking.horseOwnerId,
        isManager,
        booking: booking
      });

      const hasPermission = await canCancelBooking(booking);
      console.log('Cancel permission check result:', hasPermission);

      if (!hasPermission) {
        setError('Sie haben keine Berechtigung, diese Buchung zu stornieren.');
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
      setError(error.message || 'Die Buchung konnte nicht storniert werden.');
    }
  };

  const handleTimeSlotSelect = (slot: { start: Date; end: Date } | null) => {
    setSelectedTimeSlot(slot);
    if (slot) {
      // Get bookings for the selected slot
      const slotBookings = bookings.filter(booking => {
        const bookingHour = booking.startTime.getHours();
        const bookingMinute = booking.startTime.getMinutes();
        const slotHour = slot.start.getHours();
        const slotMinute = slot.start.getMinutes();
        
        return bookingHour === slotHour && 
               bookingMinute === slotMinute && 
               booking.startTime.toDateString() === slot.start.toDateString();
      });
      setSelectedSlotBookings(slotBookings);
      // Öffne das Modal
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

      {error && (
        <div className="rounded-md bg-red-50 dark:bg-red-900/50 p-4">
          <p className="text-sm text-red-700 dark:text-red-200">{error}</p>
        </div>
      )}

      {success && (
        <div className="rounded-md bg-green-50 dark:bg-green-900/50 p-4">
          <p className="text-sm text-green-700 dark:text-green-200">{success}</p>
        </div>
      )}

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
            onJoinWaitlist={handleJoinWaitlist} // Neue Prop
            userWaitlistEntries={userWaitlistPositions} // Neue Prop
          />
        </div>
      </div>

      <BookingModal
        isOpen={isBookingModalOpen}
        onClose={() => {
          setIsBookingModalOpen(false);
          setSelectedTimeSlot(null);
          setSelectedSlotBookings([]);
          setError(null);
          setSuccess(null);
        }}
        onBook={handleBooking}
        selectedSlot={selectedTimeSlot}
        existingBookings={selectedSlotBookings}
        onCancelBooking={handleCancelBooking}
        onConfirmBooking={handleConfirmBooking}
        isManager={isManager}
        facility={facility}
        canCancelBooking={canCancelBooking}
        onJoinWaitlist={handleJoinWaitlist} // Neue Prop
        waitlistPosition={selectedTimeSlot ? userWaitlistPositions[generateBookingSlotId(selectedTimeSlot)] || null : null} // Neue Prop
      />

      <ErrorModal
        isOpen={!!error || !!success}
        onClose={() => {
          setError(null);
          setSuccess(null);
        }}
        title={error ? 'Fehler' : 'Erfolg'}
        message={error || success || 'Ein unerwarteter Fehler ist aufgetreten.'}
      />
    </div>
  );
};

// Hilfsfunktion zur Generierung einer eindeutigen ID für einen Buchungszeitslot
const generateBookingSlotId = (slot: { start: Date; end: Date }) => {
  return `${slot.start.toISOString()}-${slot.end.toISOString()}`;
};

export default BookingCalendarView;
