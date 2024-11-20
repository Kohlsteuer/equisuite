import React, { useState, useEffect } from 'react';
import { collection, query, getDocs } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { X } from 'lucide-react';
import { BookingCalendar } from './BookingCalendar';

interface Facility {
  id: string;
  name: string;
  type: string;
  openingHours: any[];
  blockedTimes: any[];
}

interface NewBookingProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: any) => void;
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
  const [existingBookings, setExistingBookings] = useState([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchFacilities = async () => {
      try {
        const facilitiesRef = collection(db, 'facilities');
        const facilitiesSnap = await getDocs(query(facilitiesRef));
        const facilitiesData = facilitiesSnap.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as Facility[];
        setFacilities(facilitiesData);
      } catch (error) {
        console.error('Error fetching facilities:', error);
        setError('Anlagen konnten nicht geladen werden');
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
          .map(doc => doc.data())
          .filter(booking => booking.facilityId === selectedFacility.id);
        setExistingBookings(bookingsData);
      } catch (error) {
        console.error('Error fetching bookings:', error);
        setError('Buchungen konnten nicht geladen werden');
      }
    };

    fetchBookings();
  }, [selectedFacility]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFacility || !selectedTimeSlot || !horseName) {
      setError('Bitte füllen Sie alle Felder aus');
      return;
    }

    onSubmit({
      facilityId: selectedFacility.id,
      facilityName: selectedFacility.name,
      startTime: selectedTimeSlot.start,
      endTime: selectedTimeSlot.end,
      horseName
    });
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-gray-500 bg-opacity-75 overflow-y-auto">
      <div className="flex min-h-full items-center justify-center p-4">
        <div className="bg-white rounded-lg w-full max-w-4xl">
          <div className="flex justify-between items-center p-4 border-b">
            <h3 className="text-lg font-medium">Neue Buchung</h3>
            <button onClick={onClose} className="text-gray-400 hover:text-gray-500">
              <X className="h-6 w-6" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-4">
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700">Anlage</label>
                <select
                  value={selectedFacility?.id || ''}
                  onChange={(e) => {
                    const facility = facilities.find(f => f.id === e.target.value);
                    setSelectedFacility(facility || null);
                  }}
                  className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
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
                <label className="block text-sm font-medium text-gray-700">Pferd</label>
                <input
                  type="text"
                  value={horseName}
                  onChange={(e) => setHorseName(e.target.value)}
                  className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-indigo-500 focus:ring-indigo-500"
                  placeholder="Name des Pferdes"
                  required
                />
              </div>

              {selectedFacility && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Zeitslot auswählen
                  </label>
                  <BookingCalendar
                    selectedDate={selectedDate}
                    onDateChange={setSelectedDate}
                    facility={selectedFacility}
                    existingBookings={existingBookings}
                    onTimeSlotSelect={setSelectedTimeSlot}
                  />
                </div>
              )}

              {error && (
                <div className="rounded-md bg-red-50 p-4">
                  <p className="text-sm text-red-700">{error}</p>
                </div>
              )}

              {selectedTimeSlot && (
                <div className="bg-blue-50 p-4 rounded-md">
                  <p className="text-sm text-blue-700">
                    Ausgewählter Zeitslot: {selectedTimeSlot.start.toLocaleTimeString()} - {selectedTimeSlot.end.toLocaleTimeString()}
                  </p>
                </div>
              )}
            </div>

            <div className="mt-6 flex justify-end space-x-3">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-gray-300 rounded-md shadow-sm text-sm font-medium text-gray-700 bg-white hover:bg-gray-50"
              >
                Abbrechen
              </button>
              <button
                type="submit"
                className="px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700"
              >
                Buchung erstellen
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};
