// src/components/BookingModal.tsx

import React, { useState, useEffect } from 'react';
import { 
  collection, query, getDocs, where, doc, getDoc, Timestamp, deleteDoc, addDoc, updateDoc 
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { X, CheckCircle } from 'lucide-react';
import { isSameDay, startOfDay, endOfDay } from 'date-fns';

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
}

interface BookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBook: (horseId: string) => Promise<void>;
  onConfirmBooking: (booking: Booking) => Promise<void>;
  onCancelBooking: (booking: Booking) => Promise<void>;
  onJoinWaitlist?: (horseId: string) => Promise<void>;
  selectedSlot: { start: Date; end: Date } | null;
  existingBookings?: Booking[];
  isManager: boolean;
  facility: any;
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
  existingBookings = [],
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
  const [cancelPermissions, setCancelPermissions] = useState<{ [key: string]: boolean }>({});
  const [isMobile, setIsMobile] = useState<boolean>(window.innerWidth < 640);

  const [localWaitlistEntries, setLocalWaitlistEntries] = useState<Booking[]>([]);
  const [isSlotFull, setIsSlotFull] = useState<boolean>(false);
  const [pendingBooking, setPendingBooking] = useState<Booking | null>(null);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 640);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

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

  useEffect(() => {
    if (isOpen) {
      setSelectedHorse(null);
      setSearchTerm('');
      setError(null);
    }
  }, [isOpen]);

  // Lade Pferde
  useEffect(() => {
    const loadHorses = async () => {
      if (!user || !isOpen) return;

      try {
        setLoading(true);
        setError(null);

        const horsesRef = collection(db, 'horses');
        const qHorses = query(horsesRef);
        const horsesSnap = await getDocs(qHorses);
        const horsesData = horsesSnap.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        }));

        const confirmedBookings = existingBookings.filter(booking => booking.status === 'confirmed');
        const waitlistBookings = existingBookings.filter(booking => booking.status === 'waitlist');

        const bookingsMap = new Map();
        confirmedBookings.forEach(booking => {
          const processedBooking = {
            ...booking,
            startTime: booking.startTime instanceof Date
              ? booking.startTime
              : booking.startTime.toDate()
          };
          bookingsMap.set(booking.horseId, processedBooking);
        });

        const waitlistMap = new Map();
        waitlistBookings.forEach(booking => {
          if (!waitlistMap.has(booking.horseId)) {
            waitlistMap.set(booking.horseId, []);
          }
          waitlistMap.get(booking.horseId).push(booking);
        });

        const isOwnerOrManagerOrCoRider = (horse: any) => {
          const isOwner = horse.owner.id === user.uid;
          const isApprovedCoRider = horse.coRiders?.[user.uid]?.status === 'approved';
          return isManager || isOwner || isApprovedCoRider;
        };

        const availableHorses = horsesData.filter((horse: any) => {
          const isBooked = bookingsMap.has(horse.id);
          return isBooked || isOwnerOrManagerOrCoRider(horse);
        });

        const horsesWithBookings: Horse[] = availableHorses.map((horse: any) => ({
          ...horse,
          booking: bookingsMap.get(horse.id) || null,
          waitlist: waitlistMap.get(horse.id) || []
        })).sort((a, b) => {
          const aIsBooked = !!a.booking;
          const bIsBooked = !!b.booking;
          if (aIsBooked && !bIsBooked) return 1;
          if (!aIsBooked && bIsBooked) return -1;
          return 0;
        });

        const permissions: { [key: string]: boolean } = {};
        await Promise.all(
          horsesWithBookings
            .filter(h => h.booking)
            .map(async h => {
              permissions[h.id] = await canCancelBooking(h.booking!);
            })
        );

        setCancelPermissions(permissions);
        setHorses(horsesWithBookings);
        setFilteredHorses(horsesWithBookings);
        setLoading(false);
      } catch (error) {
        console.error('Error loading horses:', error);
        setError('Pferde konnten nicht geladen werden');
        setLoading(false);
      }
    };

    loadHorses();
  }, [user, isManager, isOpen, existingBookings, canCancelBooking]);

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

  const loadWaitlistForSlot = async () => {
    if (!selectedSlot || !facility || !facility.id || !isOpen) {
      setLocalWaitlistEntries([]);
      return;
    }

    try {
      const waitlistRef = collection(db, 'waitlist');
      const dayStart = Timestamp.fromDate(startOfDay(selectedSlot.start));
      const dayEnd = Timestamp.fromDate(endOfDay(selectedSlot.start));

      const qWaitlist = query(
        waitlistRef,
        where('facilityId', '==', facility.id),
        where('startTime', '>=', dayStart),
        where('startTime', '<=', dayEnd)
      );

      const waitlistSnap = await getDocs(qWaitlist);
      let slotWaitlist = waitlistSnap.docs.map(docSnap => {
        const data = docSnap.data();
        const wStart = data.startTime.toDate();
        const wEnd = data.endTime.toDate();
        if (
          isSameDay(wStart, selectedSlot.start) &&
          wStart.getHours() === selectedSlot.start.getHours() &&
          wStart.getMinutes() === selectedSlot.start.getMinutes()
        ) {
          return {
            id: docSnap.id,
            ...data,
            startTime: wStart,
            endTime: wEnd,
            createdAt: data.createdAt?.toDate() || new Date()
          } as Booking;
        }
        return null;
      }).filter(entry => entry !== null) as Booking[];

      // Sortiere nach createdAt
      slotWaitlist.sort((a, b) => (a.createdAt!.getTime() - b.createdAt!.getTime()));

      // Benutzername laden
      for (let i = 0; i < slotWaitlist.length; i++) {
        const entry = slotWaitlist[i];
        const userDocRef = doc(db, 'users', entry.userId);
        const userDocSnap = await getDoc(userDocRef);
        let displayName = entry.userId;
        if (userDocSnap.exists()) {
          const userData = userDocSnap.data();
          displayName = userData.name || userData.email || entry.userId;
        }
        entry.userDisplayName = displayName;
      }

      // Pferdenamen laden
      for (let i = 0; i < slotWaitlist.length; i++) {
        const entry = slotWaitlist[i];
        const horseRef = doc(db, 'horses', entry.horseId);
        const horseSnap = await getDoc(horseRef);
        let horseName = entry.horseId;
        if (horseSnap.exists()) {
          const horseData = horseSnap.data();
          horseName = horseData.name || entry.horseId;
        }
        entry.horseName = horseName;
      }

      setLocalWaitlistEntries(slotWaitlist);
    } catch (err: any) {
      console.error("Fehler beim Laden der Wartelisten-Einträge:", err);
    }
  };

  const loadPendingBooking = async () => {
    if (!selectedSlot || !facility || !facility.id || !isOpen) {
      setPendingBooking(null);
      return;
    }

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
      let slotPendingBooking: Booking | null = null;

      for (const docSnap of bookingsSnap.docs) {
        const data = docSnap.data();
        const bookingStart = data.startTime.toDate();
        if (
          isSameDay(bookingStart, selectedSlot.start) &&
          bookingStart.getHours() === selectedSlot.start.getHours() &&
          bookingStart.getMinutes() === selectedSlot.start.getMinutes() &&
          data.status === 'pending-confirmation'
        ) {
          slotPendingBooking = {
            id: docSnap.id,
            ...data,
            startTime: bookingStart,
            endTime: data.endTime.toDate(),
            confirmationDeadline: data.confirmationDeadline?.toDate()
          } as Booking;
          break;
        }
      }

      // Prüfe Frist
      if (slotPendingBooking && slotPendingBooking.confirmationDeadline) {
        if (new Date() > slotPendingBooking.confirmationDeadline) {
          // Frist abgelaufen
          await deleteDoc(doc(db, 'bookings', slotPendingBooking.id));
          slotPendingBooking = null;
        }
      }

      // Falls wir den Pferdenamen laden wollen:
      if (slotPendingBooking) {
        const horseRef = doc(db, 'horses', slotPendingBooking.horseId);
        const horseSnap = await getDoc(horseRef);
        if (horseSnap.exists()) {
          const horseData = horseSnap.data();
          slotPendingBooking.horseName = horseData.name || slotPendingBooking.horseId;
        }

        // Benutzername laden
        const userRef = doc(db, 'users', slotPendingBooking.userId);
        const userSnap = await getDoc(userRef);
        if (userSnap.exists()) {
          const userData = userSnap.data();
          slotPendingBooking.userDisplayName = userData.name || userData.email || slotPendingBooking.userId;
        }
      }

      setPendingBooking(slotPendingBooking);
    } catch (err: any) {
      console.error("Fehler beim Laden der pending-confirmation Buchung:", err);
      setPendingBooking(null);
    }
  };

  const checkCapacity = async () => {
    if (!selectedSlot || !facility || !facility.id || !isOpen) return;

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
               bookingData.status === 'confirmed';
      });

      setIsSlotFull(overlappingBookings.length >= capacity);
    } catch (err: any) {
      console.error("Fehler bei Kapazitätsprüfung:", err);
      setIsSlotFull(false);
    }
  };

  useEffect(() => {
    checkCapacity();
    loadWaitlistForSlot();
    loadPendingBooking();
  }, [selectedSlot, facility, isOpen]);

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

  const handleJoinWaitlist = async () => {
    if (!selectedHorse || !onJoinWaitlist) return;
    try {
      await onJoinWaitlist(selectedHorse.id);
      // Modal offen lassen, neu laden
      await loadWaitlistForSlot();
      await checkCapacity();
      await loadPendingBooking();
    } catch (error: any) {
      console.error('Error joining waitlist:', error);
      setError(error.message || 'Wartelistenplatz konnte nicht erstellt werden');
    }
  };

  const handleCancelBookingInternal = async (booking: Booking) => {
    try {
      await onCancelBooking(booking);

      // Nach Stornierung Warteliste laden
      await loadWaitlistForSlot();

      if (localWaitlistEntries.length > 0) {
        const nextInLine = localWaitlistEntries[0]; 
        // pending-confirmation Buchung erstellen
        const now = new Date();
        const noticeMinutes = facility.bookingSettings.minBookingNotice;
        const confirmationDeadline = new Date(now.getTime() + noticeMinutes * 60 * 1000);

        const newBookingData = {
          facilityId: facility.id,
          horseId: nextInLine.horseId,
          userId: nextInLine.userId,
          startTime: Timestamp.fromDate(nextInLine.startTime),
          endTime: Timestamp.fromDate(nextInLine.endTime),
          createdAt: Timestamp.now(),
          status: 'pending-confirmation',
          confirmationDeadline: Timestamp.fromDate(confirmationDeadline)
        };

        const bookingRef = await addDoc(collection(db, 'bookings'), newBookingData);
        console.log('Buchung als pending-confirmation erstellt:', bookingRef.id);

        // Wartelisten-Eintrag löschen
        await deleteDoc(doc(db, 'waitlist', nextInLine.id));

        // Neu laden
        await loadWaitlistForSlot();
        await checkCapacity();
        await loadPendingBooking();
      } else {
        // Keine Warteliste, einfach neu laden
        await checkCapacity();
        await loadPendingBooking();
      }

    } catch (error: any) {
      console.error('Error canceling booking:', error);
      setError(error.message || 'Buchung konnte nicht storniert werden');
    }
  };

  const handleCancelWaitlistEntryInternal = async (waitlistId: string) => {
    try {
      await deleteDoc(doc(db, 'waitlist', waitlistId));
      setLocalWaitlistEntries(prev => prev.filter(entry => entry.id !== waitlistId));
    } catch (error: any) {
      console.error('Error canceling waitlist entry:', error);
      setError(error.message || 'Wartelistenplatz konnte nicht storniert werden');
    }
  };

  // Handle Übernehmen (Confirm pending-confirmation booking)
  const handleConfirmPendingBooking = async () => {
    if (!pendingBooking) return;
    if (!pendingBooking.confirmationDeadline) {
      setError('Keine Bestätigungsfrist definiert.');
      return;
    }

    const now = new Date();
    if (now > pendingBooking.confirmationDeadline) {
      // Zu spät
      setError('Die Frist zur Bestätigung ist abgelaufen.');
      // Buchung löschen
      await deleteDoc(doc(db, 'bookings', pendingBooking.id));
      await loadPendingBooking();
      await checkCapacity();
      return;
    }

    // Bestätigen
    await updateDoc(doc(db, 'bookings', pendingBooking.id), { status: 'confirmed' });
    await loadPendingBooking();
    await checkCapacity();
    setError(null);
  };

  if (!isOpen || !selectedSlot) return null;

  const showPendingConfirmationButton = pendingBooking && pendingBooking.confirmationDeadline && new Date() <= pendingBooking.confirmationDeadline;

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

            {/* Pending Confirmation Anzeige */}
            {pendingBooking && pendingBooking.status === 'pending-confirmation' && (
              <div className="p-4 bg-yellow-50 dark:bg-yellow-900/50 rounded-md">
                <p className="text-sm text-yellow-800 dark:text-yellow-100">
                  Für diesen Slot gibt es eine Buchung, die noch bestätigt werden muss:
                </p>
                <p className="text-sm text-yellow-700 dark:text-yellow-200 mt-1">
                  Benutzer: {pendingBooking.userDisplayName}<br />
                  Pferd: {pendingBooking.horseName}
                </p>
                {pendingBooking.confirmationDeadline && new Date() <= pendingBooking.confirmationDeadline ? (
                  <div className="mt-2">
                    <button
                      onClick={handleConfirmPendingBooking}
                      className="px-4 py-2 bg-green-600 text-white rounded hover:bg-green-700 dark:hover:bg-green-500 text-sm font-medium"
                    >
                      Übernehmen
                    </button>
                  </div>
                ) : (
                  <p className="text-sm text-red-600 dark:text-red-300 mt-2">
                    Die Frist zur Bestätigung ist abgelaufen oder nicht gesetzt.
                  </p>
                )}
              </div>
            )}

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
                  filteredHorses.map(horse => (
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
                            {horse.booking && (
                              <span className="ml-2 text-sm text-gray-500 dark:text-gray-400">
                                (Gebucht von {horse.booking.userDisplayName})
                              </span>
                            )}
                          </div>
                          <span className="text-sm text-gray-500 dark:text-gray-400">
                            {horse.owner.email}
                          </span>
                        </div>
                        <div className="ml-4 flex items-center">
                          {!horse.booking && (
                            <button
                              onClick={() => setSelectedHorse(horse)}
                              className="px-3 py-1 text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900 rounded"
                            >
                              Auswählen
                            </button>
                          )}
                          {horse.booking && (
                            <div className="flex items-center">
                              {horse.booking.status === 'pending' && isManager && (
                                <button
                                  onClick={() => onConfirmBooking(horse.booking)}
                                  className="mr-2 p-1.5 rounded-full text-green-600 hover:text-green-700 dark:text-green-400 dark:hover:text-green-300 hover:bg-green-100 dark:hover:bg-green-900/50"
                                  title="Buchung bestätigen"
                                >
                                  <CheckCircle className="h-4 w-4" />
                                </button>
                              )}
                              {cancelPermissions[horse.id] && horse.booking && (
                                <button
                                  onClick={() => handleCancelBookingInternal(horse.booking!)}
                                  className="p-1.5 rounded-full hover:bg-red-100 dark:hover:bg-red-900/50"
                                  title="Buchung stornieren"
                                >
                                  <X className="h-4 w-4 text-red-600 dark:text-red-400" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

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
              {!isSlotFull ? (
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
              ) : (
                <button
                  onClick={handleJoinWaitlist}
                  disabled={!selectedHorse}
                  className={`w-full sm:w-auto px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white 
                    ${selectedHorse
                      ? 'bg-yellow-600 hover:bg-yellow-700 dark:bg-yellow-500 dark:hover:bg-yellow-600'
                      : 'bg-gray-300 dark:bg-gray-600 cursor-not-allowed'
                    }`}
                >
                  Auf Warteliste setzen
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
