import { collection, deleteDoc, doc, getDoc, getDocs, query, updateDoc, where } from 'firebase/firestore';
import { db } from './firebase';
import { forgetBooking } from './recentBookings';
import { notifyWaitlist } from '../utils/waitlist';
import { loadRole, patchCachedRole } from '../hooks/useUserRole';

export interface OpenReminder {
  id: string;
  bookingId: string;
  facilityId: string;
  facilityName: string;
  horseName: string;
  start: Date;
  /** So viele andere Personen warten auf den Platz */
  waiting: number;
}

/** undefined: Nachfrage ist an, wurde dem Nutzer aber noch nicht erklärt. null: unbekannt (Lesefehler). */
export const loadReminderChoice = async (uid: string): Promise<boolean | undefined | null> => {
  const data = await loadRole(uid);
  return data ? data.bookingReminders : null;
};

export const saveReminderChoice = async (uid: string, enabled: boolean) => {
  await updateDoc(doc(db, 'users', uid), { bookingReminders: enabled });
  patchCachedRole(uid, { bookingReminders: enabled });
};

/** "Gelesen" bedeutet beantwortet: Danach fragt der Server nicht noch einmal. */
export const markAnswered = (reminderId: string) =>
  updateDoc(doc(db, 'notifications', reminderId), { readAt: new Date() });

const loadWaiting = async (facilityId: string, startTime: unknown) =>
  (await getDocs(query(
    collection(db, 'waitlist'), where('facilityId', '==', facilityId), where('startTime', '==', startTime)
  ))).docs.map((d) => d.data());

/** Lädt die Buchung zur Nachfrage. null, wenn sie vorbei, storniert oder nicht die eigene ist. */
export const loadReminder = async (uid: string, id: string, metadata: any): Promise<OpenReminder | null> => {
  const bookingId = metadata?.bookingId;
  if (typeof bookingId !== 'string' || !bookingId || bookingId.includes('/')) return null;
  const booking = (await getDoc(doc(db, 'bookings', bookingId))).data();
  if (!booking || booking.userId !== uid || booking.startTime.toMillis() <= Date.now()) return null;

  // Ohne Wartelisten-Angabe lässt sich die Frage trotzdem beantworten
  const waiting = await loadWaiting(booking.facilityId, booking.startTime).catch(() => []);
  return {
    id,
    bookingId,
    facilityId: booking.facilityId,
    facilityName: metadata.facilityName,
    horseName: metadata.horseName,
    start: booking.startTime.toDate(),
    waiting: new Set(waiting.map((w) => w.userId).filter((w) => w !== uid)).size
  };
};

/** Storniert die Buchung und informiert die Warteliste, falls wirklich ein Platz frei ist. */
export const releaseBooking = async (uid: string, reminder: OpenReminder): Promise<{ waitlistInformed: boolean }> => {
  await deleteDoc(doc(db, 'bookings', reminder.bookingId));
  forgetBooking(reminder.bookingId);

  // Ab hier ist storniert. Fehler beim Informieren dürfen nicht wie eine gescheiterte Stornierung wirken.
  try {
    const [, facilityDoc, remaining, waiting] = await Promise.all([
      markAnswered(reminder.id),
      getDoc(doc(db, 'facilities', reminder.facilityId)),
      getDocs(query(
        collection(db, 'bookings'), where('facilityId', '==', reminder.facilityId), where('startTime', '==', reminder.start)
      )),
      loadWaiting(reminder.facilityId, reminder.start)
    ]);
    const facility = facilityDoc.data() as any;
    if (!facility || remaining.size >= (facility.capacity || 1)) return { waitlistInformed: false };
    const entries = waiting.map((w) => ({ userId: w.userId, horseName: w.horseName, startTime: reminder.start }));
    return { waitlistInformed: (await notifyWaitlist(entries, facility, uid)) > 0 };
  } catch (error) {
    console.error('Warteliste nicht informiert:', error);
    return { waitlistInformed: false };
  }
};
