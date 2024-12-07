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
import { ChevronLeft, Calendar, CalendarDays } from 'lucide-react';

interface BookingCalendarViewProps {
  facilityId: string;
  onBack: () => void;
}

interface Booking {
  id: string;
  facilityId: string;
  horseId: string;
  userId: string;
  startTime: Date;
  endTime: Date;
  horseName: string;
  userDisplayName: string;
  horseOwnerId: string;
  status: 'confirmed' | 'pending' | 'waiting'; // Aktualisiert für Wartelisten
}

interface WaitlistEntry {
  id: string;
  facilityId: string;
  horseId: string;
  userId: string;
  startTime: Date;
  endTime: Date;
  createdAt: Date;
  status: 'pending' | 'confirmed'; // Optional für zukünftige Erweiterungen
  userDisplayName: string;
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
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [waitlistEntries, setWaitlistEntries] = useState<WaitlistEntry[]>([]);
  const [selectedSlotBookings, setSelectedSlotBookings] = useState<Booking[]>([]);
  const [selectedSlotWaitlistEntries, setSelectedSlotWaitlistEntries] = useState<WaitlistEntry[]>([]);
  const [view, setView] = useState<'day' | 'week'>('day');
  const [isMobile, setIsMobile] = useState(false);
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);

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

  // Fetch bookings for the facility
  useEffect(() => {
    console.log("useEffect: Lade bookings für facilityId:", facilityId);
    const unsubscribe = onSnapshot(
      query(collection(db, 'bookings')),
      async (snapshot) => {
        console.log("Bookings snapshot erhalten:", snapshot.docs.length, "Dokumente");
        const bookingsData: Booking[] = await Promise.all(
          snapshot.docs
            .filter(doc => doc.data().facilityId === facilityId)
            .map(async docSnapshot => {
              const bookingData = docSnapshot.data();
              const horseDoc = await getDoc(doc(db, 'horses', bookingData.horseId));
              const horseData = horseDoc.exists() ? horseDoc.data() : null;
              const userDoc = await getDoc(doc(db, 'users', bookingData.userId));
              const userData = userDoc.exists() ? userDoc.data() : null;

              return {
                id: docSnapshot.id,
                ...bookingData,
                startTime: bookingData.startTime.toDate(),
                endTime: bookingData.endTime.toDate(),
                horseName: horseData?.name || 'Unbekanntes Pferd',
                userDisplayName: userData?.name || userData?.email || 'Unbekannter Benutzer',
                horseOwnerId: horseData?.owner?.id || '',
                status: bookingData.status || 'pending' // Aktualisiert für Wartelisten
              };
            })
        );
        setBookings(bookingsData);
        console.log("Bookings gesetzt:", bookingsData);

        if (selectedTimeSlot) {
          const slotBookings = bookingsData.filter(booking => {
            return booking.startTime.getTime() === selectedTimeSlot.start.getTime();
          });
          setSelectedSlotBookings(slotBookings);
          console.log("selectedSlotBookings aktualisiert:", slotBookings);
        }
      }
    );

    return () => unsubscribe();
  }, [facilityId, selectedTimeSlot]);

  // Fetch facility data
  useEffect(() => {
    console.log("useEffect: Lade facility Daten für facilityId:", facilityId);
    const unsubscribe = onSnapshot(
      doc(db, 'facilities', facilityId),
      (snapshot) => {
        if (snapshot.exists()) {
          const facilityData = snapshot.data();
          console.log('Loaded facility data:', facilityData);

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
        } else {
          console.log('Facility not found:', facilityId);
        }
      }
    );

    return () => unsubscribe();
  }, [facilityId]);

  // Fetch waitlist entries for the facility
  useEffect(() => {
    if (!facilityId) return;
    console.log("useEffect: Lade waitlist entries für facilityId:", facilityId);

    const waitlistQuery = query(
      collection(db, 'waitlist'),
      where('facilityId', '==', facilityId)
    );

    const unsubscribe = onSnapshot(waitlistQuery, async (snapshot) => {
      console.log("Waitlist snapshot erhalten:", snapshot.docs.length, "Dokumente");
      const entries: WaitlistEntry[] = await Promise.all(snapshot.docs.map(async (docSnapshot) => {
        const data = docSnapshot.data();
        const userDoc = await getDoc(doc(db, 'users', data.userId));
        const userData = userDoc.exists() ? userDoc.data() : null;

        return {
          id: docSnapshot.id,
          ...data,
          startTime: data.startTime.toDate(),
          endTime: data.endTime.toDate(),
          createdAt: data.createdAt.toDate(),
          status: data.status || 'pending',
          userDisplayName: userData?.name || userData?.email || 'Unbekannter Benutzer'
        };
      }));
      setWaitlistEntries(entries);
      console.log("Waitlist entries gesetzt:", entries);
    });

    return () => unsubscribe();
  }, [facilityId]);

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
      const horseData = horseDoc.exists() ? horseDoc.data() : null;

      if (horseData?.owner?.id !== user.uid) {
        await createNotification({
          recipientId: horseData.owner.id,
          priority: 'high',
          metadata: {
            type: 'BOOKING_CREATED',
            bookingId: bookingRef.id,
            facilityName: facility.name,
            horseName: horseData.name || 'Unbekanntes Pferd',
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
                  horseName: horseData.name || 'Unbekanntes Pferd',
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

  const handleJoinWaitlist = async (horseId: string) => {
    if (!selectedTimeSlot || !facility || !user) {
      console.log('Fehlende Daten:', { selectedTimeSlot, facility, user });
      return;
    }

    try {
      // Erstelle Wartelisten-Eintrag in Firestore
      const waitlistEntry = {
        facilityId,
        horseId,
        userId: user.uid,
        startTime: Timestamp.fromDate(selectedTimeSlot.start),
        endTime: Timestamp.fromDate(selectedTimeSlot.end),
        createdAt: Timestamp.now(),
        status: 'pending'
      };

      console.log('Erstelle Wartelisten-Eintrag:', waitlistEntry);

      await addDoc(collection(db, 'waitlist'), waitlistEntry);

      setSuccess('Sie wurden erfolgreich auf die Warteliste gesetzt.');
      setSelectedTimeSlot(null);
      setIsBookingModalOpen(false);
      setIsWaitlistModalOpen(false);

      // Lade die Horse-Daten, um den Besitzer zu erhalten
      const horseDoc = await getDoc(doc(db, 'horses', horseId));
      if (!horseDoc.exists()) {
        throw new Error('Horse-Dokument nicht gefunden.');
      }
      const horseData = horseDoc.data();
      console.log('Horse data:', horseData);

      const ownerId = horseData.owner?.id;
      console.log('Recipient ID:', ownerId);

      if (!ownerId) {
        throw new Error('recipientId ist erforderlich, aber nicht definiert.');
      }

      // Optional: Hole den Pferdenamen, falls benötigt
      const horseName = horseData.name || 'Unbekanntes Pferd';

      // Benachrichtige den Besitzer des Pferdes
      await createNotification({
        recipientId: ownerId,
        priority: 'medium',
        metadata: {
          type: 'WAITLIST_ENTRY',
          facilityName: facility.name,
          horseName: horseName,
          startTime: selectedTimeSlot.start
        }
      });

      console.log('Benachrichtigung erfolgreich erstellt.');
    } catch (error: any) {
      console.error('Error joining waitlist:', error);
      setError(error.message || 'Sie konnten nicht auf die Warteliste gesetzt werden.');
      setIsWaitlistModalOpen(false);
    }
  };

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
          facilityName: facility.name,
          horseName: booking.horseName,
          startTime: booking.startTime
        }
      });

      // Nach der Stornierung sollten wir den nächsten in der Warteliste automatisch fördern
      // Dies sollte idealerweise über eine Backend-Funktion (z.B. Cloud Function) erfolgen
      // Hier ist eine einfache Frontend-Implementierung, die die nächste Wartelisten-Eintragung fördert

      const nextWaitlistEntry = waitlistEntries
        .filter(entry => entry.horseId === booking.horseId && entry.startTime.getTime() === booking.startTime.getTime())
        .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())[0];

      if (nextWaitlistEntry) {
        // Update den Wartelisten-Eintrag auf 'pending'
        await updateDoc(doc(db, 'waitlist', nextWaitlistEntry.id), {
          status: 'pending'
        });

        // Benachrichtige den Benutzer, dass seine Buchung bestätigt werden muss
        await createNotification({
          recipientId: nextWaitlistEntry.userId,
          priority: 'high',
          metadata: {
            type: 'WAITLIST_PROMOTION',
            facilityName: facility.name,
            horseName: (await getDoc(doc(db, 'horses', nextWaitlistEntry.horseId))).data()?.name || 'Unbekanntes Pferd',
            startTime: nextWaitlistEntry.startTime
          }
        });

        setSuccess(`Ein Platz für ${nextWaitlistEntry.userDisplayName} wurde freigegeben und er muss die Buchung bestätigen.`);
      }

    } catch (error: any) {
      console.error('Error canceling booking:', error);
      setError(error.message || 'Die Buchung konnte nicht storniert werden.');
    }
  };

  const handleTimeSlotSelect = (slot: { start: Date; end: Date } | null) => {
    setSelectedTimeSlot(slot);
    if (slot) {
      console.log("handleTimeSlotSelect:", slot);

      // Filtere reguläre Buchungen für das ausgewählte Zeitfenster
      const slotBookings = bookings.filter(booking => {
        return booking.startTime.getTime() === slot.start.getTime();
      });

      // Filtere Wartelisten-Einträge für das ausgewählte Zeitfenster
      const slotWaitlist = waitlistEntries.filter(entry => {
        return entry.startTime.getTime() === slot.start.getTime();
      });

      console.log("Gefilterte slotBookings:", slotBookings);
      console.log("Gefilterte slotWaitlist:", slotWaitlist);

      setSelectedSlotBookings(slotBookings);
      setSelectedSlotWaitlistEntries(slotWaitlist);
      setIsBookingModalOpen(true);
    }
  };

  const handleCancelWaitlistEntry = async (entryId: string) => {
    try {
      await deleteDoc(doc(db, 'waitlist', entryId));
      console.log(`Wartelisten-Eintrag ${entryId} erfolgreich storniert.`);
      setSuccess('Ihr Wartelisten-Eintrag wurde erfolgreich storniert.');
    } catch (error: any) {
      console.error('Fehler beim Stornieren des Wartelisten-Eintrags:', error);
      setError('Der Wartelisten-Eintrag konnte nicht storniert werden.');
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
          setSelectedSlotWaitlistEntries([]);
          setError(null);
          setSuccess(null);
        }}
        onBook={handleBooking}
        onConfirmBooking={handleConfirmBooking}
        onCancelBooking={handleCancelBooking}
        onJoinWaitingList={handleJoinWaitlist} // Anpassung: korrekt benannt
        onCancelWaitingList={handleCancelWaitlistEntry} // Hinzugefügt
        selectedSlot={selectedTimeSlot}
        existingBookings={selectedSlotBookings}
        isManager={isManager}
        facility={facility}
        canCancelBooking={canCancelBooking}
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
