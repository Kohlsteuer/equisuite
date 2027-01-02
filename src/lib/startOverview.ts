import { Timestamp, collection, doc, getCountFromServer, getDoc, getDocs, limit, orderBy, query, where } from 'firebase/firestore';
import { addMinutes, differenceInMinutes, endOfDay, startOfDay } from 'date-fns';
import { db } from './firebase';

// Daten der Startseite, bewusst sparsam: eine eigene Buchung und je Anlage eine Zählung
// (zählt als ein Lesezugriff) statt aller Buchungen des Tages.

export interface NextBooking {
  start: Date;
  facilityId: string;
  facilityName: string;
  horseName: string;
  horseColor?: string;
}

export interface FacilityToday {
  id: string;
  name: string;
  /** Plätze, die heute noch buchbar wären, und wie viele davon frei sind */
  total: number;
  free: number;
  closed: boolean;
}

const toMinutes = (time: string) => {
  const [hour, minute = 0] = time.split(':').map(Number);
  return hour * 60 + minute;
};
const toDate = (value: any): Date => value?.toDate?.() ?? new Date(value);

/** Beginn aller heute noch buchbaren Plätze, nach denselben Regeln wie der Kalender */
const openSlots = (facility: any, now: Date): Date[] => {
  const hours = facility.openingHours?.[(now.getDay() + 6) % 7];
  const duration = facility.bookingSettings?.defaultDuration;
  if (!hours || hours.closed || !(duration > 0)) return [];

  const slots: Date[] = [];
  for (let m = toMinutes(hours.start); m < toMinutes(hours.end); m += duration) {
    const start = startOfDay(now);
    start.setHours(0, m);
    const end = addMinutes(start, duration);
    const blocked = facility.blockedTimes?.some((b: any) => toDate(b.start) <= end && toDate(b.end) >= start);
    if (!blocked && differenceInMinutes(start, now) >= (facility.bookingSettings.minBookingNotice ?? 0) && start >= now) slots.push(start);
  }
  return slots;
};

const loadToday = async (id: string, facility: any, now: Date): Promise<FacilityToday> => {
  const slots = openSlots(facility, now);
  const total = slots.length * (facility.capacity || 1);
  const closed = facility.openingHours?.[(now.getDay() + 6) % 7]?.closed === true;
  if (total === 0) return { id, name: facility.name, total, free: 0, closed };

  const booked = (await getCountFromServer(query(
    collection(db, 'bookings'),
    where('facilityId', '==', id),
    where('startTime', '>=', Timestamp.fromDate(slots[0])),
    where('startTime', '<=', Timestamp.fromDate(endOfDay(now)))
  ))).data().count;
  return { id, name: facility.name, total, free: Math.max(0, total - booked), closed };
};

const loadNext = async (uid: string, now: Date, facilities: Map<string, any>): Promise<NextBooking | null> => {
  const booking = (await getDocs(query(
    collection(db, 'bookings'),
    where('userId', '==', uid),
    where('startTime', '>=', Timestamp.fromDate(now)),
    orderBy('startTime'),
    limit(1)
  ))).docs[0]?.data();
  if (!booking) return null;
  const horse = (await getDoc(doc(db, 'horses', booking.horseId))).data();
  return {
    start: booking.startTime.toDate(),
    facilityId: booking.facilityId,
    facilityName: facilities.get(booking.facilityId)?.name ?? 'Anlage',
    horseName: horse?.name ?? 'Unbekanntes Pferd',
    horseColor: horse?.color
  };
};

/** Was nicht geladen werden kann, fehlt im Ergebnis. Die Startseite bleibt benutzbar. */
export const loadStartOverview = async (uid: string) => {
  const now = new Date();
  const warn = (what: string) => (error: any) => {
    console.warn(`${what} nicht geladen:`, error?.message);
    return undefined;
  };
  const snapshot = await getDocs(collection(db, 'facilities')).catch(warn('Anlagen'));
  const facilities = new Map<string, any>((snapshot?.docs ?? []).map((d) => [d.id, d.data()]));
  const [next, today] = await Promise.all([
    loadNext(uid, now, facilities).catch(warn('Nächste Buchung')),
    Promise.all([...facilities].filter(([, f]) => f.status !== 'maintenance').map(([id, f]) => loadToday(id, f, now))).catch(warn('Freie Plätze'))
  ]);
  return { next, today: today ?? [] };
};
