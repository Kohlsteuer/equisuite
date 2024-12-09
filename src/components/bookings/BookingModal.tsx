// src/components/BookingModal.tsx

import React, { useState, useEffect, useCallback } from 'react';
import { 
  collection, query, getDocs, where, doc, getDoc, Timestamp, deleteDoc, addDoc, runTransaction, limit 
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { X, CheckCircle } from 'lucide-react';
import { subMinutes } from 'date-fns';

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

interface Horse {
  id: string;
  name: string;
  breed?: string;
  owner: {
    id: string;
    email: string;
  };
  coRiders?: { [userId: string]: { status: string } }; // **Aktualisierte Eigenschaft für Co-Rider**
  booking: Booking | null;
  waitlist: WaitlistEntry[];
}

interface BookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBook: (horseId: string) => Promise<void>;
  onConfirmBooking: (booking: Booking) => Promise<void>;
  onCancelBooking: (booking: Booking) => Promise<void>;
  onJoinWaitlist?: (horseId: string) => Promise<void>;
  selectedSlot: { start: Date; end: Date } | null;
  isManager: boolean;
  facility: any;
  canCancelBooking: (booking: Booking) => boolean;
  existingBookings: Booking[];
  waitlistEntries: WaitlistEntry[];
}

export const BookingModal: React.FC<BookingModalProps> = ({
  isOpen,
  onClose,
  onBook,
  onConfirmBooking,
  onCancelBooking,
  onJoinWaitlist,
  selectedSlot,
  isManager,
  facility,
  canCancelBooking,
  existingBookings,
  waitlistEntries,
}) => {
  const { user } = useAuth();
  const [horses, setHorses] = useState<Horse[]>([]);
  const [filteredHorses, setFilteredHorses] = useState<Horse[]>([]);
  const [selectedHorse, setSelectedHorse] = useState<Horse | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isMobile, setIsMobile] = useState<boolean>(window.innerWidth < 640);
  const [isSlotFull, setIsSlotFull] = useState<boolean>(false);
  const [cancelPermissions, setCancelPermissions] = useState<{ [key: string]: boolean }>({});
  const [hasWaitlistEntry, setHasWaitlistEntry] = useState<boolean>(false);
  const [success, setSuccess] = useState<string | null>(null);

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

  // Überwache die Fenstergröße für responsives Design
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 640);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Verhindere das Scrollen des Hauptdokuments, wenn das Modal geöffnet ist
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  // Lade alle Daten, wenn das Modal geöffnet wird
  useEffect(() => {
    if (isOpen) {
      setSelectedHorse(null);
      setSearchTerm('');
      setError(null);
      setSuccess(null);
      loadHorses();
      checkCapacity();
      computeCancelPermissions();
      setHasWaitlistEntry(waitlistEntries.length >= 1);
    }
  }, [isOpen, selectedSlot, facility, waitlistEntries, existingBookings]);

  // Lade alle Pferde aus Firestore
  const loadHorses = useCallback(async () => {
    setLoading(true);
    try {
      let horsesData: any[] = [];

      if (isManager) {
        // **Für Manager: Alle Pferde abrufen**
        const horsesSnap = await getDocs(collection(db, 'horses'));
        horsesData = horsesSnap.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        }));
      } else if (user) {
        // **Für reguläre Nutzer: Pferde abrufen, die sie besitzen oder bei denen sie approvierter Co-Rider sind**

        // Abfrage für Pferde, die der Nutzer besitzt
        const ownerQuery = query(
          collection(db, 'horses'),
          where('owner.id', '==', user.uid)
        );

        // Dynamischer Feldpfad für approvierte Co-Rider
        const coRiderStatusField = `coRiders.${user.uid}.status`;
        const coRiderApprovedQuery = query(
          collection(db, 'horses'),
          where(coRiderStatusField, '==', 'approved')
        );

        // Beide Abfragen parallel ausführen
        const [ownerSnap, coRiderSnap] = await Promise.all([
          getDocs(ownerQuery),
          getDocs(coRiderApprovedQuery)
        ]);

        // Ergebnisse kombinieren und Duplikate entfernen
        const ownerHorses = ownerSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        const coRiderHorses = coRiderSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

        const combinedHorses = [...ownerHorses];
        coRiderHorses.forEach(horse => {
          if (!combinedHorses.find(h => h.id === horse.id)) {
            combinedHorses.push(horse);
          }
        });

        horsesData = combinedHorses;
      }

      // **Pferde in das gewünschte Format bringen**
      const horsesList: Horse[] = horsesData.map(h => ({
        ...h,
        booking: null,
        waitlist: []
      }));

      // **Buchungen und Wartelisten-Einträge zuweisen**
      existingBookings.forEach(booking => {
        const horse = horsesList.find(h => h.id === booking.horseId);
        if (horse) {
          horse.booking = booking;
        }
      });

      waitlistEntries.forEach(entry => {
        const horse = horsesList.find(h => h.id === entry.horseId);
        if (horse) {
          horse.waitlist.push(entry);
        }
      });

      setHorses(horsesList);
      setFilteredHorses(horsesList);

      console.log('Loaded Horses with Bookings and Waitlists:', horsesList);
    } catch (err: any) {
      console.error("Fehler beim Laden der Pferde:", err);
      setError(err.message || 'Pferde konnten nicht geladen werden');
    }
    setLoading(false);
  }, [isManager, user, existingBookings, waitlistEntries]);

  // Überprüfe die Kapazität des Slots
  const checkCapacity = useCallback(async () => {
    if (!selectedSlot || !facility?.id) return;

    try {
      const facilityDoc = await getDoc(doc(db, 'facilities', facility.id));
      if (!facilityDoc.exists()) {
        setIsSlotFull(false);
        return;
      }

      const facilityData = facilityDoc.data();
      const capacity = facilityData.capacity || 1;

      const overlappingBookings = existingBookings.filter(booking => {
        return (
          isSameSlot(booking.startTime, selectedSlot.start) &&
          (booking.status === 'confirmed' || booking.status === 'pending-confirmation')
        );
      });

      setIsSlotFull(overlappingBookings.length >= capacity);
    } catch (err: any) {
      console.error("Fehler beim Überprüfen der Kapazität:", err);
      setError(err.message || 'Kapazität konnte nicht überprüft werden');
    }
  }, [selectedSlot, facility, existingBookings, isSameSlot]);

  // Berechne die Berechtigungen zum Stornieren
  const computeCancelPermissions = useCallback(async () => {
    const permissions: { [key: string]: boolean } = {};
    for (const horse of horses) {
      if (horse.booking) {
        permissions[horse.id] = canCancelBooking(horse.booking);
      } else {
        permissions[horse.id] = false;
      }
    }
    setCancelPermissions(permissions);
  }, [horses, canCancelBooking]);

  // Handle für das Stornieren einer Buchung
  const handleCancelBooking = useCallback(async (booking: Booking) => {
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

      // Lösche die Buchung
      await deleteDoc(doc(db, 'bookings', booking.id));

      // Benachrichtigung senden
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

      // Warteliste überprüfen und gegebenenfalls aktualisieren
      if (waitlistEntries.length > 0) {
        const nextInLine = waitlistEntries[0];
        const minBookingNotice = facility.bookingSettings.minBookingNotice; // in Minuten

        // Bestätigungsfrist berechnen
        const confirmationDeadline = subMinutes(booking.startTime, minBookingNotice);
        const now = new Date();

        console.log(`MinBookingNotice: ${minBookingNotice} Minuten`);
        console.log(`ConfirmationDeadline: ${confirmationDeadline}`);
        console.log(`Now: ${now}`);

        if (now > confirmationDeadline) {
          setError('Die Frist zur Bestätigung ist bereits abgelaufen.');
          return;
        }

        // Erstelle eine neue Buchung mit Status 'pending-confirmation'
        const newBookingData = {
          facilityId: facility.id,
          horseId: nextInLine.horseId,
          userId: nextInLine.userId,
          startTime: Timestamp.fromDate(nextInLine.startTime),
          endTime: Timestamp.fromDate(nextInLine.endTime),
          createdAt: Timestamp.fromDate(new Date()),
          status: 'pending-confirmation',
          confirmationDeadline: Timestamp.fromDate(confirmationDeadline)
        };

        const bookingRef = await addDoc(collection(db, 'bookings'), newBookingData);
        console.log('Buchung als pending-confirmation erstellt:', newBookingData);

        // Lösche den Wartelisten-Eintrag
        await deleteDoc(doc(db, 'waitlist', nextInLine.id));

        // Benachrichtigung an den nächsten Wartelisten-Eintrag senden
        await createNotification({
          recipientId: nextInLine.userId,
          priority: 'high',
          metadata: {
            type: 'BOOKING_PENDING_CONFIRMATION',
            bookingId: bookingRef.id,
            facilityName: facility.name,
            horseName: nextInLine.horseName || 'Unbekanntes Pferd',
            startTime: nextInLine.startTime
          }
        });

        setSuccess('Buchung erfolgreich storniert und Wartelistenplatz übernommen.');
      } else {
        setSuccess('Buchung erfolgreich storniert.');
      }

    } catch (error: any) {
      console.error('Error canceling booking:', error);
      setError(error.message || 'Die Buchung konnte nicht storniert werden.');
    }
  }, [canCancelBooking, facility, user, waitlistEntries]);

  // Handle für das Stornieren eines Wartelisten-Eintrags, memoisiert mit useCallback
  const handleCancelWaitlistEntry = useCallback(async (entryId: string) => {
    try {
      await deleteDoc(doc(db, 'waitlist', entryId));

      // **Pferde-Liste aktualisieren**
      setWaitlistEntries(prevEntries => prevEntries.filter(entry => entry.id !== entryId));

      // **Erfolgsmeldung aktualisieren**
      setSuccess('Wartelistenplatz wurde erfolgreich storniert.');
    } catch (error: any) {
      console.error('Error canceling waitlist entry:', error);
      setError(error.message || 'Wartelistenplatz konnte nicht storniert werden.');
    }
  }, []);

  // Handle für das Hinzufügen zur Warteliste, memoisiert mit useCallback
  const handleJoinWaitlist = useCallback(async (horseId: string) => {
    if (!selectedTimeSlot || !facility || !user) return;

    // Überprüfe, ob bereits ein Wartelistenplatz existiert
    const existingWaitlist = waitlistEntries.find(entry => 
      entry.horseId === horseId && 
      isSameSlot(entry.startTime, selectedTimeSlot.start)
    );

    if (existingWaitlist) {
      setError('Es existiert bereits ein Wartelistenplatz für dieses Pferd in diesem Slot.');
      return;
    }

    // Überprüfe, ob die Slot-Kapazität erreicht ist
    const bookingsForSlot = bookings.filter(booking => 
      isSameSlot(booking.startTime, selectedTimeSlot.start)
    );

    if (bookingsForSlot.length < facility.capacity) {
      setError('Dieser Slot ist noch verfügbar. Bitte buchen Sie stattdessen.');
      return;
    }

    try {
      await runTransaction(db, async (transaction) => {
        const waitlistRef = collection(db, 'waitlist');
        const q = query(
          waitlistRef,
          where('facilityId', '==', facility.id),
          where('horseId', '==', horseId),
          where('startTime', '==', Timestamp.fromDate(selectedTimeSlot.start)),
          limit(1)
        );

        const waitlistSnap = await getDocs(q);

        if (!waitlistSnap.empty) {
          throw new Error('Es existiert bereits ein Wartelistenplatz für dieses Pferd in diesem Slot.');
        }

        const newWaitlistEntry = {
          facilityId: facility.id,
          horseId: horseId,
          userId: user.uid,
          startTime: Timestamp.fromDate(selectedSlot.start),
          endTime: Timestamp.fromDate(selectedSlot.end),
          createdAt: Timestamp.now(),
          status: 'pending',
          userDisplayName: user.displayName || 'Unbekannt',
          horseName: bookings.find(b => b.horseId === horseId)?.horseName || 'Unbekannt'
        };

        await addDoc(waitlistRef, newWaitlistEntry);
      });

      setSuccess('Sie wurden erfolgreich zur Warteliste hinzugefügt.');
      // setIsBookingModalOpen(false); // Entfernen
    } catch (error: any) {
      console.error('Error joining waitlist:', error);
      setError(error.message || 'Wartelistenplatz konnte nicht erstellt werden.');
    }
  }, [selectedTimeSlot, facility, user, waitlistEntries, bookings, isSameSlot]);

  // Initialisiere die Daten, sobald die Komponente gemountet wird
  // Dieser Schritt ist optional, da die useEffect-Hooks bereits die Daten laden
  // Sie können diesen Abschnitt entfernen, wenn er redundant ist
  useEffect(() => {
    loadBookings();
    loadWaitlist();
  }, [loadBookings, loadWaitlist]);

  if (!facility) return null;

  return (
    <div className="space-y-4">
      {/* Header mit Zurück-Button und Facility-Name */}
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

      {/* Buchungskalender */}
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
            waitlistEntries={waitlistEntries} // Hinzugefügt
            onTimeSlotSelect={setSelectedTimeSlot}
            selectedTimeSlot={selectedTimeSlot}
            view={view}
            onCancelBooking={handleCancelBooking}
            onConfirmBooking={handleConfirmBooking}
            isManager={isManager}
            canCancelBooking={canCancelBooking}
          />
        </div>
      </div>

      {/* Buchungsmodal */}
      <BookingModal
        isOpen={isBookingModalOpen}
        onClose={() => {
          setIsBookingModalOpen(false);
          setSelectedTimeSlot(null);
          setError(null);
          setSuccess(null);
        }}
        onBook={handleBooking}
        onConfirmBooking={handleConfirmBooking}
        onCancelBooking={handleCancelBooking}
        onJoinWaitlist={handleJoinWaitlist} // Hinzugefügt
        selectedSlot={selectedTimeSlot}
        isManager={isManager}
        facility={facility}
        canCancelBooking={canCancelBooking}
        existingBookings={bookings.filter(booking => 
          selectedTimeSlot ? isSameSlot(booking.startTime, selectedTimeSlot.start) : false
        )}
        waitlistEntries={waitlistEntries.filter(entry => 
          selectedTimeSlot ? isSameSlot(entry.startTime, selectedTimeSlot.start) : false
        )} // Hinzugefügt
      />

      {/* Fehler- und Erfolgsmeldungen als Modal */}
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
