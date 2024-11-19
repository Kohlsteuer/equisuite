import { collection, query, where, getDocs, Timestamp, doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { startOfDay, endOfDay, differenceInMinutes, isSameDay } from 'date-fns';

interface BookingSettings {
  maxBookingsPerDay: number;
  maxBookingDuration: number;
  minBookingNotice: number;
  maxAdvanceBooking: number;
  autoConfirm: boolean;
}

export async function validateBooking(
  facilityId: string,
  horseId: string,
  startTime: Date,
  endTime: Date,
  settings: BookingSettings,
  isManager: boolean
) {
  try {
    // Managers can bypass restrictions
    if (isManager) return true;

    const now = new Date();
    
    // Check minimum notice period
    const noticeMinutes = differenceInMinutes(startTime, now);
    if (noticeMinutes < settings.minBookingNotice) {
      throw new Error(
        `Buchungen müssen mindestens ${settings.minBookingNotice} Minuten im Voraus erfolgen`
      );
    }

    // Check maximum advance booking period
    const advanceDays = Math.floor(noticeMinutes / (24 * 60));
    if (advanceDays > settings.maxAdvanceBooking) {
      throw new Error(
        `Buchungen können maximal ${settings.maxAdvanceBooking} Tage im Voraus getätigt werden`
      );
    }

    // Check booking duration
    const durationMinutes = differenceInMinutes(endTime, startTime);
    if (durationMinutes > settings.maxBookingDuration) {
      throw new Error(
        `Die maximale Buchungsdauer beträgt ${settings.maxBookingDuration} Minuten`
      );
    }

    // Check for overlapping bookings
    const bookingsRef = collection(db, 'bookings');
    const q = query(
      bookingsRef,
      where('facilityId', '==', facilityId),
      where('horseId', '==', horseId),
      where('startTime', '>=', Timestamp.fromDate(startOfDay(startTime))),
      where('startTime', '<=', Timestamp.fromDate(endOfDay(startTime)))
    );

    const querySnapshot = await getDocs(q);
    
    // Check for overlapping bookings
    const overlappingBooking = querySnapshot.docs.find(doc => {
      const bookingData = doc.data();
      const bookingStart = bookingData.startTime.toDate();
      return isSameDay(bookingStart, startTime) && 
             bookingStart.getHours() === startTime.getHours() && 
             bookingStart.getMinutes() === startTime.getMinutes();
    });

    if (overlappingBooking) {
      throw new Error('Für diesen Zeitslot existiert bereits eine Buchung');
    }

    // Check maximum bookings per day
    if (querySnapshot.size >= settings.maxBookingsPerDay) {
      throw new Error(
        `Maximale Anzahl von ${settings.maxBookingsPerDay} Buchungen pro Tag für dieses Pferd erreicht`
      );
    }

    return true;
  } catch (error: any) {
    throw new Error(error.message);
  }
}