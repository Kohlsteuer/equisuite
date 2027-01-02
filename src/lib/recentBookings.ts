import { useEffect, useState } from 'react';
import { Timestamp, collection, getDocs, query, where } from 'firebase/firestore';
import { db } from './firebase';

// Eigene Buchungen für die Sortierung der Pferdeauswahl (nur Verwalter).
// Gelesen wird höchstens einmal pro App-Start und Nutzer, danach pflegt die App die Liste selbst.
const DAYS_BACK = 30;

type OwnBooking = { horseId: string; bookedAt: number };

const emptyState = (uid: string | null) => ({
  uid,
  bookings: new Map<string, OwnBooking>(),
  cancelled: new Set<string>(),
  justBooked: null as string | null, // ID der Buchung
  loading: null as Promise<void> | null
});
let state = emptyState(null);
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

const stateFor = (uid: string) => {
  if (state.uid !== uid) state = emptyState(uid);
  return state;
};

const load = (uid: string) => {
  const current = stateFor(uid);
  current.loading ??= getDocs(query(
    collection(db, 'bookings'),
    where('userId', '==', uid),
    where('startTime', '>=', Timestamp.fromMillis(Date.now() - DAYS_BACK * 24 * 60 * 60 * 1000))
  )).then((snapshot) => {
    snapshot.forEach((d) => {
      if (current.cancelled.has(d.id) || current.bookings.has(d.id)) return;
      const { horseId, createdAt, startTime } = d.data();
      current.bookings.set(d.id, { horseId, bookedAt: (createdAt ?? startTime).toMillis() });
    });
    notify();
  }).catch((error) => {
    // Nur die Sortierung ist betroffen, Buchen geht weiter. Häufigster Grund: Der Index fehlt noch.
    console.warn('Zuletzt gebuchte Pferde nicht geladen:', error?.message);
    current.loading = null;
  });
};

/** Nach einer erfolgreichen Buchung aufrufen. */
export const rememberBooking = (uid: string, bookingId: string, horseId: string) => {
  const current = stateFor(uid);
  current.bookings.set(bookingId, { horseId, bookedAt: Date.now() });
  current.justBooked = bookingId;
  notify();
};

/** Nach einer Stornierung aufrufen. */
export const forgetBooking = (bookingId: string) => {
  state.cancelled.add(bookingId);
  state.bookings.delete(bookingId);
  if (state.justBooked === bookingId) state.justBooked = null;
  notify();
};

/** Gerade gebuchtes Pferd und alle selbst gebuchten Pferde, neueste Buchung zuerst. */
export const useRecentBookings = (uid: string | undefined, enabled: boolean) => {
  const [, force] = useState(0);

  useEffect(() => {
    if (!uid || !enabled) return;
    const rerender = () => force((n) => n + 1);
    listeners.add(rerender);
    load(uid);
    rerender();
    return () => { listeners.delete(rerender); };
  }, [uid, enabled]);

  if (!uid || !enabled || state.uid !== uid) return { justBookedHorseId: null, recentHorseIds: [] };
  const newestFirst = [...state.bookings.values()].sort((a, b) => b.bookedAt - a.bookedAt);
  return {
    justBookedHorseId: state.justBooked ? state.bookings.get(state.justBooked)?.horseId ?? null : null,
    recentHorseIds: [...new Set(newestFirst.map((b) => b.horseId))]
  };
};
