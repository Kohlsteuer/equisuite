// src/components/bookings/BookingModal.tsx

import React, { useState, useEffect } from 'react';
import { collection, query, getDocs, addDoc, Timestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { X, CheckCircle } from 'lucide-react';
import { WaitlistModal } from './WaitlistModal';
import { createNotification } from '../../utils/notifications';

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

interface BookingNotification {
  createdAt: Date;
  recipientId: string;
  priority: 'urgent' | 'high' | 'medium' | 'low';
  type: 'WAITLIST_ENTRY';
  horseName: string;
  startTime: Date;
}

interface BookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBook: (horseId: string) => Promise<void>;
  onConfirmBooking: (booking: any) => Promise<void>;
  onCancelBooking: (booking: any) => Promise<void>;
  selectedSlot: { start: Date; end: Date } | null;
  existingBookings?: any[];
  isManager: boolean;
  facility: any;
  canCancelBooking: (booking: any) => Promise<boolean>;
}

export const BookingModal: React.FC<BookingModalProps> = ({
  isOpen,
  onClose,
  onBook,
  onConfirmBooking,
  onCancelBooking,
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
  const [cancelPermissions, setCancelPermissions] = useState<{[key: string]: boolean}>({});
  const [isMobile, setIsMobile] = useState(window.innerWidth < 640);
  const [isWaitlistModalOpen, setIsWaitlistModalOpen] = useState(false);
  const [success, setSuccess] = useState<string | null>(null);

  // Bildschirmgröße überwachen für responsives Design
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 640);
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Body-Scroll bei geöffnetem Modal deaktivieren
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

  // Zustände beim Öffnen des Modals zurücksetzen
  useEffect(() => {
    if (isOpen) {
      setSelectedHorse(null);
      setSearchTerm('');
      setError(null);
      setSuccess(null);
    }
  }, [isOpen]);

  // Pferde aus Firestore laden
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
          ...doc.data()
        })) as Horse[];

        const bookingsMap = new Map<string, any>();
        existingBookings.forEach(booking => {
          const processedBooking = {
            ...booking,
            startTime: booking.startTime instanceof Date 
              ? booking.startTime 
              : booking.startTime.toDate()
          };
          bookingsMap.set(booking.horseId, booking);
        });

        const availableAndBookedHorses = horsesData
          .filter(horse => {
            const isOwner = horse.owner.id === user.uid;
            const isApprovedCoRider = horse.coRiders?.[user.uid]?.status === 'approved';
            const isBooked = bookingsMap.has(horse.id);
            return isBooked || isManager || isOwner || isApprovedCoRider;
          })
          .map(horse => {
            const booking = bookingsMap.get(horse.id);
            return {
              ...horse,
              booking: booking || null
            };
          })
          .sort((a, b) => {
            const aIsBooked = !!a.booking;
            const bIsBooked = !!b.booking;
            if (aIsBooked && !bIsBooked) return 1;
            if (!aIsBooked && bIsBooked) return -1;
            return 0;
          });

        const permissions: {[key: string]: boolean} = {};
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

  // Suchfunktion für Pferde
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

  // Buchung bestätigen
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

  // Warteliste Modal öffnen
  const handleOpenWaitlistModal = () => {
    if (!selectedHorse) {
      setError('Bitte wählen Sie ein Pferd aus, um sich auf die Warteliste zu setzen.');
      return;
    }
    setIsWaitlistModalOpen(true);
  };

  // Pferd zur Warteliste hinzufügen
  const handleAddToWaitlist = async () => {
    if (!selectedHorse) {
      setError('Warteliste-Funktion ist nicht verfügbar oder kein Pferd ausgewählt.');
      return;
    }

    try {
      await joinWaitlist(selectedHorse.id, selectedHorse.name);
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

  // Interne Funktion zur Wartelisten-Verarbeitung
  const joinWaitlist = async (horseId: string, horseName: string) => {
    if (!selectedSlot || !user) {
      setError('Notwendige Daten für die Warteliste fehlen.');
      return;
    }

    try {
      console.log('Füge hinzu zur Warteliste:', horseId, horseName);
      console.log('Selected Time Slot:', selectedSlot);

      // Erstellen eines Wartelisten-Eintrags in Firestore
      await addDoc(collection(db, 'waitlist'), {
        horseId,
        horseName,
        userId: user.uid,
        startTime: Timestamp.fromDate(selectedSlot.start),
        endTime: Timestamp.fromDate(selectedSlot.end),
        createdAt: Timestamp.now(),
        status: 'pending'
      });

      // Benachrichtigung an den Pferdebesitzer
      if (selectedHorse?.owner?.id) {
        await createNotification({
          createdAt: new Date(),
          recipientId: selectedHorse.owner.id,
          priority: 'medium',
          type: 'WAITLIST_ENTRY',
          horseName: selectedHorse.name,
          startTime: selectedSlot.start
        } as BookingNotification);
      } else {
        console.warn('Selected horse has no owner id:', selectedHorse);
      }

      setSuccess(`Sie wurden erfolgreich auf die Warteliste für ${horseName} gesetzt.`);
      setSelectedSlot(null);
      onClose(); // Schließt das Buchungs-Modal
    } catch (error: any) {
      console.error('Error joining waitlist:', error);
      setError('Sie konnten nicht auf die Warteliste gesetzt werden.');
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
      setIsBookingModalOpen(true);
    }
  };

  if (!isOpen || !selectedSlot) return null;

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
            >
              <X className="h-6 w-6" />
            </button>
          </div>

          {/* Content - Scrollable */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Buchungsdetails */}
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

            {/* Suchfeld */}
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

              {/* Pferdeliste */}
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
                      className={`w-full px-4 py-3 rounded-md transition-colors cursor-pointer ${
                        selectedHorse?.id === horse.id
                          ? 'bg-indigo-50 dark:bg-indigo-900/50 border-2 border-indigo-500 dark:border-indigo-400'
                          : 'border border-gray-300 dark:border-gray-600'
                      } ${horse.booking ? 'bg-gray-50 dark:bg-gray-700' : ''}`}
                      onClick={() => setSelectedHorse(horse)}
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
              {selectedHorse && selectedHorse.booking && existingBookings.length >= facility.bookingSettings.capacity && (
                <div className="mt-6 pt-6 border-t border-gray-200 dark:border-gray-700">
                  <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                    Dieser Zeitslot ist bereits ausgebucht. Sie können sich auf die Warteliste setzen lassen.
                  </p>
                  <button
                    onClick={handleOpenWaitlistModal}
                    disabled={!selectedHorse}
                    className={`w-full px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white 
                      ${selectedHorse
                        ? 'bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600'
                        : 'bg-gray-300 dark:bg-gray-600 cursor-not-allowed'
                      }`}
                  >
                    Auf Warteliste setzen
                  </button>
                </div>
              )}

              {/* Fehlermeldungen */}
              {error && (
                <div className="mt-4 p-4 bg-red-50 dark:bg-red-900/50 rounded-md">
                  <p className="text-sm text-red-700 dark:text-red-200">{error}</p>
                </div>
              )}

              {/* Erfolgsmeldungen */}
              {success && (
                <div className="mt-4 p-4 bg-green-50 dark:bg-green-900/50 rounded-md">
                  <p className="text-sm text-green-700 dark:text-green-200">{success}</p>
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

      {/* WaitlistModal */}
      <WaitlistModal
        isOpen={isWaitlistModalOpen}
        onClose={() => setIsWaitlistModalOpen(false)}
        horse={selectedHorse}
        onAddToWaitlist={handleAddToWaitlist}
      />
    </div>
  );
};
