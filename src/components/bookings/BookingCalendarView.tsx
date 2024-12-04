// src/components/bookings/BookingCalendarView.tsx
import React, { useState, useEffect } from 'react';
import { collection, query, onSnapshot, addDoc, deleteDoc, doc, getDoc, updateDoc, Timestamp } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { useUserRole } from '../../hooks/useUserRole';
import { useHorseAccess } from '../../hooks/useHorseAccess';
import { validateBooking } from '../../utils/bookingValidation';
import { createNotification } from '../../utils/notifications';
import { BookingCalendar } from './BookingCalendar';
import { BookingModal } from './BookingModal';
import { ErrorModal } from '../common/ErrorModal';
import { BlockedTimeModal } from './BlockedTimeModal';
import { ChevronLeft, Calendar, CalendarDays } from 'lucide-react';

interface BookingCalendarViewProps {
  facilityId: string;
  onBack: () => void;
}

export const BookingCalendarView: React.FC<BookingCalendarViewProps> = ({
  facilityId,
  onBack
}) => {
  const { user } = useAuth();
  const { isManager } = useUserRole();
  const { canManageHorse } = useHorseAccess();
  const [facility, setFacility] = useState<any>(null);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [selectedTimeSlot, setSelectedTimeSlot] = useState<{ start: Date; end: Date } | null>(null);
  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [bookings, setBookings] = useState<any[]>([]);
  const [view, setView] = useState<'day' | 'week'>('day');
  const [isMobile, setIsMobile] = useState(false);
  const [windowWidth, setWindowWidth] = useState(window.innerWidth);
  const [selectedSlotBookings, setSelectedSlotBookings] = useState<any[]>([]);

  useEffect(() => {
    const handleResize = () => {
      const width = window.innerWidth;
      setIsMobile(width < 768);
      setWindowWidth(width);
    };

    window.addEventListener('resize', handleResize);
    handleResize();
    
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (windowWidth < 768 && view === 'week') {
      setView('day');
    }
  }, [windowWidth]);

  useEffect(() => {
    const unsubscribe = onSnapshot(
      query(collection(db, 'bookings')),
      async (snapshot) => {
        const bookingsData = await Promise.all(
          snapshot.docs
            .filter(doc => doc.data().facilityId === facilityId)
            .map(async docSnapshot => {
              const bookingData = docSnapshot.data();
              const horseDoc = await getDoc(doc(db, 'horses', bookingData.horseId));
              const horseData = horseDoc.data();
              const userDoc = await getDoc(doc(db, 'users', bookingData.userId));
              const userData = userDoc.data();

              return {
                id: docSnapshot.id,
                ...bookingData,
                startTime: bookingData.startTime instanceof Date
                  ? bookingData.startTime
                  : bookingData.startTime.toDate(),
                endTime: bookingData.endTime instanceof Date
                  ? bookingData.endTime
                  : bookingData.endTime.toDate(),
                horseName: horseData?.name || 'Unbekanntes Pferd',
                userDisplayName: userData?.name || userData?.email || 'Unbekannter Benutzer',
                horseId: bookingData.horseId,
                userId: bookingData.userId,
                horseOwnerId: horseData?.owner?.id,
                status: bookingData.status || 'pending'
              };
            })
        );
        setBookings(bookingsData);

        if (selectedTimeSlot) {
          const slotBookings = bookingsData.filter(booking => {
            const bookingHour = booking.startTime.getHours();
            const bookingMinute = booking.startTime.getMinutes();
            const slotHour = selectedTimeSlot.start.getHours();
            const slotMinute = selectedTimeSlot.start.getMinutes();
            
            return bookingHour === slotHour && 
                   bookingMinute === slotMinute && 
                   booking.startTime.toDateString() === selectedTimeSlot.start.toDateString();
          });
          setSelectedSlotBookings(slotBookings);
        }
      }
    );

    return () => unsubscribe();
  }, [facilityId, selectedTimeSlot]);

  useEffect(() => {
    const unsubscribe = onSnapshot(
      doc(db, 'facilities', facilityId),
      (snapshot) => {
        if (snapshot.exists()) {
          const facilityData = snapshot.data();
          setFacility({
            id: facilityId,
            ...facilityData,
            blockedTimes: facilityData.blockedTimes?.map((block: any) => ({
              ...block,
              start: block.start.toDate(),
              end: block.end.toDate(),
              recurrenceEnd: block.recurrenceEnd?.toDate()
            })) || []
          });
        }
      }
    );

    return () => unsubscribe();
  }, [facilityId]);

  const canCancelBooking = async (booking: any): Promise<boolean> => {
    if (!user) {
      console.log('No user logged in');
      return false;
    }

    console.log('Checking cancel permissions:', {
      userId: user.uid,
      isManager,
      bookingUserId: booking.userId,
      horseId: booking.horseId
    });

    if (isManager) {
      console.log('User is manager - allowing cancel');
      return true;
    }
    
    if (booking.userId === user.uid) {
      console.log('User is booking creator - allowing cancel');
      return true;
    }

    try {
      const horseDoc = await getDoc(doc(db, 'horses', booking.horseId));
      if (!horseDoc.exists()) {
        console.log('Horse document not found');
        return false;
      }
      
      const horseData = horseDoc.data();
      console.log('Horse data:', {
        ownerId: horseData.owner?.id,
        currentUserId: user.uid,
        coRiders: horseData.coRiders
      });

      // Besitzer darf immer stornieren
      if (horseData.owner?.id === user.uid) {
        console.log('User is horse owner - allowing cancel');
        return true;
      }
      
      // Co-Riders dürfen stornieren, wenn sie approved sind
      const isApprovedCoRider = horseData.coRiders?.[user.uid]?.status === 'approved';
      if (isApprovedCoRider) {
        console.log('User is approved co-rider - allowing cancel');
        return true;
      }
      
      console.log('No permission found for cancellation');
      return false;
    } catch (error) {
      console.error('Error checking booking permissions:', error);
      return false;
    }
  };

  const handleBooking = async (horseId: string) => {
    if (!selectedTimeSlot || !facility || !user) return;

    try {
      await validateBooking(
        facilityId,
        horseId,
        selectedTimeSlot.start,
        selectedTimeSlot.end,
        facility.bookingSettings,
        isManager
      );

      const bookingData = {
        facilityId,
        horseId,
        userId: user.uid,
        startTime: Timestamp.fromDate(selectedTimeSlot.start),
        endTime: Timestamp.fromDate(selectedTimeSlot.end),
        createdAt: Timestamp.now(),
        status: facility.bookingSettings.autoConfirm ? 'confirmed' : 'pending'
      };

      const bookingRef = await addDoc(collection(db, 'bookings'), bookingData);
      setSelectedTimeSlot(null);
      setIsBookingModalOpen(false);

      const horseDoc = await getDoc(doc(db, 'horses', horseId));
      const horseData = horseDoc.data();

      if (horseData?.owner?.id !== user.uid) {
        await createNotification({
          recipientId: horseData?.owner?.id,
          priority: 'high',
          metadata: {
            type: 'BOOKING_CREATED',
            bookingId: bookingRef.id,
            facilityName: facility.name,
            horseName: horseData?.name,
            startTime: selectedTimeSlot.start
          }
        });
      }

      if (horseData?.coRiders) {
        await Promise.all(
          Object.entries(horseData.coRiders)
            .filter(([_, coRider]: [string, any]) => coRider.status === 'approved')
            .map(([coRiderId]) => 
              createNotification({
                recipientId: coRiderId,
                priority: 'medium',
                metadata: {
                  type: 'BOOKING_CREATED',
                  bookingId: bookingRef.id,
                  facilityName: facility.name,
                  horseName: horseData?.name,
                  startTime: selectedTimeSlot.start
                }
              })
            )
        );
      }
    } catch (error: any) {
      console.error('Error creating booking:', error);
      setError(error.message || 'Die Buchung konnte nicht erstellt werden.');
    }
  };

  const handleJoinWaitlist = async (horseId: string, horseName: string) => {
    if (!selectedTimeSlot || !facility || !user) return;

    try {
      // Create waitlist entry in Firestore
      await addDoc(collection(db, 'waitlist'), {
        facilityId,
        horseId,
        horseName,
        userId: user.uid,
        startTime: Timestamp.fromDate(selectedTimeSlot.start),
        endTime: Timestamp.fromDate(selectedTimeSlot.end),
        createdAt: Timestamp.now(),
        status: 'pending'
      });

      setSuccess(`Sie wurden erfolgreich auf die Warteliste für ${horseName} gesetzt.`);
      setSelectedTimeSlot(null);
      setIsBookingModalOpen(false);

      // Notify facility owner
      await createNotification({
        recipientId: facility.ownerId,
        priority: 'medium',
        metadata: {
          type: 'WAITLIST_ENTRY',
          facilityName: facility.name,
          horseName: horseName,
          startTime: selectedTimeSlot.start
        }
      });
    } catch (error: any) {
      console.error('Error joining waitlist:', error);
      setError('Sie konnten nicht auf die Warteliste gesetzt werden.');
      setIsWaitlistModalOpen(false);
    }
  };

  const handleAddToWaitlist = async () => {
    if (!selectedHorse || !onJoinWaitlist) {
      setError('Warteliste-Funktion ist nicht verfügbar oder kein Pferd ausgewählt.');
      return;
    }

    try {
      await onJoinWaitlist(selectedHorse.id, selectedHorse.name);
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
                              {cancelPermissions[horse.id] && (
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
                  ))
                )}
              </div>

              {/* Warteliste Button */}
              {onJoinWaitlist && existingBookings.length >= facility.capacity && (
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
