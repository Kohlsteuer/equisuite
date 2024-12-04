// src/components/bookings/BookingCalendarView.tsx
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
  Timestamp 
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
  const [isWaitlistModalOpen, setIsWaitlistModalOpen] = useState(false); // Definiert
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [bookings, setBookings] = useState<any[]>([]);
  const [view, setView] = useState<'day' | 'week'>('day');
  const [isMobile, setIsMobile] = useState(false);
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);
  const [selectedSlotBookings, setSelectedSlotBookings] = useState<any[]>([]);
  const [selectedHorse, setSelectedHorse] = useState<any>(null); // Hinzugefügt
  const [searchTerm, setSearchTerm] = useState<string>(''); // Hinzugefügt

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
                startTime: bookingData.startTime instanceof Date
                  ? bookingData.startTime
                  : bookingData.startTime.toDate(),
                endTime: bookingData.endTime instanceof Date
                  ? bookingData.endTime
                  : bookingData.endTime.toDate(),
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

    return () => unsubscribe();
  }, [facilityId, selectedTimeSlot]);

  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, 'facilities', facilityId),
      (snapshot) => {
        if (snapshot.exists()) {
          const facilityData = snapshot.data();
          console.log('Facility data:', facilityData); // Debugging-Log

          const ownerId = facilityData.ownerId || facilityData.owner?.id;
          console.log('Extracted ownerId:', ownerId); // Debugging-Log

          setFacility({
            id: facilityId,
            ...facilityData,
            ownerId: ownerId, // Sicherstellen, dass ownerId korrekt gesetzt ist
            blockedTimes: facilityData.blockedTimes?.map((block: any) => ({
              ...block,
              start: block.start.toDate(),
              end: block.end.toDate(),
              recurrenceEnd: block.recurrenceEnd?.toDate()
            })) || []
          });
        } else {
          console.log('Facility not found:', facilityId);
          setError('Facility-Daten konnten nicht geladen werden.');
        }
      },
      (error) => {
        console.error('Fehler beim Abrufen des Facility-Dokuments:', error);
        setError('Facility-Daten konnten nicht geladen werden.');
      }
    );

    return () => unsubscribe();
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
          createdAt: new Date(),
          recipientId: horseData.owner.id, // Sicherstellen, dass owner.id definiert ist
          priority: 'high',
          type: 'BOOKING_CREATED',
          bookingId: bookingRef.id,
          facilityName: facility.name,
          horseName: horseData.name,
          startTime: selectedTimeSlot.start
        } as BookingNotification);
      }

      if (horseData?.coRiders) {
        await Promise.all(
          Object.entries(horseData.coRiders)
            .filter(([_, coRider]: [string, any]) => coRider.status === 'approved')
            .map(([coRiderId]) => 
              createNotification({
                createdAt: new Date(),
                recipientId: coRiderId, // Sicherstellen, dass coRiderId definiert ist
                priority: 'medium',
                type: 'BOOKING_CREATED',
                bookingId: bookingRef.id,
                facilityName: facility.name,
                horseName: horseData.name,
                startTime: selectedTimeSlot.start
              } as BookingNotification)
            )
        );
      }
    } catch (error: any) {
      console.error('Error creating booking:', error);
      setError(error.message || 'Die Buchung konnte nicht erstellt werden.');
    }
  };

  const handleJoinWaitlist = async (horseId: string, horseName: string) => {
    if (!selectedTimeSlot || !facility || !user) {
      setError('Notwendige Daten für die Warteliste fehlen.');
      return;
    }

    if (!facility.ownerId) {
      console.error('Error: Facility ownerId ist undefiniert:', facility);
      setError('Die Besitzerinformationen der Anlage sind nicht verfügbar.');
      return;
    }

    try {
      console.log('Füge hinzu zur Warteliste:', horseId, horseName);
      console.log('Facility data:', facility);

      // Erstellen eines Wartelisten-Eintrags in Firestore
      await addDoc(collection(db, 'waitlist'), {
        facilityId,
        horseId,
        horseName,
        userId: user.uid,
        startTime: Timestamp.fromDate(selectedTimeSlot.start),
        endTime: Timestamp.fromDate(selectedTimeSlot.end),
        createdAt: Timestamp.now(),
        status: 'pending'
      });

      // Benachrichtigung an den Facility-Besitzer
      await createNotification({
        createdAt: new Date(),
        recipientId: facility.ownerId, // Muss definiert sein
        priority: 'medium',
        type: 'WAITLIST_ENTRY',
        facilityName: facility.name,
        horseName: horseName,
        startTime: selectedTimeSlot.start
      } as WaitlistNotification);

      setSuccess(`Sie wurden erfolgreich auf die Warteliste für ${horseName} gesetzt.`);
      setSelectedTimeSlot(null);
      setIsBookingModalOpen(false);
    } catch (error: any) {
      console.error('Error joining waitlist:', error);
      setError('Sie konnten nicht auf die Warteliste gesetzt werden.');
      setIsWaitlistModalOpen(false);
    }
  };

  const handleAddToWaitlist = async () => {
    if (!selectedHorse || !handleJoinWaitlist) { // Angepasst, da onJoinWaitlist nicht definiert war
      setError('Warteliste-Funktion ist nicht verfügbar oder kein Pferd ausgewählt.');
      return;
    }

    try {
      console.log('Füge hinzu zur Warteliste:', selectedHorse.id, selectedHorse.name);
      await handleJoinWaitlist(selectedHorse.id, selectedHorse.name);
      setSuccess(`${selectedHorse.name} wurde erfolgreich auf die Warteliste gesetzt.`);
      setIsWaitlistModalOpen(false);
      setSelectedHorse(null);
      setSearchTerm('');
    } catch (error: any) {
      console.error('Fehler beim Hinzufügen zur Warteliste:', error);
      setError('Das Hinzufügen zur Warteliste ist fehlgeschlagen.');
      setIsWaitlistModalOpen(false);
    }
  };

  const handleConfirmBooking = async (booking: any) => {
    if (!isManager) return;

    try {
      await updateDoc(doc(db, 'bookings', booking.id), {
        status: 'confirmed'
      });

      await createNotification({
        createdAt: new Date(),
        recipientId: booking.userId, // Muss definiert sein
        priority: 'high',
        type: 'BOOKING_CONFIRMED',
        bookingId: booking.id,
        facilityName: facility.name,
        horseName: booking.horseName,
        startTime: booking.startTime
      } as BookingNotification);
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
        createdAt: new Date(),
        recipientId: booking.userId, // Muss definiert sein
        priority: 'high',
        type: 'BOOKING_CANCELLED',
        bookingId: booking.id,
        facilityName: facility.name,
        horseName: booking.horseName,
        startTime: booking.startTime
      } as BookingNotification);
    } catch (error: any) {
      console.error('Error canceling booking:', error);
      setError(error.message || 'Die Buchung konnte storniert werden.');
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
      setSelectedSlotBookings(slotBookings);
      // Always open modal, even for full slots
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
        onConfirmBooking={handleConfirmBooking}
        onCancelBooking={handleCancelBooking}
        onJoinWaitlist={handleJoinWaitlist} // Passende Funktion übergeben
        selectedSlot={selectedTimeSlot}
        existingBookings={selectedSlotBookings}
        isManager={isManager}
        facility={facility}
        canCancelBooking={canCancelBooking}
        selectedHorse={selectedHorse} // Hinzugefügt
        setSelectedHorse={setSelectedHorse} // Hinzugefügt
        searchTerm={searchTerm} // Hinzugefügt
        setSearchTerm={setSearchTerm} // Hinzugefügt
        setIsWaitlistModalOpen={setIsWaitlistModalOpen} // Hinzugefügt
      />

      <ErrorModal
        isOpen={!!error}
        onClose={() => setError(null)}
        title={error ? 'Fehler' : 'Erfolg'}
        message={error || success || 'Ein unerwarteter Fehler ist aufgetreten.'}
      />
    </div>
  );
};
