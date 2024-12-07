// src/components/bookings/BookingModal.tsx

import React, { useState, useEffect, useCallback } from 'react';
import { 
  collection, query, getDocs, where, doc, getDoc, Timestamp, deleteDoc, addDoc, updateDoc, runTransaction, limit, orderBy 
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { X, CheckCircle } from 'lucide-react';
import { isSameDay, startOfDay, endOfDay, subMinutes } from 'date-fns';
import { createNotification, BookingPendingConfirmationNotification } from '../../utils/notifications';
import classNames from 'classnames'; // Importing classnames for conditional class handling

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

interface Facility {
  id: string;
  name: string;
  bookingSettings: {
    minBookingNotice: number; // in Minuten
    defaultDuration: number; // in Minuten
    capacity?: number; // Assuming capacity is part of bookingSettings
  };
}

interface BookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onBook: (horseId: string) => Promise<void>;
  onConfirmBooking: (booking: Booking) => Promise<void>;
  onCancelBooking: (booking: Booking) => Promise<void>;
  selectedSlot: { start: Date; end: Date } | null;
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
  const [hasWaitlistEntry, setHasWaitlistEntry] = useState<boolean>(false);

  // Handle window resize for responsive design
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 640);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Prevent body scroll when modal is open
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

  // Load all data when modal opens
  useEffect(() => {
    if (isOpen) {
      setSelectedHorse(null);
      setSearchTerm('');
      setError(null);
      loadAllData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, selectedSlot, facility]);

  // Function to load all necessary data
  const loadAllData = useCallback(async () => {
    if (!isOpen || !selectedSlot || !facility?.id) return;
    setLoading(true);
    setError(null);
    try {
      await Promise.all([
        loadHorses(),
        loadSlotBookings(),
        loadWaitlistForSlot(),
        checkCapacity(),
        computeCancelPermissions()
      ]);
    } catch (err: any) {
      console.error("Fehler beim Laden der Daten:", err);
      setError(err.message || 'Daten konnten nicht geladen werden');
    }
    setLoading(false);
  }, [isOpen, selectedSlot, facility]);

  // Load all horses from Firestore
  const loadHorses = useCallback(async () => {
    const horsesSnap = await getDocs(collection(db, 'horses'));
    const horsesData = horsesSnap.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    })) as any[];

    const horsesList: Horse[] = horsesData.map(h => ({
      ...h,
      booking: null,
      waitlist: []
    }));

    setHorses(horsesList);
    setFilteredHorses(horsesList);
  }, []);

  // Load all bookings for the selected slot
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
          userDisplayName: data.userId, // Placeholder, to be updated
          status: data.status,
          startTime: bookingStart,
          endTime: data.endTime.toDate()
        };

        // Fetch user and horse names in parallel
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

        // Calculate and check confirmationDeadline
        if (data.confirmationDeadline) {
          const deadline = data.confirmationDeadline.toDate();
          if (b.status === 'pending-confirmation' && new Date() > deadline) {
            // Deadline passed, delete booking
            await deleteDoc(doc(db, 'bookings', b.id));
            console.log(`Buchung ${b.id} wurde aufgrund abgelaufener Frist gelöscht.`);
            return; // Skip adding this booking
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

    // Assign bookings to horses
    setHorses(prevHorses => prevHorses.map(horse => ({
      ...horse,
      booking: slotBookings.find(b => b.horseId === horse.id) || null
    })));

    setFilteredHorses(prevFiltered => prevFiltered.map(horse => ({
      ...horse,
      booking: slotBookings.find(b => b.horseId === horse.id) || null
    })));

    // Check if there are any waitlist entries
    const existingWaitlistEntries = await getWaitlistEntriesCount();
    setHasWaitlistEntry(existingWaitlistEntries >= 1);
  }, [selectedSlot, facility]);

  // Function to count waitlist entries for the slot
  const getWaitlistEntriesCount = useCallback(async (): Promise<number> => {
    if (!selectedSlot || !facility?.id) return 0;

    const waitlistRef = collection(db, 'waitlist');
    const qWaitlist = query(
      waitlistRef,
      where('facilityId', '==', facility.id),
      where('startTime', '==', Timestamp.fromDate(selectedSlot.start))
    );

    const waitlistSnap = await getDocs(qWaitlist);
    return waitlistSnap.size;
  }, [selectedSlot, facility]);

  // Load the waitlist for the selected slot (alle Einträge)
  const loadWaitlistForSlot = useCallback(async () => {
    if (!selectedSlot || !facility?.id || !isOpen) {
      setLocalWaitlistEntries([]);
      setHasWaitlistEntry(false);
      return;
    }

    const waitlistRef = collection(db, 'waitlist');
    const qWaitlist = query(
      waitlistRef,
      where('facilityId', '==', facility.id),
      where('startTime', '==', Timestamp.fromDate(selectedSlot.start)),
      orderBy('createdAt', 'asc') // Order by creation time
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
        const entry: Booking = {
          id: docSnap.id,
          horseId: data.horseId,
          userId: data.userId,
          userDisplayName: data.userId, // Platzhalter, wird später aktualisiert
          status: 'waitlist',
          startTime: wStart,
          endTime: wEnd,
          createdAt: data.createdAt?.toDate() || new Date()
        };
        return entry;
      }
      return null;
    }).filter(entry => entry !== null) as Booking[];

    // Sort waitlist by creation time
    slotWaitlist.sort((a, b) => (a.createdAt!.getTime() - b.createdAt!.getTime()));

    // Fetch user and horse names in parallel
    const enhancedWaitlist = await Promise.all(slotWaitlist.map(async (entry) => {
      const [userDoc, horseDoc] = await Promise.all([
        getDoc(doc(db, 'users', entry.userId)),
        getDoc(doc(db, 'horses', entry.horseId))
      ]);

      if (userDoc.exists()) {
        const uData = userDoc.data();
        entry.userDisplayName = uData.name || uData.email || entry.userId;
      }

      if (horseDoc.exists()) {
        const hData = horseDoc.data();
        entry.horseName = hData.name || entry.horseId;
      }

      return entry;
    }));

    setLocalWaitlistEntries(enhancedWaitlist);

    // Check if the current user has a waitlist entry
    const userWaitlist = enhancedWaitlist.filter(entry => entry.userId === user?.uid);
    setHasWaitlistEntry(userWaitlist.length > 0);
  }, [selectedSlot, facility, isOpen, user]);

  // Check the capacity of the slot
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

  // Compute permissions to cancel bookings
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

  // Handle booking confirmation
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

  // Handle joining the waitlist
  const handleJoinWaitlist = async () => {
    if (!selectedHorse) return;

    // Check if the user already has a waitlist entry
    if (hasWaitlistEntry) {
      setError('Es existiert bereits ein Wartelistenplatz für diesen Slot.');
      return;
    }

    // **Check: Horse should not have a pending-confirmation booking**
    if (selectedHorse.booking?.status === 'pending-confirmation') {
      setError('Dieses Pferd hat bereits eine unbestätigte Buchung und kann nicht erneut auf die Warteliste gesetzt werden.');
      return;
    }

    try {
      // Use Firestore transaction to avoid race conditions
      await runTransaction(db, async (transaction) => {
        const waitlistRef = collection(db, 'waitlist');
        const q = query(
          waitlistRef,
          where('facilityId', '==', facility.id),
          where('startTime', '==', Timestamp.fromDate(selectedSlot.start)),
          where('userId', '==', user?.uid || 'unknown'),
          limit(1)
        );

        const waitlistSnap = await getDocs(q);

        // Check if the user already has a waitlist entry
        if (!waitlistSnap.empty) {
          throw new Error('Es existiert bereits ein Wartelistenplatz für diesen Slot.');
        }

        // Add the waitlist entry
        const newWaitlistEntry = {
          facilityId: facility.id,
          horseId: selectedHorse.id,
          userId: user?.uid || 'unknown',
          startTime: Timestamp.fromDate(selectedSlot.start),
          endTime: Timestamp.fromDate(selectedSlot.end),
          createdAt: Timestamp.now()
        };

        await addDoc(waitlistRef, newWaitlistEntry);
      });

      // Reload waitlist and bookings
      await Promise.all([
        loadWaitlistForSlot(),
        loadSlotBookings(),
        checkCapacity(),
        computeCancelPermissions()
      ]);

      // Optional: Success message
      // setSuccess('Wartelistenplatz erfolgreich hinzugefügt!');
    } catch (error: any) {
      console.error('Error joining waitlist:', error);
      setError(error.message || 'Wartelistenplatz konnte nicht erstellt werden');
    }
  };

  // Handle booking cancellation
  const handleCancelBookingInternal = async (booking: Booking) => {
    try {
      await onCancelBooking(booking);

      await Promise.all([
        loadWaitlistForSlot(),
        loadSlotBookings(),
        checkCapacity()
      ]);

      if (localWaitlistEntries.length > 0) {
        const nextInLine = localWaitlistEntries[0];
        const minBookingNotice = facility.bookingSettings.minBookingNotice; // in Minuten

        // Calculate confirmationDeadline as slot.start - minBookingNotice
        const confirmationDeadline = subMinutes(selectedSlot.start, minBookingNotice);
        console.log(`MinBookingNotice: ${minBookingNotice} Minuten`);
        console.log(`ConfirmationDeadline: ${confirmationDeadline}`);

        const now = new Date();
        if (now > confirmationDeadline) {
          setError('Die Frist zur Bestätigung ist bereits abgelaufen.');
          return;
        }

        // Create new booking as pending-confirmation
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

        // Create notification for the user moving up
        const notification: BookingPendingConfirmationNotification = {
          type: 'BOOKING_PENDING_CONFIRMATION',
          bookingId: newBookingRef.id,
          facilityName: facility.name,
          horseName: nextInLine.horseName,
          startTime: nextInLine.startTime,
          createdAt: new Date(),
          recipientId: nextInLine.userId,
          priority: 'high'
        };

        await createNotification(notification);

        // Remove the waitlist entry
        await deleteDoc(doc(db, 'waitlist', nextInLine.id));

        await Promise.all([
          loadWaitlistForSlot(),
          loadSlotBookings(),
          checkCapacity(),
          computeCancelPermissions()
        ]);
      } else {
        await computeCancelPermissions();
      }

    } catch (error: any) {
      console.error('Error canceling booking:', error);
      setError(error.message || 'Buchung konnte nicht storniert werden');
    }
  };

  // Handle canceling a waitlist entry
  const handleCancelWaitlistEntryInternal = async (waitlistId: string) => {
    try {
      await deleteDoc(doc(db, 'waitlist', waitlistId));
      setLocalWaitlistEntries(prev => prev.filter(entry => entry.id !== waitlistId));
      setHasWaitlistEntry(prev => {
        // Check if there are still any entries by the user
        return localWaitlistEntries.some(entry => entry.id !== waitlistId && entry.userId === user?.uid);
      });
    } catch (error: any) {
      console.error('Error canceling waitlist entry:', error);
      setError(error.message || 'Wartelistenplatz konnte nicht storniert werden');
    }
  };

  // Handle confirming a pending-confirmation booking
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

    // Confirm the booking
    await updateDoc(doc(db, 'bookings', booking.id), { status: 'confirmed' });
    await Promise.all([
      loadSlotBookings(),
      checkCapacity(),
      computeCancelPermissions()
    ]);
    setError(null);
  };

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
                          // Only the concerned user can confirm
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
                      } else if (booking.status === 'pending') {
                        // Removed isManager check to allow all roles to see pending actions if needed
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

                      // Always show cancel button if a booking exists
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

              {/* Waitlist */}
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
                        {entry.userId === user?.uid && (
                          <button
                            onClick={() => handleCancelWaitlistEntryInternal(entry.id)}
                            className="text-red-500 dark:text-red-300 hover:text-red-600 dark:hover:text-red-400 text-xs"
                            title="Wartelistenplatz stornieren"
                          >
                            Stornieren
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Error Display */}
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
                  disabled={!selectedHorse || hasWaitlistEntry || (selectedHorse.booking?.status === 'pending-confirmation')}
                  className={classNames(
                    'w-full sm:w-auto px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white',
                    {
                      'bg-yellow-600 hover:bg-yellow-700 dark:bg-yellow-500 dark:hover:bg-yellow-600': selectedHorse && !hasWaitlistEntry && (selectedHorse.booking?.status !== 'pending-confirmation'),
                      'bg-gray-300 dark:bg-gray-600 cursor-not-allowed': !selectedHorse || hasWaitlistEntry || (selectedHorse.booking?.status === 'pending-confirmation')
                    }
                  )}
                >
                  Auf Warteliste setzen
                </button>
              ) : (
                <button
                  onClick={handleSubmit}
                  disabled={!selectedHorse}
                  className={classNames(
                    'w-full sm:w-auto px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white',
                    {
                      'bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600': selectedHorse,
                      'bg-gray-300 dark:bg-gray-600 cursor-not-allowed': !selectedHorse
                    }
                  )}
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
