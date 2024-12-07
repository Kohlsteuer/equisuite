// src/components/BookingModal.tsx
import React, { useState, useEffect } from 'react';
import { collection, query, getDocs, updateDoc, doc } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { X, CheckCircle } from 'lucide-react';

interface Booking {
  id: string;
  horseId: string;
  userId: string;
  userDisplayName: string;
  status: 'confirmed' | 'pending' | 'waiting';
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
  coRiders?: {
    [userId: string]: {
      status: 'approved' | 'pending' | 'rejected';
    };
  };
  booking: Booking | null;
}

interface BookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBook: (horseId: string) => Promise<void>;
  onConfirmBooking: (booking: Booking) => Promise<void>;
  onCancelBooking: (booking: Booking) => Promise<void>;
  onJoinWaitingList: (horseId: string) => Promise<void>;
  onCancelWaitingList: (bookingId: string) => Promise<void>;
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
  onJoinWaitingList,
  onCancelWaitingList,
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
  const [isJoiningWaitingList, setIsJoiningWaitingList] = useState(false);
  const [isMobile, setIsMobile] = useState<boolean>(typeof window !== 'undefined' ? window.innerWidth < 640 : false);

  // Debugging: Log existingBookings and isFull
  useEffect(() => {
    console.log('BookingModal opened:', isOpen);
    console.log('Selected Slot:', selectedSlot);
    console.log('Existing Bookings:', existingBookings);
  }, [isOpen, selectedSlot, existingBookings]);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 640);
    };

    window.addEventListener('resize', handleResize);
    // Initial check
    handleResize();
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
        const horsesQueryInstance = query(horsesRef);
        const horsesSnap = await getDocs(horsesQueryInstance);
        const horsesData = horsesSnap.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as Horse[];

        // Separate confirmed and waiting list bookings
        const confirmedBookings = existingBookings.filter(booking => booking.status === 'confirmed');
        const waitingListEntries = existingBookings.filter(booking => booking.status === 'waiting');

        // Create a map of confirmed bookings for quick access
        const bookingsMap = new Map<string, Booking>();
        confirmedBookings.forEach(booking => {
          const processedBooking = {
            ...booking,
            startTime: booking.startTime instanceof Date
              ? booking.startTime
              : booking.startTime.toDate()
          };
          bookingsMap.set(booking.horseId, processedBooking);
        });

        const availableHorses = horsesData.filter(horse => {
          const isOwner = horse.owner.id === user.uid;
          const isApprovedCoRider = horse.coRiders?.[user.uid]?.status === 'approved';
          const isBooked = bookingsMap.has(horse.id);
          return isBooked || isManager || isOwner || isApprovedCoRider;
        });

        const horsesWithBookings: Horse[] = availableHorses.map(horse => ({
          ...horse,
          booking: bookingsMap.get(horse.id) || null
        })).sort((a, b) => {
          const aIsBooked = !!a.booking;
          const bIsBooked = !!b.booking;
          if (aIsBooked && !bIsBooked) return 1;
          if (!aIsBooked && bIsBooked) return -1;
          return 0;
        });

        // Determine cancel permissions for each booked horse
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
      } catch (error: any) {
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

  // Compute the number of confirmed bookings to determine if the slot is full
  const confirmedBookingsCount = existingBookings.filter(booking => booking.status === 'confirmed').length;
  const isFull = confirmedBookingsCount >= facility.capacity;

  // Debugging: Log isFull
  useEffect(() => {
    console.log('isFull:', isFull);
  }, [isFull]);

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

  const handleJoinWaitingList = async (horse: Horse) => {
    if (!horse) return;

    try {
      setIsJoiningWaitingList(true);
      await onJoinWaitingList(horse.id);
      setError(null);
      setSelectedHorse(null);
      // Optionally, refresh the horse list or existingBookings if necessary
    } catch (error: any) {
      console.error('Error joining waiting list:', error);
      setError(error.message || 'Auf die Warteliste setzen fehlgeschlagen');
    } finally {
      setIsJoiningWaitingList(false);
    }
  };

  const handleCancelWaitingList = async (booking: Booking) => {
    try {
      await onCancelWaitingList(booking.id);
      setSuccess('Wartelisten-Eintrag erfolgreich storniert.');
      // Optionally, refresh the horse list or existingBookings if necessary
    } catch (error: any) {
      console.error('Error canceling waiting list entry:', error);
      setError(error.message || 'Der Wartelisten-Eintrag konnte nicht storniert werden.');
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

      setSuccess('Buchung erfolgreich storniert.');
      // Optionally, refresh the horse list or existingBookings if necessary
    } catch (error: any) {
      console.error('Error canceling booking:', error);
      setError(error.message || 'Die Buchung konnte nicht storniert werden.');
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
                  filteredHorses.map(horse => {
                    const userIsOnWaitlist = existingBookings.some(booking => booking.horseId === horse.id && booking.userId === user?.uid && booking.status === 'waiting');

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
                            {!horse.booking && !isFull && (
                              <button
                                onClick={() => setSelectedHorse(horse)}
                                className="px-3 py-1 text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900 rounded"
                              >
                                Auswählen
                              </button>
                            )}
                            {!horse.booking && isFull && !userIsOnWaitlist && (
                              <button
                                onClick={() => handleJoinWaitingList(horse)}
                                className="px-3 py-1 text-sm font-medium text-yellow-600 dark:text-yellow-400 hover:bg-yellow-50 dark:hover:bg-yellow-900 rounded"
                                disabled={isJoiningWaitingList}
                              >
                                {isJoiningWaitingList ? 'Warteliste...' : 'Auf die Warteliste setzen'}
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
                        {/* Display waiting list status if user is on waiting list for this horse */}
                        {user && userIsOnWaitlist && (
                          <div className="mt-2 text-sm text-yellow-600 dark:text-yellow-400">
                            Sie sind auf der Warteliste für dieses Pferd.
                            <button
                              onClick={() => {
                                const wlEntry = existingBookings.find(wl => wl.horseId === horse.id && wl.userId === user.uid && wl.status === 'waiting');
                                if (wlEntry) handleCancelWaitingList(wlEntry);
                              }}
                              className="ml-2 text-xs underline"
                            >
                              Wartelistenplatz stornieren
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {error && (
                <div className="mt-4 p-4 bg-red-50 dark:bg-red-900/50 rounded-md">
                  <p className="text-sm text-red-700 dark:text-red-200">{error}</p>
                </div>
              )}

              {success && (
                <div className="mt-4 p-4 bg-green-50 dark:bg-green-900/50 rounded-md">
                  <p className="text-sm text-green-700 dark:text-green-200">{success}</p>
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
              {!isFull ? (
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
                <span className="w-full sm:w-auto px-4 py-2 text-sm font-medium text-gray-500 dark:text-gray-400">
                  Buchungen sind voll. Bitte wählen Sie ein Pferd aus, um sich auf die Warteliste setzen zu lassen.
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
