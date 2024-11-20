import React, { useState, useEffect } from 'react';
import { collection, query, getDocs, QueryDocumentSnapshot, DocumentData } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { X, Loader2, AlertCircle } from 'lucide-react';
import { BookingCalendar } from './BookingCalendar';

interface BookingStatus {
  status: 'pending' | 'confirmed' | 'cancelled' | 'waitlist' | 'waitlist_promoted';
  waitlistPosition?: number;
}

interface Booking extends BookingStatus {
  id: string;
  facilityId: string;
  startTime: Date;
  endTime: Date;
  horseName: string;
  userId: string;
  createdAt: Date;
}

interface Facility {
  id: string;
  name: string;
  type: string;
  openingHours: any[];
  blockedTimes: any[];
  capacity: number;
  waitlistCapacity: number;
  bookingSettings: {
    defaultDuration: number;
    minBookingNotice: number;
    maxAdvanceBooking: number;
    autoConfirm: boolean;
    enableWaitlist: boolean;
  };
}

interface NewBookingProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => Promise<void>;
}

export const NewBooking: React.FC<NewBookingProps> = ({
  isOpen,
  onClose,
  onSubmit
}) => {
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [selectedFacility, setSelectedFacility] = useState<Facility | null>(null);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [selectedTimeSlot, setSelectedTimeSlot] = useState<any>(null);
  const [horseName, setHorseName] = useState('');
  const [existingBookings, setExistingBookings] = useState<Booking[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isFacilitiesLoading, setIsFacilitiesLoading] = useState(true);
  useEffect(() => {
    const fetchFacilities = async () => {
      try {
        setIsFacilitiesLoading(true);
        const facilitiesRef = collection(db, 'facilities');
        const facilitiesSnap = await getDocs(query(facilitiesRef));
        const facilitiesData = facilitiesSnap.docs.map(doc => ({
          id: doc.id,
          ...doc.data(),
          blockedTimes: doc.data().blockedTimes?.map((block: any) => ({
            ...block,
            start: block.start.toDate(),
            end: block.end.toDate(),
            recurrenceEnd: block.recurrenceEnd?.toDate()
          })) || []
        })) as Facility[];
        setFacilities(facilitiesData);
      } catch (error) {
        console.error('Error fetching facilities:', error);
        setError('Anlagen konnten nicht geladen werden');
      } finally {
        setIsFacilitiesLoading(false);
      }
    };

    fetchFacilities();
  }, []);

  useEffect(() => {
    const fetchBookings = async () => {
      if (!selectedFacility) return;

      try {
        const bookingsRef = collection(db, 'bookings');
        const bookingsSnap = await getDocs(query(bookingsRef));
        const bookingsData = bookingsSnap.docs
          .map(doc => {
            const data = doc.data();
            return {
              id: doc.id,
              ...data,
              startTime: data.startTime.toDate(),
              endTime: data.endTime.toDate()
            };
          })
          .filter(booking => 
            booking.facilityId === selectedFacility.id &&
            booking.status !== 'cancelled'
          ) as Booking[];
        
        setExistingBookings(bookingsData);
      } catch (error) {
        console.error('Error fetching bookings:', error);
        setError('Buchungen konnten nicht geladen werden');
      }
    };

    fetchBookings();
  }, [selectedFacility]);

  const getBookingType = () => {
    if (!selectedTimeSlot || !selectedFacility) return 'regular';

    const slotBookings = existingBookings.filter(booking =>
      booking.startTime.getTime() === selectedTimeSlot.start.getTime() &&
      booking.status !== 'waitlist' &&
      booking.status !== 'cancelled'
    );

    if (slotBookings.length < selectedFacility.capacity) {
      return 'regular';
    }

    if (selectedFacility.bookingSettings.enableWaitlist) {
      const waitlistBookings = existingBookings.filter(booking =>
        booking.startTime.getTime() === selectedTimeSlot.start.getTime() &&
        booking.status === 'waitlist'
      );

      if (waitlistBookings.length < selectedFacility.waitlistCapacity) {
        return 'waitlist';
      }
    }

    return 'full';
  };
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!selectedFacility || !selectedTimeSlot || !horseName.trim()) {
      setError('Bitte füllen Sie alle erforderlichen Felder aus');
      return;
    }

    const bookingType = getBookingType();
    if (bookingType === 'full') {
      setError('Dieser Zeitslot ist bereits vollständig ausgebucht');
      return;
    }

    setIsLoading(true);

    try {
      const waitlistPosition = bookingType === 'waitlist' 
        ? existingBookings.filter(b => 
            b.startTime.getTime() === selectedTimeSlot.start.getTime() &&
            b.status === 'waitlist'
          ).length + 1
        : null;

      await onSubmit({
        facilityId: selectedFacility.id,
        facilityName: selectedFacility.name,
        startTime: selectedTimeSlot.start,
        endTime: selectedTimeSlot.end,
        horseName: horseName.trim(),
        status: bookingType === 'waitlist' ? 'waitlist' : 'pending',
        waitlistPosition
      });
      
      onClose();
    } catch (error) {
      console.error('Error creating booking:', error);
      setError('Die Buchung konnte nicht erstellt werden. Bitte versuchen Sie es später erneut.');
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-gray-500 bg-opacity-75 z-50 overflow-y-auto">
      <div className="flex min-h-full items-center justify-center p-4">
        <div className="bg-white dark:bg-gray-800 rounded-lg w-full max-w-4xl shadow-xl">
          <div className="flex justify-between items-center p-4 border-b border-gray-200 dark:border-gray-700">
            <h3 className="text-lg font-medium text-gray-900 dark:text-white">Neue Buchung</h3>
            <button 
              onClick={onClose}
              className="text-gray-400 hover:text-gray-500 dark:hover:text-gray-300 transition-colors"
            >
              <X className="h-6 w-6" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-4 space-y-6">
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Anlage
                </label>
                <select
                  value={selectedFacility?.id || ''}
                  onChange={(e) => {
                    const facility = facilities.find(f => f.id === e.target.value);
                    setSelectedFacility(facility || null);
                    setSelectedTimeSlot(null);
                  }}
                  className="mt-1 block w-full rounded-md border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                  disabled={isFacilitiesLoading}
                  required
                >
                  <option value="">Anlage auswählen</option>
                  {facilities.map((facility) => (
                    <option key={facility.id} value={facility.id}>
                      {facility.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Pferd
                </label>
                <input
                  type="text"
                  value={horseName}
                  onChange={(e) => setHorseName(e.target.value)}
                  className="mt-1 block w-full rounded-md border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                  placeholder="Name des Pferdes"
                  required
                />
              </div>

              {selectedFacility && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                    Zeitslot auswählen
                  </label>
                  <div className="border border-gray-200 dark:border-gray-700 rounded-lg overflow-hidden">
                    <BookingCalendar
                      selectedDate={selectedDate}
                      onDateChange={setSelectedDate}
                      facility={selectedFacility}
                      existingBookings={existingBookings}
                      onTimeSlotSelect={setSelectedTimeSlot}
                      selectedTimeSlot={selectedTimeSlot}
                      view="day"
                    />
                  </div>
                </div>
              )}

              {error && (
                <div className="rounded-md bg-red-50 dark:bg-red-900/50 p-4">
                  <div className="flex">
                    <AlertCircle className="h-5 w-5 text-red-400 mr-2" />
                    <p className="text-sm text-red-700 dark:text-red-200">{error}</p>
                  </div>
                </div>
              )}

              {selectedTimeSlot && (
                <div className={`rounded-md p-4 ${
                  getBookingType() === 'waitlist'
                    ? 'bg-orange-50 dark:bg-orange-900/50'
                    : 'bg-blue-50 dark:bg-blue-900/50'
                }`}>
                  <p className={`text-sm font-medium ${
                    getBookingType() === 'waitlist'
                      ? 'text-orange-900 dark:text-orange-100'
                      : 'text-blue-900 dark:text-blue-100'
                  }`}>
                    {selectedTimeSlot.start.toLocaleDateString('de-DE', {
                      weekday: 'long',
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric'
                    })}
                  </p>
                  <div className={`flex items-center mt-1 text-sm ${
                    getBookingType() === 'waitlist'
                      ? 'text-orange-700 dark:text-orange-200'
                      : 'text-blue-700 dark:text-blue-200'
                  }`}>
                    <Clock className="h-4 w-4 mr-1" />
                    {selectedTimeSlot.start.toLocaleTimeString('de-DE', { 
                      hour: '2-digit',
                      minute: '2-digit'
                    })} Uhr
                  </div>
                  {getBookingType() === 'waitlist' && (
                    <p className="mt-2 text-sm text-orange-700 dark:text-orange-300">
                      Dieser Zeitslot ist bereits ausgebucht. Sie können sich auf die Warteliste 
                      setzen und werden benachrichtigt, falls ein Platz frei wird.
                    </p>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end space-x-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-md shadow-sm text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
                disabled={isLoading}
              >
                Abbrechen
              </button>
              <button
                type="submit"
                className={`px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white transition-colors ${
                  isLoading
                    ? 'bg-gray-400 dark:bg-gray-600 cursor-not-allowed'
                    : getBookingType() === 'waitlist'
                    ? 'bg-orange-600 hover:bg-orange-700 dark:bg-orange-500 dark:hover:bg-orange-600'
                    : 'bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600'
                }`}
                disabled={isLoading || !selectedTimeSlot || !horseName.trim()}
              >
                {isLoading ? (
                  <div className="flex items-center">
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                    Wird erstellt...
                  </div>
                ) : getBookingType() === 'waitlist' ? (
                  'Auf Warteliste setzen'
                ) : (
                  'Buchung erstellen'
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
