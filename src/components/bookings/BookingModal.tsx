// components/BookingModal.tsx

import React, { useState, useEffect } from 'react';
import { collection, query, where, getDocs, doc, setDoc, Timestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { X, CheckCircle } from 'lucide-react';
import { toast } from 'react-toastify';

interface Horse {
  id: string;
  name: string;
  breed: string;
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
  userDisplayName?: string; // Optional: Anzeigename des Buchenden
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

interface Facility {
  id: string;
  name: string;
  horses: Horse[];
  capacity: number;
  bookingSettings: {
    defaultDuration: number; // in Minuten
  };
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
  facility: Facility;
  canCancelBooking: (booking: Booking) => Promise<boolean>;
  waitlistEntries: WaitlistEntry[]; // Neue Prop: Liste der Wartelistenanmeldungen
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
  canCancelBooking,
  waitlistEntries,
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

  useEffect(() => {
    const loadHorses = async () => {
      if (!user || !isOpen) return;

      try {
        setLoading(true);
        setError(null);

        const horsesRef = collection(db, 'horses');
        const horsesQuery = query(horsesRef);
        const horsesSnap = await getDocs(horsesQuery);
        const horsesData: Horse[] = horsesSnap.docs.map(doc => ({
          id: doc.id,
          ...doc.data(),
        }));

        const bookingsMap = new Map<string, Booking>();
        existingBookings.forEach(booking => {
          const processedBooking: Booking = {
            ...booking,
            startTime: booking.startTime instanceof Date ? booking.startTime : booking.startTime.toDate(),
            endTime: booking.endTime instanceof Date ? booking.endTime : booking.endTime.toDate(),
          };
          bookingsMap.set(booking.horseId, processedBooking);
        });

        const availableAndBookedHorses = horsesData
          .filter(horse => {
            const isOwner = horse.owner.id === user.uid;
            const isApprovedCoRider =
              horse.coRiders?.[user.uid]?.status === 'approved';
            const isBooked = bookingsMap.has(horse.id);
            return isBooked || isManager || isOwner || isApprovedCoRider;
          })
          .map(horse => {
            const booking = bookingsMap.get(horse.id);
            return {
              ...horse,
              booking: booking || null,
            };
          })
          .sort((a, b) => {
            const aIsBooked = !!a.booking;
            const bIsBooked = !!b.booking;
            if (aIsBooked && !bIsBooked) return 1;
            if (!aIsBooked && bIsBooked) return -1;
            return 0;
          });

        const permissions: { [key: string]: boolean } = {};
        await Promise.all(
          availableAndBookedHorses
            .filter(horse => horse.booking)
            .map(async horse => {
              permissions[horse.id] = await canCancelBooking(horse.booking);
            })
        );

        setCancelPermissions(permissions);
        setHorses(availableAndBookedHorses);
        setFilteredHorses(availableAndBookedHorses);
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

  // Funktion zur Überprüfung, ob ein Wartelistenplatz bereits vergeben ist
  const isWaitlistAvailable = (horseId: string): boolean => {
    if (!selectedSlot) return false;
    const formattedSlotStart = format(selectedSlot.start, 'yyyyMMddHHmm');
    const waitlistId = `${facility.id}_${horseId}_${formattedSlotStart}`;
    return !waitlistEntries.some(entry => entry.id === waitlistId);
  };

  if (!isOpen || !selectedSlot) return null;

  const isSlotFull = existingBookings.length >= facility.capacity;
  const formattedSlotStart = format(selectedSlot.start, 'yyyyMMddHHmm');
  const currentWaitlistId = selectedHorse
    ? `${facility.id}_${selectedHorse.id}_${formattedSlotStart}`
    : '';

  const hasWaitlist = selectedHorse
    ? waitlistEntries.some(entry => entry.id === currentWaitlistId)
    : false;

  return (
    <div className="fixed inset-0 bg-gray-500 bg-opacity-75 z-50 overflow-hidden">
      <div className={`
        min-h-full
        ${isMobile ? '' : 'py-6'}
        flex items-center justify-center
      `}>
        <div className={`
          w-full
          ${isMobile ? 'min-h-screen' : 'max-h-[calc(100vh-3rem)]'}
          ${isMobile ? '' : 'max-w-lg'}
          bg-white dark:bg-gray-800
          ${isMobile ? '' : 'rounded-lg shadow-xl'}
          flex flex-col
        `}>
          {/* Header - Fixed */}
          <div className="flex-shrink-0 flex justify-between items-center p-4 border-b border-gray-200 dark:border-gray-700">
            <h3 className="text-lg font-medium text-gray-900 dark:text-white">Buchungsübersicht</h3>
            <button 
              onClick={onClose}
              className="text-gray-400 hover:text-gray-500 dark:hover:text-gray-300 transition-colors"
              aria-label="Schließen"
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
                      onClick={() => {
                        if (horse.booking) {
                          setSelectedHorse(horse);
                        } else {
                          setSelectedHorse(horse);
                        }
                      }}
                      role="button"
                      tabIndex={0}
                      onKeyPress={(e) => {
                        if (e.key === 'Enter') {
                          setSelectedHorse(horse);
                        }
                      }}
                    >
                      <div className="flex justify-between items-center">
                        <div className="flex-1">
                          <div className="flex items-center justify-between">
                            <span className="font-medium text-gray-900 dark:text-white">
                              {horse.name}
                            </span>
                            {horse.booking && (
                              <span className="ml-2 text-sm text-gray-500 dark:text-gray-400">
                                (Gebucht von {horse.booking.userDisplayName || 'Unbekannt'})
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
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedHorse(horse);
                              }}
                              className="px-3 py-1 text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900 rounded"
                            >
                              Auswählen
                            </button>
                          )}
                          {horse.booking && (
                            <div className="flex items-center">
                              {horse.booking.status === 'pending' && isManager && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onConfirmBooking(horse.booking);
                                  }}
                                  className="mr-2 p-1.5 rounded-full text-green-600 hover:text-green-700 dark:text-green-400 dark:hover:text-green-300 hover:bg-green-100 dark:hover:bg-green-900/50"
                                  title="Buchung bestätigen"
                                >
                                  <CheckCircle className="h-4 w-4" />
                                </button>
                              )}
                              {cancelPermissions[horse.id] && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onCancelBooking(horse.booking);
                                  }}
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

              {/* Warteliste Button */}
              {onJoinWaitlist && isSlotFull && selectedHorse && (
                <div className="mt-6 pt-6 border-t border-gray-200 dark:border-gray-700">
                  <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                    Dieser Zeitslot ist bereits ausgebucht. Sie können sich auf die Warteliste setzen lassen.
                  </p>
                  <button
                    onClick={() => onJoinWaitlist(selectedHorse.id)}
                    disabled={!isWaitlistAvailable(selectedHorse.id)}
                    className={`w-full px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white 
                      ${isWaitlistAvailable(selectedHorse.id)
                        ? 'bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600'
                        : 'bg-gray-300 dark:bg-gray-600 cursor-not-allowed'
                      }`}
                  >
                    {isWaitlistAvailable(selectedHorse.id) ? 'Auf Warteliste setzen' : 'Wartelistenplatz vergeben'}
                  </button>
                </div>
              )}

              {error && (
                <div className="mt-4 p-4 bg-red-50 dark:bg-red-900/50 rounded-md">
                  <p className="text-sm text-red-700 dark:text-red-200">{error}</p>
                </div>
              )}
            </div>
          </div>

          {/* Footer - Fixed */}
          <div className="flex-shrink-0 p-4 bg-gray-50 dark:bg-gray-700 border-t border-gray-200 dark:border-gray-600">
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-md shadow-sm text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
              >
                Abbrechen
              </button>
              {!selectedHorse?.booking && horses.some(h => !h.booking) && (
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

export default BookingModal;
