import React, { useState, useEffect } from 'react';
import { collection, query, getDocs, addDoc, Timestamp, deleteDoc, doc, orderBy, limit } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { X, CheckCircle } from 'lucide-react';

interface Booking {
  id: string;
  horseId: string;
  userId: string;
  userDisplayName: string;
  status: 'confirmed' | 'pending' | 'waitlist';
  slotStart: Date;
  slotEnd: Date;
  createdAt: Date;
}

interface Horse {
  id: string;
  name: string;
  breed: string;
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
  selectedSlot: { start: Date; end: Date } | null;
  existingBookings?: Booking[];
  isManager: boolean;
  facility: any;
  canCancelBooking: (booking: Booking) => Promise<boolean>;
}

export const BookingModal: React.FC<BookingModalProps> = ({
  isOpen,
  onClose,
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

  // Handle responsive design
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 640);
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Handle body overflow when modal is open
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

  // Reset state when modal opens
  useEffect(() => {
    if (isOpen) {
      setSelectedHorse(null);
      setSearchTerm('');
      setError(null);
    }
  }, [isOpen]);

  // Load horses and their bookings/waitlists
  useEffect(() => {
    const loadHorses = async () => {
      if (!user || !isOpen || !selectedSlot) return;

      try {
        setLoading(true);
        setError(null);

        const horsesRef = collection(db, 'horses');
        const horsesQueryInstance = query(horsesRef);
        const horsesSnap = await getDocs(horsesQueryInstance);
        const horsesData = horsesSnap.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as Horse[];

        // Filter and map bookings
        const confirmedBookings = existingBookings.filter(booking => booking.status === 'confirmed');
        const waitlistBookings = existingBookings.filter(booking => booking.status === 'waitlist');

        const bookingsMap = new Map<string, Booking>();
        confirmedBookings.forEach(booking => {
          bookingsMap.set(booking.horseId, booking);
        });

        const waitlistMap = new Map<string, Booking[]>();
        waitlistBookings.forEach(booking => {
          if (!waitlistMap.has(booking.horseId)) {
            waitlistMap.set(booking.horseId, []);
          }
          waitlistMap.get(booking.horseId)!.push(booking);
        });

        // Filter horses based on booking status and permissions
        const availableHorses = horsesData.filter(horse => {
          const isOwner = horse.owner.id === user.uid;
          const isApprovedCoRider = horse.coRiders?.[user.uid]?.status === 'approved';
          const isBooked = bookingsMap.has(horse.id);
          return isBooked || isManager || isOwner || isApprovedCoRider;
        });

        const horsesWithBookings: Horse[] = availableHorses.map(horse => ({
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

        // Determine cancel permissions
        const permissions: { [key: string]: boolean } = {};
        await Promise.all(
          horsesWithBookings
            .filter(horse => horse.booking)
            .map(async horse => {
              permissions[horse.id] = await canCancelBooking(horse.booking!);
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
  }, [user, isManager, isOpen, existingBookings, canCancelBooking, selectedSlot]);

  // Filter horses based on search term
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

  // Handle booking submission
  const handleSubmit = async () => {
    if (!selectedHorse || !selectedSlot || !user) return;

    console.log('Buchung erstellen mit folgenden Daten:');
    console.log('horseId:', selectedHorse.id);
    console.log('userId:', user.uid);
    console.log('userDisplayName:', user.displayName);
    console.log('status:', 'confirmed');
    console.log('slotStart:', selectedSlot.start);
    console.log('slotEnd:', selectedSlot.end);
    console.log('facilityId:', facility.id);

    try {
      const bookingsRef = collection(db, 'bookings');
      const docRef = await addDoc(bookingsRef, {
        horseId: selectedHorse.id,
        userId: user.uid,
        userDisplayName: user.displayName || 'Unbekannter Benutzer',
        status: 'confirmed',
        slotStart: Timestamp.fromDate(selectedSlot.start),
        slotEnd: Timestamp.fromDate(selectedSlot.end),
        createdAt: Timestamp.now(),
        facilityId: facility.id, // Stelle sicher, dass facility.id korrekt ist
      });

      const newBooking: Booking = {
        id: docRef.id,
        horseId: selectedHorse.id,
        userId: user.uid,
        userDisplayName: user.displayName || 'Unbekannter Benutzer',
        status: 'confirmed',
        slotStart: selectedSlot.start,
        slotEnd: selectedSlot.end,
        createdAt: new Date(),
      };

      setHorses(prevHorses =>
        prevHorses.map(horse =>
          horse.id === selectedHorse.id
            ? { ...horse, booking: newBooking }
            : horse
        )
      );

      setSelectedHorse(null);
      setSearchTerm('');
      onClose();
    } catch (error: any) {
      console.error('Error creating booking:', error);
      setError(error.message || 'Die Buchung konnte nicht erstellt werden');
    }
  };

  // Handle joining the waitlist
  const handleJoinWaitlist = async () => {
    if (!selectedHorse || !selectedSlot || !user) {
      setError('Bitte wähle ein Pferd und stelle sicher, dass du angemeldet bist.');
      return;
    }

    try {
      const waitlistsRef = collection(db, 'waitlist');
      const docRef = await addDoc(waitlistsRef, {
        horseId: selectedHorse.id,
        userId: user.uid,
        userDisplayName: user.displayName || 'Unbekannter Benutzer',
        status: 'waitlist',
        slotStart: Timestamp.fromDate(selectedSlot.start),
        slotEnd: Timestamp.fromDate(selectedSlot.end),
        createdAt: Timestamp.now(),
      });

      const newWaitlistEntry: Booking = {
        id: docRef.id,
        horseId: selectedHorse.id,
        userId: user.uid,
        userDisplayName: user.displayName || 'Unbekannter Benutzer',
        status: 'waitlist',
        slotStart: selectedSlot.start,
        slotEnd: selectedSlot.end,
        createdAt: new Date(),
      };

      setHorses(prevHorses =>
        prevHorses.map(horse =>
          horse.id === selectedHorse.id
            ? { ...horse, waitlist: [...horse.waitlist, newWaitlistEntry] }
            : horse
        )
      );

      setSelectedHorse(null);
      setSearchTerm('');
      onClose();
    } catch (error: any) {
      console.error('Error joining waitlist:', error);
      setError(error.message || 'Wartelistenplatz konnte nicht erstellt werden');
    }
  };

  // Handle canceling a booking
  const handleCancelBooking = async (booking: Booking) => {
    try {
      // Lösche die Buchung aus Firestore
      await deleteDoc(doc(db, 'bookings', booking.id));

      // Prüfe die Warteliste und promote den ersten Eintrag, falls vorhanden
      const waitlistQuery = query(
        collection(db, 'waitlist'),
        where('horseId', '==', booking.horseId),
        orderBy('createdAt', 'asc'),
        limit(1)
      );
      const waitlistSnap = await getDocs(waitlistQuery);

      if (!waitlistSnap.empty) {
        const firstWaitlistEntry = waitlistSnap.docs[0];
        const waitlistData = firstWaitlistEntry.data();

        // Erstelle eine neue Buchung aus dem Wartelisten-Eintrag
        const bookingsRef = collection(db, 'bookings');
        const newBookingRef = await addDoc(bookingsRef, {
          horseId: waitlistData.horseId,
          userId: waitlistData.userId,
          userDisplayName: waitlistData.userDisplayName,
          status: 'confirmed',
          slotStart: waitlistData.slotStart,
          slotEnd: waitlistData.slotEnd,
          createdAt: Timestamp.now(),
          facilityId: booking.facilityId, // Stelle sicher, dass facilityId korrekt ist
        });

        const newBooking: Booking = {
          id: newBookingRef.id,
          horseId: waitlistData.horseId,
          userId: waitlistData.userId,
          userDisplayName: waitlistData.userDisplayName,
          status: 'confirmed',
          slotStart: waitlistData.slotStart.toDate(),
          slotEnd: waitlistData.slotEnd.toDate(),
          createdAt: new Date(),
        };

        // Lösche den Wartelisten-Eintrag
        await deleteDoc(firstWaitlistEntry.ref);

        // Aktualisiere den Zustand
        setHorses(prevHorses =>
          prevHorses.map(horse =>
            horse.id === booking.horseId
              ? { ...horse, booking: newBooking, waitlist: horse.waitlist.slice(1) }
              : horse
          )
        );

        // Optional: Sende eine Benachrichtigung an den Benutzer
        // z.B., via E-Mail oder In-App-Benachrichtigung
      }

      // Aktualisiere den Zustand
      setHorses(prevHorses =>
        prevHorses.map(horse =>
          horse.id === booking.horseId
            ? {
                ...horse,
                booking: null,
                waitlist: horse.waitlist.filter(w => w.userId !== user?.uid)
              }
            : horse
        )
      );

      setError(null);
    } catch (error: any) {
      console.error('Error canceling booking:', error);
      setError(error.message || 'Buchung konnte nicht storniert werden');
    }
  };

  // Handle canceling a waitlist entry
  const handleCancelWaitlistEntry = async (waitlistId: string) => {
    try {
      // Lösche den Wartelisten-Eintrag aus Firestore
      await deleteDoc(doc(db, 'waitlist', waitlistId));

      // Aktualisiere den Zustand
      setHorses(prevHorses =>
        prevHorses.map(horse => ({
          ...horse,
          waitlist: horse.waitlist.filter(w => w.id !== waitlistId)
        }))
      );

      setError(null);
    } catch (error: any) {
      console.error('Error canceling waitlist entry:', error);
      setError(error.message || 'Wartelistenplatz konnte nicht storniert werden');
    }
  };

  // Handle canceling all waitlist entries for a horse (optional)
  const handleCancelAllWaitlist = async (horseId: string) => {
    try {
      const waitlistQuery = query(
        collection(db, 'waitlist'),
        where('horseId', '==', horseId),
        where('userId', '==', user?.uid)
      );
      const waitlistSnap = await getDocs(waitlistQuery);

      const deletePromises = waitlistSnap.docs.map(doc => deleteDoc(doc.ref));
      await Promise.all(deletePromises);

      // Aktualisiere den Zustand
      setHorses(prevHorses =>
        prevHorses.map(horse =>
          horse.id === horseId
            ? { ...horse, waitlist: horse.waitlist.filter(w => w.userId !== user?.uid) }
            : horse
        )
      );

      setError(null);
    } catch (error: any) {
      console.error('Error canceling all waitlist entries:', error);
      setError(error.message || 'Wartelistenplatz konnte nicht storniert werden');
    }
  };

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
          {/* Header - Fixed */}
          <div className="flex-shrink-0 flex justify-between items-center p-4 border-b border-gray-200 dark:border-gray-700">
            <h3 className="text-lg font-medium text-gray-900 dark:text-white">Buchungsübersicht</h3>
            <button
              onClick={onClose}
              className="text-gray-400 hover:text-gray-500 dark:hover:text-gray-300 transition-colors"
            >
              <X className="h-6 w-6" />
            </button>
          </div>

          {/* Content - Scrollable */}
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
                                  onClick={() => handleConfirmBooking(horse.booking)}
                                  className="mr-2 p-1.5 rounded-full text-green-600 hover:text-green-700 dark:text-green-400 dark:hover:text-green-300 hover:bg-green-100 dark:hover:bg-green-900/50"
                                  title="Buchung bestätigen"
                                >
                                  <CheckCircle className="h-4 w-4" />
                                </button>
                              )}
                              {cancelPermissions[horse.id] && (
                                <button
                                  onClick={() => handleCancelBooking(horse.booking!)}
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

              {/* Warteliste Anzeige */}
              {existingBookings.length >= facility.capacity && (
                <div className="mt-6">
                  <h4 className="text-md font-medium text-gray-900 dark:text-white">Warteliste</h4>
                  {horses
                    .filter(horse => horse.waitlist.length > 0)
                    .map(horse => (
                      <div key={horse.id} className="mt-2 p-3 bg-gray-100 dark:bg-gray-800 rounded-md">
                        <div className="flex justify-between items-center">
                          <div>
                            <span className="font-semibold text-gray-900 dark:text-white">{horse.name}</span>
                            <span className="text-sm text-gray-500 dark:text-gray-400"> (Warteliste: {horse.waitlist.length})</span>
                          </div>
                          <button
                            onClick={() => handleCancelAllWaitlist(horse.id)}
                            className="text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300"
                            title="Wartelistenplatz stornieren"
                          >
                            <X className="h-5 w-5" />
                          </button>
                        </div>
                        <ul className="mt-2">
                          {horse.waitlist.map(waitlistEntry => (
                            <li key={waitlistEntry.id} className="flex justify-between items-center">
                              <span className="text-sm text-gray-700 dark:text-gray-300">{waitlistEntry.userDisplayName}</span>
                              <button
                                onClick={() => handleCancelWaitlistEntry(waitlistEntry.id)}
                                className="text-red-500 dark:text-red-300 hover:text-red-600 dark:hover:text-red-400 text-xs"
                                title="Wartelistenplatz stornieren"
                              >
                                Stornieren
                              </button>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ))
                  }
                </div>
              )}

              {/* Fehlermeldung */}
              {error && (
                <div className="mt-4 p-4 bg-red-50 dark:bg-red-900/50 rounded-md">
                  <p className="text-sm text-red-700 dark:text-red-200">{error}</p>
                </div>
              )}
            </div>
          </div>

          {/* Footer - Sticky */}
          <div className="sticky bottom-0 bg-gray-50 dark:bg-gray-700 border-t border-gray-200 dark:border-gray-600 p-4">
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-md shadow-sm text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
              >
                Abbrechen
              </button>
              {existingBookings.length < facility.capacity ? (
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
