import React, { useState, useEffect } from 'react';
import { collection, query, getDocs } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { X, Clock, CheckCircle } from 'lucide-react';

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
  selectedSlot,
  existingBookings = [],
  onCancelBooking,
  isManager,
  facility,
  canCancelBooking
}) => {
  const { user } = useAuth();
  const [horses, setHorses] = useState<any[]>([]);
  const [filteredHorses, setFilteredHorses] = useState<any[]>([]);
  const [selectedHorse, setSelectedHorse] = useState<any | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Reset state when modal opens/closes
  useEffect(() => {
    if (isOpen) {
      setSelectedHorse(null);
      setSearchTerm('');
      setError(null);
    }
  }, [isOpen]);

  // Load available horses
  useEffect(() => {
    const loadHorses = async () => {
      if (!user || !isOpen) return;

      try {
        setLoading(true);
        setError(null);

        // Debug logs
        console.log('Loading horses with:', {
          existingBookings,
          userId: user.uid,
          isManager
        });

        const horsesRef = collection(db, 'horses');
        const horsesQuery = query(horsesRef);
        const horsesSnap = await getDocs(horsesQuery);
        const horsesData = horsesSnap.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        }));

        console.log('Loaded horses from DB:', horsesData);

        // Process existing bookings and create a map
        const bookingsMap = new Map();
        existingBookings.forEach(booking => {
          const processedBooking = {
            ...booking,
            startTime: booking.startTime instanceof Date 
              ? booking.startTime 
              : booking.startTime.toDate()
          };
          console.log('Processing booking:', {
            bookingId: booking.id,
            horseId: booking.horseId,
            processedBooking
          });
          bookingsMap.set(booking.horseId, processedBooking);
        });

        console.log('Created bookings map:', Object.fromEntries(bookingsMap));

        // Filter and enhance the horse list
        const availableAndBookedHorses = horsesData
          .filter(horse => {
            const isOwner = horse.owner.id === user.uid;
            const isApprovedCoRider = horse.coRiders?.[user.uid]?.status === 'approved';
            const isBooked = bookingsMap.has(horse.id);
            
            console.log('Filtering horse:', {
              horseName: horse.name,
              horseId: horse.id,
              isOwner,
              isApprovedCoRider,
              isBooked,
              shouldShow: isBooked || isManager || isOwner || isApprovedCoRider
            });
            
            return isBooked || isManager || isOwner || isApprovedCoRider;
          })
          .map(horse => {
            const booking = bookingsMap.get(horse.id);
            
            console.log('Mapping horse:', {
              horseName: horse.name,
              horseId: horse.id,
              hasBooking: !!booking,
              bookingDetails: booking
            });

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

        console.log('Final processed horses:', availableAndBookedHorses);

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
  }, [user, isManager, isOpen, existingBookings]);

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

  // Handle scroll lock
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

  if (!isOpen || !selectedSlot) return null;

  const renderHorseButton = (horse: any) => {
    const isBooked = !!horse.booking;

    return (
      <div
        key={horse.id}
        className={`w-full px-4 py-3 rounded-md transition-colors ${
          selectedHorse?.id === horse.id
            ? 'bg-indigo-50 dark:bg-indigo-900 border-2 border-indigo-500 dark:border-indigo-400'
            : 'border border-gray-300 dark:border-gray-600'
        } ${isBooked ? 'bg-gray-50 dark:bg-gray-700' : ''}`}
      >
        <div className="flex justify-between items-center">
          <div className="flex-1">
            <div className="flex items-center justify-between">
              <span className="font-medium text-gray-900 dark:text-white">
                {horse.name}
              </span>
              {isBooked && (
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
            {!isBooked && (
              <button
                onClick={() => setSelectedHorse(horse)}
                className="px-3 py-1 text-sm font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900 rounded"
              >
                Auswählen
              </button>
            )}
            {isBooked && (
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
                {canCancelBooking(horse.booking) && (
                  <button
                    onClick={() => onCancelBooking(horse.booking)}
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
    );
  };

  return (
    <div className="fixed inset-0 bg-gray-500 bg-opacity-75 z-50 overflow-hidden">
      <div className="h-full sm:h-auto sm:flex sm:items-center sm:justify-center sm:p-4">
        <div className="h-full sm:h-auto w-full sm:max-w-lg bg-white dark:bg-gray-800 sm:rounded-lg flex flex-col">
          <div className="flex-shrink-0 flex justify-between items-center p-4 border-b border-gray-200 dark:border-gray-700">
            <h3 className="text-lg font-medium text-gray-900 dark:text-white">Buchungsübersicht</h3>
            <button 
              onClick={onClose}
              className="text-gray-400 hover:text-gray-500 dark:hover:text-gray-300 transition-colors"
            >
              <X className="h-6 w-6" />
            </button>
          </div>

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
              <div className="flex items-center mt-1 text-sm text-blue-700 dark:text-blue-200">
                <Clock className="h-4 w-4 mr-1" />
                {selectedSlot.start.toLocaleTimeString('de-DE', { 
                  hour: '2-digit',
                  minute: '2-digit'
                })} Uhr
                <span className="ml-2 text-xs">
                  ({facility.bookingSettings.defaultDuration} Minuten)
                </span>
              </div>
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
                  filteredHorses.map(renderHorseButton)
                )}
              </div>
            </div>

            {error && (
              <div className="p-4 bg-red-50 dark:bg-red-900/50 rounded-md">
                <p className="text-sm text-red-700 dark:text-red-200">{error}</p>
              </div>
            )}
          </div>

          <div className="flex-shrink-0 p-4 bg-gray-50 dark:bg-gray-700 border-t border-gray-200 dark:border-gray-600">
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
              <button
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
