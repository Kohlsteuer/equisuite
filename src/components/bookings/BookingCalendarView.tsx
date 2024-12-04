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
  Timestamp, 
  setDoc, 
  where 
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
import { ChevronLeft, Calendar, CalendarDays, CheckCircle, X } from 'lucide-react';
import { format } from 'date-fns';
import { toast, ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';

// TypeScript Interfaces
interface BookingCalendarViewProps {
  facilityId: string;
  onBack: () => void;
}

interface Facility {
  id: string;
  name: string;
  horses: Horse[];
  capacity: number;
  bookingSettings: {
    defaultDuration: number; // in Minuten
    autoConfirm: boolean;
  };
  ownerId: string; // Hinzugefügt, um Benachrichtigungen zu senden
}

interface Horse {
  id: string;
  name: string;
  owner: {
    id: string;
    email: string;
  };
  coRiders?: {
    [key: string]: {
      status: string;
    };
  };
}

interface Booking {
  id: string;
  horseId: string;
  userId: string;
  startTime: Date;
  endTime: Date;
  status: string;
  userDisplayName?: string; // Optional
  horseName?: string;
  horseOwnerId?: string;
}

interface WaitlistEntry {
  id: string;
  facilityId: string;
  horseId: string;
  slotStart: Date;
  slotEnd: Date;
  userId: string;
  createdAt: Date;
}

export const BookingCalendarView: React.FC<BookingCalendarViewProps> = ({
  facilityId,
  onBack
}) => {
  const { user } = useAuth();
  const { isManager } = useUserRole();
  const { canManageHorse } = useHorseAccess();
  const [facility, setFacility] = useState<Facility | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [selectedTimeSlot, setSelectedTimeSlot] = useState<{ start: Date; end: Date } | null>(null);
  const [isBookingModalOpen, setIsBookingModalOpen] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [view, setView] = useState<'day' | 'week'>('day');
  const [isMobile, setIsMobile] = useState<boolean>(false);
  const [windowWidth, setWindowWidth] = useState<number>(window.innerWidth);
  const [selectedSlotBookings, setSelectedSlotBookings] = useState<Booking[]>([]);
  const [waitlistEntries, setWaitlistEntries] = useState<WaitlistEntry[]>([]); // Neuer State

  // Responsives Design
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

  // Abrufen der Buchungen
  useEffect(() => {
    const unsubscribe = onSnapshot(
      query(collection(db, 'bookings'), where('facilityId', '==', facilityId)),
      async (snapshot) => {
        const bookingsData: Booking[] = await Promise.all(
          snapshot.docs.map(async (docSnapshot) => {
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
              horseOwnerId: horseData?.owner?.id,
              status: bookingData.status || 'pending'
            };
          })
        );
        setBookings(bookingsData);

        if (selectedTimeSlot) {
          const slotBookings = bookingsData.filter(booking => {
            return (
              booking.startTime.getHours() === selectedTimeSlot.start.getHours() &&
              booking.startTime.getMinutes() === selectedTimeSlot.start.getMinutes() &&
              booking.startTime.toDateString() === selectedTimeSlot.start.toDateString()
            );
          });
          setSelectedSlotBookings(slotBookings);
        }
      }
    );

    return () => unsubscribe();
  }, [facilityId, selectedTimeSlot]);

  // Abrufen der Facility-Daten
  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, 'facilities', facilityId),
      (snapshot) => {
        if (snapshot.exists()) {
          const facilityData = snapshot.data();
          setFacility({
            id: facilityId,
            name: facilityData.name,
            horses: facilityData.horses,
            capacity: facilityData.capacity,
            bookingSettings: facilityData.bookingSettings,
            ownerId: facilityData.ownerId // Stelle sicher, dass `ownerId` in Firestore vorhanden ist
          });
        }
      }
    );

    return () => unsubscribe();
  }, [facilityId]);

  // Abrufen der Wartelistenanmeldungen
  useEffect(() => {
    if (!selectedTimeSlot || !facility) {
      setWaitlistEntries([]);
      return;
    }

    // Formatieren des Slot-Start-Zeitpunkts zur Erstellung der Dokument-ID
    const formattedSlotStart = format(selectedTimeSlot.start, 'yyyyMMddHHmm');

    // Abfrage aller Wartelistenanmeldungen für die Einrichtung und den Zeitslot
    const waitlistRef = collection(db, 'waitlist');
    const waitlistQuery = query(
      waitlistRef,
      where('facilityId', '==', facility.id),
      where('slotStart', '==', Timestamp.fromDate(selectedTimeSlot.start))
    );

    const unsubscribeWaitlist = onSnapshot(waitlistQuery, (snapshot) => {
      const entries: WaitlistEntry[] = snapshot.docs.map(doc => ({
        id: doc.id,
        facilityId: doc.data().facilityId,
        horseId: doc.data().horseId,
        slotStart: doc.data().slotStart.toDate(),
        slotEnd: doc.data().slotEnd.toDate(),
        userId: doc.data().userId,
        createdAt: doc.data().createdAt.toDate(),
      }));
      setWaitlistEntries(entries);
    });

    return () => unsubscribeWaitlist();
  }, [selectedTimeSlot, facility]);

  // Berechtigungen zur Stornierung prüfen
  const canCancelBooking = async (booking: Booking): Promise<boolean> => {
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

  // Buchungsfunktion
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

  // Wartelistenfunktion
  const handleJoinWaitlist = async (horseId: string) => {
    if (!selectedTimeSlot || !facility || !user) return;

    try {
      // Formatieren des Slot-Start-Zeitpunkts zur Erstellung der Dokument-ID
      const formattedSlotStart = format(selectedTimeSlot.start, 'yyyyMMddHHmm');
      const waitlistId = `${facility.id}_${horseId}_${formattedSlotStart}`;
      const waitlistRef = doc(db, 'waitlist', waitlistId);

      // Überprüfen, ob bereits eine Wartelistenanmeldung existiert
      const waitlistDoc = await getDoc(waitlistRef);
      if (waitlistDoc.exists()) {
        setError('Dieser Slot hat bereits einen Wartelistenplatz.');
        return;
      }

      // Erstellen der Wartelistenanmeldung
      await setDoc(waitlistRef, {
        facilityId: facility.id,
        horseId: horseId,
        slotStart: Timestamp.fromDate(selectedTimeSlot.start),
        slotEnd: Timestamp.fromDate(selectedTimeSlot.end),
        userId: user.uid,
        createdAt: Timestamp.now(),
      });

      toast.success('Sie wurden erfolgreich auf die Warteliste gesetzt.');
      setIsBookingModalOpen(false);
      setSelectedTimeSlot(null);
    } catch (err) {
      console.error('Error joining waitlist:', err);
      setError('Sie konnten nicht auf die Warteliste gesetzt werden.');
    }
  };

  // Bestätigungsfunktion für Manager
  const handleConfirmBooking = async (booking: Booking) => {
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
          facilityName: facility?.name || 'Einrichtung',
          horseName: booking.horseName || 'Pferd',
          startTime: booking.startTime
        }
      });
    } catch (error: any) {
      console.error('Error confirming booking:', error);
      setError(error.message || 'Die Buchung konnte nicht bestätigt werden.');
    }
  };

  // Stornierungsfunktion
  const handleCancelBooking = async (booking: Booking) => {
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
          facilityName: facility?.name || 'Einrichtung',
          horseName: booking.horseName || 'Pferd',
          startTime: booking.startTime
        }
      });
    } catch (error: any) {
      console.error('Error canceling booking:', error);
      setError(error.message || 'Die Buchung konnte nicht storniert werden.');
    }
  };

  // Auswahl eines Zeitslots
  const handleTimeSlotSelect = (slot: { start: Date; end: Date } | null) => {
    setSelectedTimeSlot(slot);
    if (slot) {
      // Get bookings for the selected slot
      const slotBookings = bookings.filter(booking => {
        return (
          booking.startTime.getHours() === slot.start.getHours() &&
          booking.startTime.getMinutes() === slot.start.getMinutes() &&
          booking.startTime.toDateString() === slot.start.toDateString()
        );
      });
      setSelectedSlotBookings(slotBookings);
      // Immer das Modal öffnen, auch für volle Slots
      setIsBookingModalOpen(true);
    }
  };

  // Rendering der Komponente
  if (!facility) return null;

  return (
    <div className="space-y-4">
      {/* Back Button und Facility Name */}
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

      {/* Fehler- und Erfolgsmeldungen */}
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

      {/* Booking Calendar */}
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

      {/* Booking Modal */}
      <BookingModal
        isOpen={isBookingModalOpen}
        onClose={() => {
          setIsBookingModalOpen(false);
          setSelectedTimeSlot(null);
          setSelectedSlotBookings([]);
          setWaitlistEntries([]);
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
        waitlistEntries={waitlistEntries} // Übergabe der Wartelistenanmeldungen
        onJoinWaitlist={handleJoinWaitlist} // Übergabe der Wartelistenfunktion
      />

      {/* Fehler- und Erfolgsmeldungen */}
      <ErrorModal
        isOpen={!!error || !!success}
        onClose={() => {
          setError(null);
          setSuccess(null);
        }}
        title={error ? 'Fehler' : 'Erfolg'}
        message={error || success || 'Ein unerwarteter Fehler ist aufgetreten.'}
      />

      {/* Toast Container für Benachrichtigungen */}
      <ToastContainer />
    </div>
  );
};

export default BookingCalendarView;
