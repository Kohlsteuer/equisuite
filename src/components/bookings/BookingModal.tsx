// src/components/BookingModal.tsx

import React, { useState, useEffect } from 'react';
import { collection, query, where, getDocs, addDoc, updateDoc, deleteDoc, doc, Timestamp, serverTimestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { X, CheckCircle } from 'lucide-react';
import { createNotification } from '../../utils/notifications';

interface Booking {
  id: string;
  horseName: string;
  userDisplayName: string;
  status: 'pending' | 'confirmed' | 'cancelled';
  startTime: Date;
  endTime: Date;
  horseId: string;
  userId: string;
  horseOwnerId: string;
}

interface WaitlistEntry {
  id: string;
  facilityId: string;
  bookingSlotId: string;
  userId: string;
  createdAt: Timestamp;
  status: 'pending' | 'notified' | 'confirmed' | 'cancelled';
  notificationSentAt?: Timestamp;
  confirmationDeadline?: Timestamp;
}

interface Facility {
  id: string;
  name: string;
  ownerId: string;
  bookingSettings: {
    defaultDuration: number;
    minBookingNotice: number; // in minutes
    maxAdvanceBooking: number; // in days
    autoConfirm: boolean;
  };
  // Weitere relevante Felder
}

interface BookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBook: (horseId: string) => Promise<void>;
  onConfirmBooking: (booking: Booking) => Promise<void>;
  onCancelBooking: (booking: Booking) => Promise<void>;
  onJoinWaitlist?: (bookingSlotId: string) => Promise<void>;
  selectedSlot: { start: Date; end: Date } | null;
  existingBookings: Booking[];
  isManager: boolean;
  facility: Facility;
  canCancelBooking: (booking: Booking) => Promise<boolean>;
  waitlistPosition?: number | null;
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
  waitlistPosition = null,
}) => {
  const { user } = useAuth();
  const [horses, setHorses] = useState<any[]>([]);
  const [filteredHorses, setFilteredHorses] = useState<any[]>([]);
  const [selectedHorse, setSelectedHorse] = useState<any | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancelPermissions, setCancelPermissions] = useState<{ [key: string]: boolean }>({});
  const [isMobile, setIsMobile] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 640);
    };

    handleResize(); // Set initial value
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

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
        const horsesData = horsesSnap.docs.map(doc => ({
          id: doc.id,
          ...doc.data(),
        }));

        // Filtern Sie die Pferde, die der Benutzer besitzen oder Co-Rider sind
        const availableHorses = horsesData.filter((horse: any) => {
          const isOwner = horse.owner.id === user.uid;
          const isApprovedCoRider = horse.coRiders?.[user.uid]?.status === 'approved';
          return isOwner || isApprovedCoRider;
        });

        setHorses(availableHorses);
        setFilteredHorses(availableHorses);
        setLoading(false);
      } catch (error) {
        console.error('Error loading horses:', error);
        setError('Pferde konnten nicht geladen werden');
        setLoading(false);
      }
    };

    loadHorses();
  }, [user, isOpen]);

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
      setIsSubmitting(true);
      await onBook(selectedHorse.id);
      onClose();
    } catch (error: any) {
      console.error('Error creating booking:', error);
      setError(error.message || 'Die Buchung konnte nicht erstellt werden');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleJoinWaitlist = async () => {
    if (!selectedSlot || !onJoinWaitlist) return;

    try {
      setIsSubmitting(true);
      await onJoinWaitlist(generateBookingSlotId(selectedSlot));
      onClose();
    } catch (error: any) {
      console.error('Error joining waitlist:', error);
      setError(error.message || 'Das Eintragen auf die Warteliste ist fehlgeschlagen');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConfirmBooking = async (booking: Booking) => {
    if (!isManager) return;

    try {
      await onConfirmBooking(booking);
    } catch (error: any) {
      console.error('Error confirming booking:', error);
      setError(error.message || 'Die Buchung konnte nicht bestätigt werden.');
    }
  };

  const handleCancelBooking = async (booking: Booking) => {
    try {
      const hasPermission = await canCancelBooking(booking);
      if (!hasPermission) {
        setError('Sie haben keine Berechtigung, diese Buchung zu stornieren.');
        return;
      }

      await onCancelBooking(booking);
    } catch (error: any) {
      console.error('Error canceling booking:', error);
      setError(error.message || 'Die Buchung konnte nicht storniert werden.');
    }
  };

  const generateBookingSlotId = (slot: { start: Date; end: Date }) => {
    return `${slot.start.toISOString()}-${slot.end.toISOString()}`;
  };

  if (!isOpen || !selectedSlot) return null;

  return (
    <div className="fixed inset-0 bg-gray-500 bg-opacity-75 z-50 flex items-center justify-center overflow-auto">
      <div
        className={`bg-white dark:bg-gray-800 rounded-lg shadow-xl w-full max-w-lg mx-4 my-8 ${
          isMobile ? 'min-h-screen' : 'max-h-[90vh]'
        } flex flex-col`}
      >
        {/* Header */}
        <div className="flex justify-between items-center p-4 border-b border-gray-200 dark:border-gray-700">
          <h3 className="text-lg font-medium text-gray-900 dark:text-white">Buchungsübersicht</h3>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-500 dark:hover:text-gray-300 transition-colors"
            aria-label="Schließen"
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Slot Information */}
          <div className="bg-blue-50 dark:bg-blue-900/50 rounded-md p-4">
            <p className="text-sm font-medium text-blue-900 dark:text-blue-100">
              {selectedSlot.start.toLocaleDateString('de-DE', {
                weekday: 'long',
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}
            </p>
            <p className="mt-1 text-sm text-blue-700 dark:text-blue-200">
              {selectedSlot.start.toLocaleTimeString('de-DE', {
                hour: '2-digit',
                minute: '2-digit',
              })}{' '}
              Uhr
              <span className="ml-2 text-xs">
                ({facility.bookingSettings.defaultDuration} Minuten)
              </span>
            </p>
          </div>

          {/* Search and Select Horse */}
          <div>
            <div className="relative">
              <input
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                className="block w-full pl-3 pr-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md text-gray-900 dark:text-white bg-white dark:bg-gray-700 placeholder-gray-500 dark:placeholder-gray-400 focus:outline-none focus:ring-indigo-500 focus:border-indigo-500"
                placeholder="Pferd oder Besitzer suchen..."
                aria-label="Suche nach Pferd oder Besitzer"
              />
            </div>

            <div className="mt-4 space-y-2 max-h-60 overflow-y-auto">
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
                    }`}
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
                          <div className="flex items-center space-x-2">
                            {horse.booking.status === 'pending' && isManager && (
                              <button
                                onClick={() => handleConfirmBooking(horse.booking)}
                                className="p-1.5 rounded-full text-green-600 hover:text-green-700 dark:text-green-400 dark:hover:text-green-300 hover:bg-green-100 dark:hover:bg-green-900/50"
                                title="Buchung bestätigen"
                                aria-label="Buchung bestätigen"
                              >
                                <CheckCircle className="h-4 w-4" />
                              </button>
                            )}
                            {cancelPermissions[horse.id] && (
                              <button
                                onClick={() => handleCancelBooking(horse.booking)}
                                className="p-1.5 rounded-full hover:bg-red-100 dark:hover:bg-red-900/50"
                                title="Buchung stornieren"
                                aria-label="Buchung stornieren"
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
          </div>

          {/* Warteliste Button */}
          {selectedSlot && existingBookings.length >= facility.capacity && onJoinWaitlist && (
            <div className="mt-6 pt-6 border-t border-gray-200 dark:border-gray-700">
              <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                Dieser Zeitslot ist bereits ausgebucht. Sie können sich auf die Warteliste setzen lassen.
              </p>
              {!isSubmitting && waitlistPosition === null ? (
                <button
                  onClick={handleJoinWaitlist}
                  disabled={isSubmitting}
                  className={`w-full px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white 
                    ${!isSubmitting
                      ? 'bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600'
                      : 'bg-gray-300 dark:bg-gray-600 cursor-not-allowed'
                    }`}
                  aria-label="Auf Warteliste setzen"
                >
                  Auf Warteliste setzen
                </button>
              ) : waitlistPosition !== null ? (
                <p className="text-sm text-gray-700 dark:text-gray-300">
                  Sie sind aktuell Nr. {waitlistPosition} auf der Warteliste.
                </p>
              ) : (
                <button
                  disabled={isSubmitting}
                  className="w-full px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-gray-300 dark:bg-gray-600 cursor-not-allowed"
                >
                  Warteliste wird bearbeitet...
                </button>
              )}
            </div>
          )}

          {/* Fehleranzeige */}
          {error && (
            <div className="mt-4 p-4 bg-red-50 dark:bg-red-900/50 rounded-md">
              <p className="text-sm text-red-700 dark:text-red-200">{error}</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex-shrink-0 p-4 bg-gray-50 dark:bg-gray-700 border-t border-gray-200 dark:border-gray-600">
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-md shadow-sm text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
              aria-label="Abbrechen"
            >
              Abbrechen
            </button>
            {!selectedHorse?.booking && horses.some(h => !h.booking) && (
              <button
                onClick={handleSubmit}
                disabled={!selectedHorse || isSubmitting}
                className={`w-full sm:w-auto px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white 
                  ${selectedHorse && !isSubmitting
                    ? 'bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600'
                    : 'bg-gray-300 dark:bg-gray-600 cursor-not-allowed'
                  }`}
                aria-label="Buchung bestätigen"
              >
                {isSubmitting ? 'Buchung wird bestätigt...' : 'Buchung bestätigen'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default BookingModal;
