// src/components/bookings/BookingModal.tsx

import React, { useState, useEffect, useCallback } from 'react';
import { 
  collection, query, getDocs, where, doc, getDoc, Timestamp, deleteDoc, addDoc, updateDoc, runTransaction, limit 
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { X, CheckCircle } from 'lucide-react';
import { isSameDay, startOfDay, endOfDay, subMinutes } from 'date-fns';
import { createNotification, BookingPendingConfirmationNotification } from '../../utils/notifications';
import classNames from 'classnames'; // Importieren der classnames-Bibliothek für bedingte Klassen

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
}

interface Facility {
  id: string;
  name: string;
  bookingSettings: {
    minBookingNotice: number; // in Minuten
    defaultDuration: number; // in Minuten
    capacity?: number; // Annahme: Kapazität ist Teil der Buchungseinstellungen
  };
}

interface BookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBook: (horseId: string) => Promise<void>;
  onConfirmBooking: (booking: Booking) => Promise<void>;
  onCancelBooking: (booking: Booking) => Promise<void>;
  selectedSlot: { start: Date; end: Date } | null;
  isManager: boolean;
  facility: Facility;
  canCancelBooking: (booking: Booking) => Promise<boolean>;
}

export const BookingModal: React.FC<BookingModalProps> = ({
  isOpen,
  onClose,
  onBook,
  onConfirmBooking,
  onCancelBooking,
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
  const [isSlotFull, setIsSlotFull] = useState<boolean>(false);
  const [cancelPermissions, setCancelPermissions] = useState<{ [key: string]: boolean }>({});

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
      loadAllData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, selectedSlot, facility]);

  // Funktion zum Laden aller notwendigen Daten
  const loadAllData = useCallback(async () => {
    if (!isOpen || !selectedSlot || !facility?.id) return;
    setLoading(true);
    setError(null);
    try {
      await Promise.all([
        loadHorses(),
        loadSlotBookings(),
        checkCapacity(),
        computeCancelPermissions()
      ]);
    } catch (err: any) {
      console.error("Fehler beim Laden der Daten:", err);
      setError(err.message || 'Daten konnten nicht geladen werden');
    }
    setLoading(false);
  }, [isOpen, selectedSlot, facility]);

  // Lade alle Pferde aus Firestore
  const loadHorses = useCallback(async () => {
    const horsesSnap = await getDocs(collection(db, 'horses'));
    const horsesData = horsesSnap.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as any[];

    const horsesList: Horse[] = horsesData.map(h => ({
      ...h,
      booking: null
    }));

    setHorses(horsesList);
    setFilteredHorses(horsesList);
  }, []);

  // Lade alle Buchungen für den ausgewählten Slot
  const loadSlotBookings = useCallback(async () => {
    if (!selectedSlot || !facility?.id) return;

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
    let hasPendingConfirmation = false;

    const bookingPromises = bookingsSnap.docs.map(async (docSnap) => {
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
          userDisplayName: data.userId, // Platzhalter, wird aktualisiert
          status: data.status,
          startTime: bookingStart,
          endTime: data.endTime.toDate()
        };

        // Benutzer- und Pferdenamen parallel laden
        const [userDoc, horseDoc] = await Promise.all([
          getDoc(doc(db, 'users', b.userId)),
          getDoc(doc(db, 'horses', b.horseId))
        ]);

        if (userDoc.exists()) {
          const uData = userDoc.data();
          b.userDisplayName = uData.name || uData.email || b.userId;
        }

        if (horseDoc.exists()) {
          const hData = horseDoc.data();
          b.horseName = hData.name || b.horseId;
        }

        // Berechne und prüfe die confirmationDeadline
        if (data.confirmationDeadline) {
          const deadline = data.confirmationDeadline.toDate();
          if (b.status === 'pending-confirmation' && new Date() > deadline) {
            // Deadline überschritten, Buchung löschen
            await deleteDoc(doc(db, 'bookings', b.id));
            console.log(`Buchung ${b.id} wurde aufgrund abgelaufener Frist gelöscht.`);
            return; // Diese Buchung wird nicht weiter verarbeitet
          } else {
            b.confirmationDeadline = deadline;
            if (b.status === 'pending-confirmation') {
              hasPendingConfirmation = true;
            }
          }
        }

        slotBookings.push(b);
      }
    });

    await Promise.all(bookingPromises);

    // Weisen der Buchungen den Pferden zu
    setHorses(prevHorses => prevHorses.map(horse => ({
      ...horse,
      booking: slotBookings.find(b => b.horseId === horse.id) || null
    })));

    setFilteredHorses(prevFiltered => prevFiltered.map(horse => ({
      ...horse,
      booking: slotBookings.find(b => b.horseId === horse.id) || null
    })));
  }, [selectedSlot, facility]);

  // Überprüfe die Kapazität des Slots
  const checkCapacity = useCallback(async () => {
    if (!selectedSlot || !facility?.id || !isOpen) return;

    const facilityDoc = await getDoc(doc(db, 'facilities', facility.id));
    if (!facilityDoc.exists()) {
      setIsSlotFull(false);
      return;
    }

    const facilityData = facilityDoc.data();
    const capacity = facilityData.bookingSettings.capacity || 1;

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
  }, [selectedSlot, facility, isOpen]);

  // Berechne die Berechtigungen zum Stornieren
  const computeCancelPermissions = useCallback(async () => {
    const permissions: { [key: string]: boolean } = {};
    for (const horse of horses) {
      if (horse.booking) {
        permissions[horse.id] = await canCancelBooking(horse.booking);
      } else {
        permissions[horse.id] = false;
      }
    }
    setCancelPermissions(permissions);
  }, [horses, canCancelBooking]);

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

  // Handle für das Stornieren einer Buchung
  const handleCancelBookingInternal = async (booking: Booking) => {
    try {
      await onCancelBooking(booking);

      await Promise.all([
        loadSlotBookings(),
        checkCapacity(),
        computeCancelPermissions()
      ]);

      // Entferne alle weiteren Wartelisten-bezogenen Logiken

    } catch (error: any) {
      console.error('Error canceling booking:', error);
      setError(error.message || 'Buchung konnte nicht storniert werden');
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
      await Promise.all([
        loadSlotBookings(),
        checkCapacity(),
        computeCancelPermissions()
      ]);
      return;
    }

    // Bestätigen
    await updateDoc(doc(db, 'bookings', booking.id), { status: 'confirmed' });
    await Promise.all([
      loadSlotBookings(),
      checkCapacity(),
      computeCancelPermissions()
    ]);
    setError(null);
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
        className={classNames(
          'min-h-full',
          {
            'h-full': isMobile,
            'py-6': !isMobile
          },
          'flex items-center justify-center'
        )}
      >
        <div
          className={classNames(
            'w-full',
            {
              'h-full': isMobile,
              'max-h-[calc(100vh-3rem)]': !isMobile,
              'max-w-lg': !isMobile,
              'rounded-none': isMobile,
              'rounded-lg shadow-xl': !isMobile
            },
            'bg-white dark:bg-gray-800',
            'flex flex-col relative'
          )}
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
            {/* Selected Slot Information */}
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

            {/* Search Input */}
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

              {/* Horse List */}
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
                      // Handle pending-confirmation logic
                      if (booking.status === 'pending-confirmation') {
                        if (booking.confirmationDeadline && new Date() <= booking.confirmationDeadline) {
                          const deadlineFormatted = booking.confirmationDeadline.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
                          statusText = `Nachrückend, bitte bis ${deadlineFormatted} übernehmen`;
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
                      } else if (booking.status === 'pending' && isManager) {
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
                        statusText = `Gebucht von ${booking.userDisplayName}`;
                      }

                      // X Button immer zeigen, wenn eine Buchung existiert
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

                    return (
                      <div
                        key={horse.id}
                        className={classNames(
                          'w-full px-4 py-3 rounded-md transition-colors',
                          {
                            'bg-indigo-50 dark:bg-indigo-900/50 border-2 border-indigo-500 dark:border-indigo-400': selectedHorse?.id === horse.id,
                            'border border-gray-300 dark:border-gray-600': selectedHorse?.id !== horse.id,
                            'bg-gray-50 dark:bg-gray-700': horse.booking
                          }
                        )}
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
                            {!horse.booking && (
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
              <button
                onClick={handleSubmit}
                disabled={!selectedHorse || isSlotFull}
                className={classNames(
                  'w-full sm:w-auto px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white',
                  {
                    'bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600': selectedHorse && !isSlotFull,
                    'bg-gray-300 dark:bg-gray-600 cursor-not-allowed': !selectedHorse || isSlotFull
                  }
                )}
              >
                Buchung bestätigen
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default BookingModal;