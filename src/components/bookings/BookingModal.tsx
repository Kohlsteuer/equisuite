// src/components/BookingModal.tsx
import React, { useState, useEffect } from 'react';
import { collection, query, getDocs, deleteDoc, doc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { X, CheckCircle } from 'lucide-react';

interface Booking {
  id: string;
  horseId: string;
  userId: string;
  userDisplayName: string;
  status: 'confirmed' | 'pending' | 'waitlist';
  startTime: Date;
  // Weitere relevante Felder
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
  onBook: (horseId: string) => Promise<void>;
  onConfirmBooking: (booking: Booking) => Promise<void>;
  onCancelBooking: (booking: Booking) => Promise<void>;
  onJoinWaitlist?: (horseId: string) => Promise<void>;
  onCancelWaitlist?: (horseId: string, type: 'waitlist') => Promise<void>;
  onCancelWaitlistEntry?: (waitlistId: string) => Promise<void>;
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
  onCancelWaitlist,
  onCancelWaitlistEntry,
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

  // Responsive Anpassung
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 640);
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Modal Scroll verhindern bei geöffnetem Modal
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

  // Reset beim Öffnen des Modals
  useEffect(() => {
    if (isOpen) {
      setSelectedHorse(null);
      setSearchTerm('');
      setError(null);
    }
  }, [isOpen]);

  // Lade Pferde aus Firestore
  useEffect(() => {
    const loadHorses = async () => {
      if (!user || !isOpen) return;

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

        // Filtern basierend auf Berechtigungen und bestehenden Buchungen
        const availableHorses = horsesData.filter(horse => {
          const isOwner = horse.owner.id === user.uid;
          const isApprovedCoRider = horse.coRiders?.[user.uid]?.status === 'approved';
          const isBooked = horse.booking !== null;
          return isBooked || isManager || isOwner || isApprovedCoRider;
        });

        // Setze Buchungen und Wartelisten
        const horsesWithBookings: Horse[] = availableHorses.map(horse => ({
          ...horse,
          booking: existingBookings.find(b => b.horseId === horse.id) || null,
          waitlist: horse.waitlist || []
        })).sort((a, b) => {
          const aIsBooked = !!a.booking;
          const bIsBooked = !!b.booking;
          if (aIsBooked && !bIsBooked) return 1;
          if (!aIsBooked && bIsBooked) return -1;
          return 0;
        });

        // Berechtigungen für das Stornieren von Buchungen setzen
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
  }, [user, isManager, isOpen, existingBookings, canCancelBooking]);

  // Filtere Pferde basierend auf dem Suchbegriff
  useEffect(() => {
    if (searchTerm.trim() === '') {
      setFilteredHorses(horses);
    } else {
      const lowerSearch = searchTerm.toLowerCase();
      setFilteredHorses(
        horses.filter(
          horse =>
            horse.name.toLowerCase().includes(lowerSearch) ||
            horse.owner.email.toLowerCase().includes(lowerSearch)
        )
      );
    }
  }, [searchTerm, horses]);

  // Funktion zum Bestätigen der Buchung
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

  // Funktion zum Beitreten zur Warteliste
  const handleJoinWaitlist = async () => {
    if (!selectedHorse || !onJoinWaitlist) return;

    try {
      await onJoinWaitlist(selectedHorse.id);
      onClose();
    } catch (error: any) {
      console.error('Error joining waitlist:', error);
      setError(error.message || 'Wartelistenplatz konnte nicht erstellt werden');
    }
  };

  // Funktion zum Stornieren einer Buchung
  const handleCancelBooking = async (booking: Booking) => {
    try {
      await onCancelBooking(booking);
      // Aktualisiere den Zustand nach der Stornierung
      setHorses(prevHorses =>
        prevHorses.map(horse => {
          if (horse.id === booking.horseId) {
            // Entferne die reguläre Buchung
            const updatedHorse: Horse = { ...horse, booking: null };
            // Prüfe, ob eine Warteliste existiert
            if (horse.waitlist.length > 0) {
              const nextInLine = horse.waitlist[0];
              updatedHorse.booking = { ...nextInLine, status: 'confirmed' };
              updatedHorse.waitlist = horse.waitlist.slice(1);
              // Eventuell eine Funktion aufrufen, um die Buchung im Backend zu aktualisieren
              // z.B., confirmWaitlistBooking(nextInLine.id)
            }
            return updatedHorse;
          }
          return horse;
        })
      );
    } catch (error: any) {
      console.error('Error canceling booking:', error);
      setError(error.message || 'Buchung konnte nicht storniert werden');
    }
  };

  // Funktion zum Stornieren eines Wartelisten-Eintrags
  const handleCancelWaitlistEntry = async (waitlistId: string) => {
    if (!onCancelWaitlistEntry) return;

    try {
      await onCancelWaitlistEntry(waitlistId);
      // Aktualisiere den Zustand nach der Stornierung
      setHorses(prevHorses =>
        prevHorses.map(horse => ({
          ...horse,
          waitlist: horse.waitlist.filter(w => w.id !== waitlistId)
        }))
      );
    } catch (error: any) {
      console.error('Error canceling waitlist entry:', error);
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
            {/* Slot Details */}
            <div className="bg-blue-50 dark:bg-blue-900/50 rounded-md p-4 mb-4">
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

            {/* Suchfeld */}
            <div className="mb-4">
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="block w-full pl-3 pr-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md text-gray-900 dark:text-white bg-white dark:bg-gray-700 placeholder-gray-500 dark:placeholder-gray-400 focus:outline-none focus:ring-indigo-500 focus:border-indigo-500"
                placeholder="Pferd oder Besitzer suchen..."
              />
            </div>

            {/* Pferde Liste */}
            <div className="mb-4 max-h-40 overflow-y-auto">
              {loading ? (
                <div className="text-center py-4 text-gray-500 dark:text-gray-400">Lädt...</div>
              ) : filteredHorses.length === 0 ? (
                <p className="text-sm text-gray-500 dark:text-gray-400 text-center py-4">Keine Pferde verfügbar</p>
              ) : (
                <ul>
                  {filteredHorses.map(horse => (
                    <li
                      key={horse.id}
                      className={`w-full px-4 py-3 rounded-md transition-colors mb-2 ${
                        selectedHorse?.id === horse.id
                          ? 'bg-indigo-50 dark:bg-indigo-900/50 border-2 border-indigo-500 dark:border-indigo-400'
                          : 'border border-gray-300 dark:border-gray-600'
                      }`}
                    >
                      <div className="flex justify-between items-center">
                        <div>
                          <span className="font-medium text-gray-900 dark:text-white">{horse.name}</span>
                          <span className="text-sm text-gray-500 dark:text-gray-400 block">
                            {horse.owner.email}
                          </span>
                        </div>
                        <button
                          onClick={() => setSelectedHorse(horse)}
                          className={`px-3 py-1 text-sm font-medium rounded ${
                            canCancelBooking &&
                            (isManager ||
                              horse.owner.id === user?.uid ||
                              horse.coRiders?.[user?.uid]?.status === 'approved')
                              ? 'text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900'
                              : 'text-gray-300 dark:text-gray-600 cursor-not-allowed'
                          }`}
                          disabled={
                            !canCancelBooking ||
                            !(isManager ||
                              horse.owner.id === user?.uid ||
                              horse.coRiders?.[user?.uid]?.status === 'approved')
                          }
                          title={
                            canCancelBooking &&
                            (isManager ||
                              horse.owner.id === user?.uid ||
                              horse.coRiders?.[user?.uid]?.status === 'approved')
                              ? 'Auswählen'
                              : 'Keine Berechtigung'
                          }
                        >
                          {canCancelBooking &&
                          (isManager ||
                            horse.owner.id === user?.uid ||
                            horse.coRiders?.[user?.uid]?.status === 'approved')
                            ? 'Auswählen'
                            : 'Nicht verfügbar'}
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Bestehende Buchungen */}
            {existingBookings.length > 0 && (
              <div className="mb-4">
                <h4 className="text-md font-medium text-gray-900 dark:text-white">Bestehende Buchungen</h4>
                <ul className="mt-2 space-y-2 max-h-40 overflow-y-auto">
                  {existingBookings.map(booking => (
                    <li key={booking.id} className="flex justify-between items-center p-3 bg-gray-100 dark:bg-gray-700 rounded-md">
                      <div>
                        <span className="font-semibold text-gray-900 dark:text-white">{booking.horseName}</span>
                        <span className="text-sm text-gray-500 dark:text-gray-400 block">Gebucht von {booking.userDisplayName}</span>
                      </div>
                      <div className="flex items-center space-x-2">
                        {booking.status === 'pending' && isManager && (
                          <button
                            onClick={() => onConfirmBooking(booking)}
                            className="mr-2 p-1.5 rounded-full text-green-600 hover:text-green-700 dark:text-green-400 dark:hover:text-green-300 hover:bg-green-100 dark:hover:bg-green-900/50"
                            title="Buchung bestätigen"
                          >
                            <CheckCircle className="h-4 w-4" />
                          </button>
                        )}
                        {cancelPermissions[booking.horseId] && (
                          <button
                            onClick={() => handleCancelBooking(booking)}
                            className="p-1.5 rounded-full hover:bg-red-100 dark:hover:bg-red-900/50"
                            title="Buchung stornieren"
                          >
                            <X className="h-4 w-4 text-red-600 dark:text-red-400" />
                          </button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Warteliste Anzeige */}
            {waitlistEntries.length > 0 && (
              <div className="mb-4">
                <h4 className="text-md font-medium text-yellow-700 dark:text-yellow-300">Warteliste</h4>
                <ul className="mt-2 space-y-2 max-h-40 overflow-y-auto">
                  {waitlistEntries.map(entry => (
                    <li key={entry.id} className="flex justify-between items-center p-3 bg-yellow-100 dark:bg-yellow-800 rounded-md">
                      <div>
                        <span className="font-semibold text-gray-900 dark:text-white">{entry.userDisplayName}</span>
                        <span className="text-sm text-gray-500 dark:text-gray-400 block">
                          (Zeit: {entry.startTime.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr)
                        </span>
                      </div>
                      <button
                        onClick={() => handleCancelWaitlistEntry(entry.id)}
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
              {existingBookings.length < facility.bookingSettings.capacity ? (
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
