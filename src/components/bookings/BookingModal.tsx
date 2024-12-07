// src/components/BookingModal.tsx

import React, { useState, useEffect } from 'react';
import { 
  collection, query, getDocs, where, doc, getDoc, Timestamp, deleteDoc, addDoc, updateDoc, runTransaction, limit 
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { X, CheckCircle } from 'lucide-react';
import { isSameDay, startOfDay, endOfDay, subMinutes } from 'date-fns';
import { createNotification, BookingPendingConfirmationNotification } from '../../utils/notifications';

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

interface Horse {
  id: string;
  name: string;
  breed?: string;
  owner: {
    id: string;
    email: string;
  };
  booking: Booking | null;
  waitlist: Booking[];
  userHasAccess: boolean; // Neue Eigenschaft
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
  facility: {
    id: string;
    name: string;
    bookingSettings: {
      minBookingNotice: number; // in Minuten
      defaultDuration: number; // in Minuten
    };
    capacity: number;
  };
  canCancelBooking: (booking: Booking) => Promise<boolean>;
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
  canCancelBooking
}) => {
  const { user } = useAuth();
  const [horses, setHorses] = useState<Horse[]>([]);
  const [filteredHorses, setFilteredHorses] = useState<Horse[]>([]);
  const [selectedHorse, setSelectedHorse] = useState<Horse | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isMobile, setIsMobile] = useState<boolean>(window.innerWidth < 640);
  const [localWaitlistEntries, setLocalWaitlistEntries] = useState<Booking[]>([]);
  const [isSlotFull, setIsSlotFull] = useState<boolean>(false);
  const [cancelPermissions, setCancelPermissions] = useState<{ [key: string]: boolean }>({});
  const [hasWaitlistEntry, setHasWaitlistEntry] = useState<boolean>(false); // Neue State-Variable

  // Überwache die Fenstergröße für responsive Design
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
      loadAllData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, selectedSlot, facility]);

  // Funktion zum Laden aller notwendigen Daten
  const loadAllData = async () => {
    if (!isOpen || !selectedSlot || !facility?.id) return;
    setLoading(true);
    setError(null);
    try {
      await loadHorses();
      await loadSlotBookings();
      await loadWaitlistForSlot();
      await checkCapacity();
      await computeCancelPermissions();
    } catch (err: any) {
      console.error("Fehler beim Laden der Daten:", err);
      setError(err.message || 'Daten konnten nicht geladen werden');
    }
    setLoading(false);
  };

  // Lade alle Pferde aus Firestore
  const loadHorses = async () => {
    try {
      const horsesSnap = await getDocs(collection(db, 'horses'));
      const horsesData = horsesSnap.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as any[];

      const horsesList: Horse[] = await Promise.all(
        horsesData.map(async (h) => {
          // Bestimme, ob der Benutzer der Eigentümer ist
          const isOwner = h.owner.id === user?.uid;

          // Bestimme, ob der Benutzer ein genehmigter Co-Rider ist
          const isApprovedCoRider = h.coRiders?.[user?.uid]?.status === 'approved';

          return {
            ...h,
            booking: null,
            waitlist: [],
            userHasAccess: isOwner || isApprovedCoRider || isManager
          };
        })
      );

      setHorses(horsesList);
      setFilteredHorses(horsesList);
    } catch (err: any) {
      console.error("Fehler beim Laden der Pferde:", err);
      throw err; // Weiterwerfen, damit loadAllData den Fehler auffängt
    }
  };

  // Lade alle Buchungen für den ausgewählten Slot
  const loadSlotBookings = async () => {
    if (!selectedSlot || !facility?.id) return;

    try {
      const bookingsRef = collection(db, 'bookings');
      const dayStart = Timestamp.fromDate(startOfDay(selectedSlot.start));
      const dayEnd = Timestamp.fromDate(endOfDay(selectedSlot.start));

      const q = query(
        bookingsRef,
        where('facilityId', '==', facility.id),
        where('startTime', '>=', dayStart),
        where('startTime', '<=', dayEnd)
      );

      const bookingsSnap = await getDocs(q);
      const slotBookings: Booking[] = [];
      let hasPendingConfirmation = false; // Flag für pending-confirmation Buchungen

      for (const docSnap of bookingsSnap.docs) {
        const data = docSnap.data();
        const bookingStart = data.startTime.toDate();
        if (
          isSameDay(bookingStart, selectedSlot.start) &&
          bookingStart.getHours() === selectedSlot.start.getHours() &&
          bookingStart.getMinutes() === selectedSlot.start.getMinutes()
        ) {
          let b: Booking = {
            id: docSnap.id,
            horseId: data.horseId,
            userId: data.userId,
            userDisplayName: data.userId,
            status: data.status,
            startTime: bookingStart,
            endTime: data.endTime.toDate()
          };

          // Benutzer- und Pferdenamen laden
          const userDoc = await getDoc(doc(db, 'users', b.userId));
          if (userDoc.exists()) {
            const uData = userDoc.data();
            b.userDisplayName = uData.name || uData.email || b.userId;
          }

          const horseDoc = await getDoc(doc(db, 'horses', b.horseId));
          if (horseDoc.exists()) {
            const hData = horseDoc.data();
            b.horseName = hData.name || b.horseId;
          }

          // Berechne und prüfe die confirmationDeadline
          if (data.confirmationDeadline) {
            const deadline = data.confirmationDeadline.toDate();
            if (b.status === 'pending-confirmation' && new Date() > deadline) {
              // Frist abgelaufen, Buchung löschen
              await deleteDoc(doc(db, 'bookings', b.id));
              console.log(`Buchung ${b.id} wurde aufgrund abgelaufener Frist gelöscht.`);
              continue; 
            } else {
              b.confirmationDeadline = deadline;
              if (b.status === 'pending-confirmation') {
                hasPendingConfirmation = true;
              }
            }
          }

          slotBookings.push(b);
        }
      }

      // Weise die Buchungen den Pferden zu
      setHorses(prevHorses => {
        return prevHorses.map(horse => {
          const bookingForHorse = slotBookings.find(b => b.horseId === horse.id);
          return {
            ...horse,
            booking: bookingForHorse || null
          };
        });
      });

      setFilteredHorses(prevFiltered => {
        return prevFiltered.map(horse => {
          const bookingForHorse = slotBookings.find(b => b.horseId === horse.id);
          return {
            ...horse,
            booking: bookingForHorse || null
          };
        });
      });

      // Setze hasWaitlistEntry basierend nur auf die Wartelisten-Einträge (nicht auf pending-confirmation)
      const existingWaitlistEntries = await getWaitlistEntriesCount();
      setHasWaitlistEntry(existingWaitlistEntries >= 1);
    } catch (err: any) {
      console.error("Fehler beim Laden der Buchungen:", err);
      throw err; // Weiterwerfen, damit loadAllData den Fehler auffängt
    }
  };

  // Funktion zum Zählen der Wartelisten-Einträge für den Slot
  const getWaitlistEntriesCount = async (): Promise<number> => {
    if (!selectedSlot || !facility?.id) return 0;

    try {
      let count = 0;

      if (isManager) {
        // Manager können alle Waitlist-Einträge für den Slot sehen
        const qManager = query(
          collection(db, 'waitlist'),
          where('facilityId', '==', facility.id),
          where('startTime', '==', Timestamp.fromDate(selectedSlot.start))
        );

        const managerSnap = await getDocs(qManager);
        count += managerSnap.size;
      } else {
        // Benutzer-spezifische Waitlist-Einträge
        const qUser = query(
          collection(db, 'waitlist'),
          where('facilityId', '==', facility.id),
          where('startTime', '==', Timestamp.fromDate(selectedSlot.start)),
          where('userId', '==', user?.uid)
        );

        const userSnap = await getDocs(qUser);
        const userWaitlist = userSnap.size;
        count += userWaitlist;

        // Waitlist-Einträge für Pferde, auf die der Benutzer Zugriff hat
        const accessibleHorseIds = horses
          .filter(horse => horse.userHasAccess)
          .map(horse => horse.id);

        if (accessibleHorseIds.length > 0) {
          // Firestore 'in' Operator unterstützt bis zu 10 Elemente
          const chunks = [];
          const chunkSize = 10;
          for (let i = 0; i < accessibleHorseIds.length; i += chunkSize) {
            chunks.push(accessibleHorseIds.slice(i, i + chunkSize));
          }

          for (const chunk of chunks) {
            const qHorse = query(
              collection(db, 'waitlist'),
              where('facilityId', '==', facility.id),
              where('startTime', '==', Timestamp.fromDate(selectedSlot.start)),
              where('horseId', 'in', chunk)
            );

            const horseSnap = await getDocs(qHorse);
            count += horseSnap.size;
          }
        }
      }

      return count;
    } catch (err: any) {
      console.error("Fehler beim Zählen der Wartelisten-Einträge:", err);
      throw err;
    }
  };

  // Lade die Warteliste für den ausgewählten Slot
  const loadWaitlistForSlot = async () => {
    if (!selectedSlot || !facility?.id || !isOpen) {
      setLocalWaitlistEntries([]);
      setHasWaitlistEntry(false);
      return;
    }

    const waitlistRef = collection(db, 'waitlist');

    let waitlistEntries: Booking[] = [];

    try {
      if (isManager) {
        // Manager können alle Waitlist-Einträge für den Slot sehen
        const qManager = query(
          waitlistRef,
          where('facilityId', '==', facility.id),
          where('startTime', '==', Timestamp.fromDate(selectedSlot.start))
        );

        const managerSnap = await getDocs(qManager);
        waitlistEntries = managerSnap.docs.map(docSnap => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            horseId: data.horseId,
            userId: data.userId,
            userDisplayName: data.userId,
            status: 'waitlist',
            startTime: data.startTime.toDate(),
            endTime: data.endTime.toDate(),
            createdAt: data.createdAt?.toDate() || new Date()
          };
        });
      } else {
        // Benutzer können nur ihre eigenen Waitlist-Einträge und die Waitlist-Einträge von Pferden, auf die sie Zugriff haben, sehen
        // 1. Fetch user-specific waitlist entries
        const qUser = query(
          waitlistRef,
          where('facilityId', '==', facility.id),
          where('startTime', '==', Timestamp.fromDate(selectedSlot.start)),
          where('userId', '==', user?.uid)
        );

        const userSnap = await getDocs(qUser);
        const userWaitlist = userSnap.docs.map(docSnap => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            horseId: data.horseId,
            userId: data.userId,
            userDisplayName: data.userId,
            status: 'waitlist',
            startTime: data.startTime.toDate(),
            endTime: data.endTime.toDate(),
            createdAt: data.createdAt?.toDate() || new Date()
          };
        });

        // 2. Fetch waitlist entries for horses the user has access to
        const accessibleHorseIds = horses
          .filter(horse => horse.userHasAccess)
          .map(horse => horse.id);

        let horseWaitlist: Booking[] = [];

        if (accessibleHorseIds.length > 0) {
          // Firestore 'in' Operator unterstützt bis zu 10 Elemente
          const chunks = [];
          const chunkSize = 10;
          for (let i = 0; i < accessibleHorseIds.length; i += chunkSize) {
            chunks.push(accessibleHorseIds.slice(i, i + chunkSize));
          }

          for (const chunk of chunks) {
            const qHorse = query(
              waitlistRef,
              where('facilityId', '==', facility.id),
              where('startTime', '==', Timestamp.fromDate(selectedSlot.start)),
              where('horseId', 'in', chunk)
            );

            const horseSnap = await getDocs(qHorse);
            const currentHorseWaitlist = horseSnap.docs.map(docSnap => {
              const data = docSnap.data();
              return {
                id: docSnap.id,
                horseId: data.horseId,
                userId: data.userId,
                userDisplayName: data.userId,
                status: 'waitlist',
                startTime: data.startTime.toDate(),
                endTime: data.endTime.toDate(),
                createdAt: data.createdAt?.toDate() || new Date()
              };
            });

            horseWaitlist = horseWaitlist.concat(currentHorseWaitlist);
          }
        }

        waitlistEntries = waitlistEntries.concat(userWaitlist, horseWaitlist);
      }

      // Entferne doppelte Einträge (falls vorhanden)
      const uniqueWaitlistEntries = Array.from(new Map(waitlistEntries.map(entry => [entry.id, entry])).values());

      // Filtere und bearbeite die Einträge
      const processedWaitlist: Booking[] = await Promise.all(
        uniqueWaitlistEntries.map(async (entry) => {
          // Benutzer- und Pferdenamen laden
          const userDoc = await getDoc(doc(db, 'users', entry.userId));
          if (userDoc.exists()) {
            const uData = userDoc.data();
            entry.userDisplayName = uData.name || uData.email || entry.userId;
          }

          const horseDoc = await getDoc(doc(db, 'horses', entry.horseId));
          if (horseDoc.exists()) {
            const hData = horseDoc.data();
            entry.horseName = hData.name || entry.horseId;
          }

          return entry;
        })
      );

      // Sortiere die Warteliste nach Erstellungszeit
      processedWaitlist.sort((a, b) => (a.createdAt!.getTime() - b.createdAt!.getTime()));

      setLocalWaitlistEntries(processedWaitlist);

      // Setze hasWaitlistEntry basierend nur auf die Wartelisten-Einträge
      const existingWaitlistEntries = processedWaitlist.length;
      setHasWaitlistEntry(existingWaitlistEntries >= 1);
    } catch (err: any) {
      console.error("Fehler beim Laden der Warteliste:", err);
      setError(err.message || 'Wartelisten-Einträge konnten nicht geladen werden');
      setLocalWaitlistEntries([]);
      setHasWaitlistEntry(false);
    }
  };

  // Überprüfe die Kapazität des Slots
  const checkCapacity = async () => {
    if (!selectedSlot || !facility?.id || !isOpen) return;

    try {
      const facilityDoc = await getDoc(doc(db, 'facilities', facility.id));
      if (!facilityDoc.exists()) {
        setIsSlotFull(false);
        return;
      }

      const facilityData = facilityDoc.data();
      const capacity = facilityData.capacity || 1;

      const bookingsRef = collection(db, 'bookings');
      const dayStart = Timestamp.fromDate(startOfDay(selectedSlot.start));
      const dayEnd = Timestamp.fromDate(endOfDay(selectedSlot.start));

      const q = query(
        bookingsRef,
        where('facilityId', '==', facility.id),
        where('startTime', '>=', dayStart),
        where('startTime', '<=', dayEnd)
      );

      const bookingsSnap = await getDocs(q);
      const overlappingBookings = bookingsSnap.docs.filter(docSnap => {
        const bookingData = docSnap.data();
        const bookingStart = bookingData.startTime.toDate();
        return isSameDay(bookingStart, selectedSlot.start) &&
               bookingStart.getHours() === selectedSlot.start.getHours() &&
               bookingStart.getMinutes() === selectedSlot.start.getMinutes() &&
               (bookingData.status === 'confirmed' || bookingData.status === 'pending-confirmation');
      });

      setIsSlotFull(overlappingBookings.length >= capacity);
    } catch (err: any) {
      console.error("Fehler beim Überprüfen der Kapazität:", err);
      setError(err.message || 'Kapazität konnte nicht überprüft werden');
    }
  };

  // Berechne die Berechtigungen zum Stornieren
  const computeCancelPermissions = async () => {
    const permissions: { [key: string]: boolean } = {};
    for (const horse of horses) {
      if (horse.booking) {
        permissions[horse.id] = await canCancelBooking(horse.booking);
      } else {
        permissions[horse.id] = false;
      }
    }
    setCancelPermissions(permissions);
  };

  // Handle für die Bestätigung einer Buchung
  const handleSubmit = async () => {
    if (!selectedHorse) return;
    try {
      await onBook(selectedHorse.id);
      onClose();
    } catch (error: any) {
      console.error('Error creating booking:', error);
      setError(error.message || 'Die Buchung konnte nicht erstellt werden');
    }
  };

  // Handle für das Hinzufügen zur Warteliste
  const handleJoinWaitlist = async () => {
    if (!selectedHorse || !selectedHorse.userHasAccess || !onJoinWaitlist) return;

    // Überprüfe, ob bereits ein Wartelistenplatz existiert
    if (hasWaitlistEntry) {
      setError('Es existiert bereits ein Wartelistenplatz für diesen Slot.');
      return;
    }

    // **Überprüfung: Pferd darf keine pending-confirmation Buchung haben**
    if (selectedHorse.booking?.status === 'pending-confirmation') {
      setError('Dieses Pferd hat bereits eine unbestätigte Buchung und kann nicht erneut auf die Warteliste gesetzt werden.');
      return;
    }

    try {
      // Logge die Daten, die hinzugefügt werden
      const newWaitlistEntry = {
        facilityId: facility.id,
        horseId: selectedHorse.id,
        userId: user?.uid || 'unknown',
        startTime: selectedSlot.start,
        endTime: selectedSlot.end,
        createdAt: new Date()
      };
      console.log('Attempting to join waitlist with data:', newWaitlistEntry);

      // Verwende eine Firestore-Transaktion, um Race Conditions zu vermeiden
      await runTransaction(db, async (transaction) => {
        const waitlistRef = collection(db, 'waitlist');
        const q = query(
          waitlistRef,
          where('facilityId', '==', facility.id),
          where('startTime', '==', Timestamp.fromDate(selectedSlot.start)),
          limit(1)
        );

        const waitlistSnap = await getDocs(q);

        // Prüfe nur auf vorhandene Wartelisten-Einträge
        if (!waitlistSnap.empty) {
          throw new Error('Es existiert bereits ein Wartelistenplatz für diesen Slot.');
        }

        // Füge den Wartelistenplatz hinzu
        const firestoreWaitlistEntry = {
          facilityId: facility.id,
          horseId: selectedHorse.id,
          userId: user?.uid || 'unknown',
          startTime: Timestamp.fromDate(selectedSlot.start),
          endTime: Timestamp.fromDate(selectedSlot.end),
          createdAt: Timestamp.now()
        };

        // Logge die Daten, bevor sie hinzugefügt werden
        console.log('Adding waitlist entry to Firestore:', firestoreWaitlistEntry);

        await addDoc(waitlistRef, firestoreWaitlistEntry);
      });

      // Lade die aktualisierte Warteliste
      await loadWaitlistForSlot();
      await loadSlotBookings();
      await checkCapacity();
      await computeCancelPermissions();
    } catch (error: any) {
      console.error('Error joining waitlist:', error);
      setError(error.message || 'Wartelistenplatz konnte nicht erstellt werden');
    }
  };

  // Handle für das Stornieren einer Buchung
  const handleCancelBookingInternal = async (booking: Booking) => {
    try {
      await onCancelBooking(booking);

      await loadWaitlistForSlot();
      await loadSlotBookings();
      await checkCapacity();

      if (localWaitlistEntries.length > 0) {
        const nextInLine = localWaitlistEntries[0];
        const minBookingNotice = facility.bookingSettings.minBookingNotice; // in Minuten

        // Berechne die confirmationDeadline als slot.start - minBookingNotice
        const confirmationDeadline = subMinutes(selectedSlot.start, minBookingNotice);
        console.log(`MinBookingNotice: ${minBookingNotice} Minuten`);
        console.log(`ConfirmationDeadline: ${confirmationDeadline}`);

        const now = new Date();
        if (now > confirmationDeadline) {
          setError('Die Frist zur Bestätigung ist bereits abgelaufen.');
          return;
        }

        // Erstelle die neue Buchung als pending-confirmation
        const newBookingRef = await addDoc(collection(db, 'bookings'), {
          facilityId: facility.id,
          horseId: nextInLine.horseId,
          userId: nextInLine.userId,
          startTime: Timestamp.fromDate(nextInLine.startTime),
          endTime: Timestamp.fromDate(nextInLine.endTime),
          createdAt: Timestamp.now(),
          status: 'pending-confirmation',
          confirmationDeadline: Timestamp.fromDate(confirmationDeadline)
        });

        console.log('Buchung als pending-confirmation erstellt:', newBookingRef.id);

        // Erstelle eine Benachrichtigung für den Benutzer, der nachrückt
        const notification: BookingPendingConfirmationNotification = {
          type: 'BOOKING_PENDING_CONFIRMATION',
          bookingId: newBookingRef.id,
          facilityName: facility.name, // Stelle sicher, dass facility einen Namen hat
          horseName: nextInLine.horseName,
          startTime: nextInLine.startTime,
          createdAt: new Date(),
          recipientId: nextInLine.userId,
          priority: 'high'
        };

        await createNotification(notification);

        // Entferne den Wartelisten-Eintrag
        await deleteDoc(doc(db, 'waitlist', nextInLine.id));

        await loadWaitlistForSlot(); // Aktualisiere die Warteliste
        await loadSlotBookings();
        await checkCapacity();
        await computeCancelPermissions();
      } else {
        await computeCancelPermissions();
      }

    } catch (error: any) {
      console.error('Error canceling booking:', error);
      setError(error.message || 'Buchung konnte nicht storniert werden');
    }
  };

  // Handle für das Stornieren eines Wartelisten-Eintrags
  const handleCancelWaitlistEntryInternal = async (waitlistId: string) => {
    try {
      await deleteDoc(doc(db, 'waitlist', waitlistId));
      setLocalWaitlistEntries(prev => prev.filter(entry => entry.id !== waitlistId));
      setHasWaitlistEntry(false); // Aktualisiere den Status
    } catch (error: any) {
      console.error('Error canceling waitlist entry:', error);
      setError(error.message || 'Wartelistenplatz konnte nicht storniert werden');
    }
  };

  // Handle für das Bestätigen einer pending-confirmation Buchung
  const handleConfirmPendingBooking = async (booking: Booking) => {
    if (!booking.confirmationDeadline) {
      setError('Keine Bestätigungsfrist definiert.');
      return;
    }

    const now = new Date();
    if (now > booking.confirmationDeadline) {
      setError('Die Frist zur Bestätigung ist abgelaufen.');
      await deleteDoc(doc(db, 'bookings', booking.id));
      await loadSlotBookings();
      await checkCapacity();
      await computeCancelPermissions();
      return;
    }

    // Bestätigen
    try {
      await updateDoc(doc(db, 'bookings', booking.id), { status: 'confirmed' });
      await loadSlotBookings();
      await checkCapacity();
      await computeCancelPermissions();
      setError(null);
    } catch (err: any) {
      console.error('Error confirming pending booking:', err);
      setError(err.message || 'Buchung konnte nicht bestätigt werden');
    }
  };

  // Filtere die Pferde basierend auf dem Suchbegriff
  useEffect(() => {
    if (searchTerm) {
      const filtered = horses.filter(horse =>
        horse.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        horse.owner.email.toLowerCase().includes(searchTerm.toLowerCase())
      );
      setFilteredHorses(filtered);
    } else {
      setFilteredHorses(horses);
    }
  }, [searchTerm, horses]);

  if (!isOpen || !selectedSlot) return null;

  return (
    <div className="fixed inset-0 bg-gray-500 bg-opacity-75 z-[99999] overflow-hidden">
      <div
        className={`
          min-h-full
          ${isMobile ? 'h-full' : 'py-6'}
          flex items-center justify-center
        `}
      >
        <div
          className={`
            w-full
            ${isMobile ? 'h-full' : 'max-h-[calc(100vh-3rem)]'}
            ${isMobile ? '' : 'max-w-lg'}
            bg-white dark:bg-gray-800
            ${isMobile ? 'rounded-none' : 'rounded-lg shadow-xl'}
            flex flex-col
            relative
          `}
        >
          {/* Header */}
          <div className="flex-shrink-0 flex justify-between items-center p-4 border-b border-gray-200 dark:border-gray-700">
            <h3 className="text-lg font-medium text-gray-900 dark:text-white">Buchungsübersicht</h3>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-500 dark:hover:text-gray-300 transition-colors"
            >
              <X className="h-6 w-6" />
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            <div className="bg-blue-50 dark:bg-blue-900/50 rounded-md p-4">
              <p className="text-sm font-medium text-blue-900 dark:text-blue-100">
                {selectedSlot.start.toLocaleDateString('de-DE', {
                  weekday: 'long',
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric'
                })}
              </p>
              <p className="mt-1 text-sm text-blue-700 dark:text-blue-200">
                {selectedSlot.start.toLocaleTimeString('de-DE', {
                  hour: '2-digit',
                  minute: '2-digit'
                })} Uhr
                <span className="ml-2 text-xs">
                  ({facility.bookingSettings.defaultDuration} Minuten)
                </span>
              </p>
            </div>

            <div>
              <div className="relative">
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="block w-full pl-3 pr-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md text-gray-900 dark:text-white bg-white dark:bg-gray-700 placeholder-gray-500 dark:placeholder-gray-400 focus:outline-none focus:ring-indigo-500 focus:border-indigo-500"
                  placeholder="Pferd oder Besitzer suchen..."
                />
              </div>

              <div className="mt-4 space-y-2">
                {loading ? (
                  <div className="text-center py-4">
                    <div className="text-gray-500 dark:text-gray-400">Lädt...</div>
                  </div>
                ) : filteredHorses.length === 0 ? (
                  <p className="text-sm text-gray-500 dark:text-gray-400 text-center py-4">
                    Keine Pferde verfügbar
                  </p>
                ) : (
                  filteredHorses.map(horse => {
                    const booking = horse.booking;
                    let statusText = '';
                    let actionButton = null;
                    let cancelButton = null;

                    if (booking) {
                      // pending-confirmation Logik
                      if (booking.status === 'pending-confirmation') {
                        if (booking.confirmationDeadline && new Date() <= booking.confirmationDeadline) {
                          const deadlineFormatted = booking.confirmationDeadline.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
                          statusText = `(Nachrückend, bitte bis ${deadlineFormatted} übernehmen)`;
                          // Nur der betreffende Nutzer darf übernehmen
                          if (user?.uid === booking.userId) {
                            actionButton = (
                              <button
                                onClick={() => handleConfirmPendingBooking(booking)}
                                className="px-3 py-1 text-sm font-medium text-green-600 dark:text-green-400 hover:bg-green-50 dark:hover:bg-green-900 rounded"
                              >
                                Übernehmen
                              </button>
                            );
                          }
                        } else {
                          statusText = '(Frist abgelaufen)';
                        }
                      } else if (booking.status === 'pending' && (isManager || horse.userHasAccess)) {
                        actionButton = (
                          <button
                            onClick={() => onConfirmBooking(booking)}
                            className="mr-2 p-1.5 rounded-full text-green-600 hover:text-green-700 dark:text-green-400 dark:hover:text-green-300 hover:bg-green-100 dark:hover:bg-green-900/50"
                            title="Buchung bestätigen"
                          >
                            <CheckCircle className="h-4 w-4" />
                          </button>
                        );
                      }

                      if (booking.status === 'confirmed') {
                        statusText = `(Gebucht von ${booking.userDisplayName})`;
                      }

                      // X Button nur anzeigen, wenn der Benutzer die Berechtigung zum Stornieren hat
                      if (cancelPermissions[horse.id]) {
                        cancelButton = (
                          <button
                            onClick={() => handleCancelBookingInternal(booking)}
                            className="p-1.5 rounded-full hover:bg-red-100 dark:hover:bg-red-900/50"
                            title="Buchung stornieren"
                          >
                            <X className="h-4 w-4 text-red-600 dark:text-red-400" />
                          </button>
                        );
                      }
                    }

                    return (
                      <div
                        key={horse.id}
                        className={`w-full px-4 py-3 rounded-md transition-colors ${
                          selectedHorse?.id === horse.id
                            ? 'bg-indigo-50 dark:bg-indigo-900/50 border-2 border-indigo-500 dark:border-indigo-400'
                            : 'border border-gray-300 dark:border-gray-600'
                        } ${horse.booking ? 'bg-gray-50 dark:bg-gray-700' : ''}`}
                      >
                        <div className="flex justify-between items-center">
                          <div className="flex-1">
                            <div className="flex items-center justify-between">
                              <span className="font-medium text-gray-900 dark:text-white">
                                {horse.name}
                              </span>
                              {statusText && (
                                <span className="ml-2 text-sm text-gray-500 dark:text-gray-400">
                                  {statusText}
                                </span>
                              )}
                            </div>
                            <span className="text-sm text-gray-500 dark:text-gray-400">
                              {horse.owner.email}
                            </span>
                          </div>
                          <div className="ml-4 flex items-center space-x-2">
                            {!horse.booking && horse.userHasAccess && (
                              <button
                                onClick={() => setSelectedHorse(horse)}
                                className="px-3 py-1 text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900 rounded"
                              >
                                Auswählen
                              </button>
                            )}
                            {actionButton}
                            {cancelButton}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Warteliste */}
              {localWaitlistEntries.length > 0 && (
                <div className="mt-6">
                  <h4 className="text-md font-medium text-yellow-700 dark:text-yellow-300">Warteliste</h4>
                  <ul className="mt-2 space-y-2 max-h-40 overflow-y-auto">
                    {localWaitlistEntries.map(entry => (
                      <li key={entry.id} className="flex justify-between items-center p-3 bg-yellow-100 dark:bg-yellow-800 rounded-md">
                        <div className="flex flex-col">
                          <span className="font-semibold text-gray-900 dark:text-white">{entry.userDisplayName}</span>
                          <span className="text-sm text-gray-700 dark:text-gray-300">
                            Pferd: {entry.horseName}
                          </span>
                          <span className="text-sm text-gray-500 dark:text-gray-400">
                            Zeit: {entry.startTime.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr
                          </span>
                        </div>
                        <button
                          onClick={() => handleCancelWaitlistEntryInternal(entry.id)}
                          className="text-red-500 dark:text-red-300 hover:text-red-600 dark:hover:text-red-400 text-xs"
                          title="Wartelistenplatz stornieren"
                        >
                          Stornieren
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Fehleranzeige */}
              {error && (
                <div className="mt-4 p-4 bg-red-50 dark:bg-red-900/50 rounded-md">
                  <p className="text-sm text-red-700 dark:text-red-200">{error}</p>
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div className="sticky bottom-0 bg-gray-50 dark:bg-gray-700 border-t border-gray-200 dark:border-gray-600 p-4">
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-md shadow-sm text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
              >
                Abbrechen
              </button>
              {isSlotFull ? (
                <button
                  onClick={handleJoinWaitlist}
                  disabled={!selectedHorse || hasWaitlistEntry || (selectedHorse?.booking?.status === 'pending-confirmation')}
                  className={`w-full sm:w-auto px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white 
                    ${selectedHorse && selectedHorse.userHasAccess && !hasWaitlistEntry && (selectedHorse?.booking?.status !== 'pending-confirmation')
                      ? 'bg-yellow-600 hover:bg-yellow-700 dark:bg-yellow-500 dark:hover:bg-yellow-600'
                      : 'bg-gray-300 dark:bg-gray-600 cursor-not-allowed'
                    }`}
                >
                  Auf Warteliste setzen
                </button>
              ) : (
                <button
                  onClick={handleSubmit}
                  disabled={!selectedHorse}
                  className={`w-full sm:w-auto px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white 
                    ${selectedHorse
                      ? 'bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600'
                      : 'bg-gray-300 dark:bg-gray-600 cursor-not-allowed'
                    }`}
                >
                  Buchung bestätigen
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
