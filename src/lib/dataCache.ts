import { useEffect, useState } from 'react';
import { collection, doc, getDoc, onSnapshot, query } from 'firebase/firestore';
import { db } from './firebase';

// ---------------------------------------------------------------------------
// Zentraler Cache für horses (geteilter Listener) und users (einmal pro Dokument,
// mit Ablaufzeit, damit Namensänderungen trotzdem ankommen).
// Ziel: Firestore-Lesezugriffe reduzieren, Datenstruktur bleibt unverändert.
// ---------------------------------------------------------------------------

// ---- horses: ein geteilter Listener für die ganze App ----------------------
type HorseDoc = { id: string; [key: string]: any };

let horsesMap = new Map<string, HorseDoc>();
// Gleiche Liste, solange sich nichts ändert: Komponenten nutzen sie als Effekt-Abhängigkeit,
// eine neue Liste pro Rendern würde sie endlos neu zeichnen.
let horsesList: HorseDoc[] = [];
let horsesLoaded = false;
let horsesError: string | null = null;
let horsesUnsub: (() => void) | null = null;
let horsesSubscribers = 0;
const horsesListeners = new Set<() => void>();

const notifyHorses = () => horsesListeners.forEach((l) => l());

const startHorsesListener = () => {
  if (horsesUnsub) return;
  horsesUnsub = onSnapshot(
    query(collection(db, 'horses')),
    (snapshot) => {
      const next = new Map(horsesMap);
      snapshot.docChanges().forEach((change) => {
        if (change.type === 'removed') next.delete(change.doc.id);
        else next.set(change.doc.id, { id: change.doc.id, ...change.doc.data() });
      });
      horsesMap = next;
      horsesList = Array.from(next.values());
      horsesLoaded = true;
      horsesError = null;
      notifyHorses();
    },
    (err) => {
      console.error('Error loading horses:', err);
      horsesError = 'Fehler beim Laden der Pferde';
      horsesLoaded = true;
      notifyHorses();
    }
  );
};

const stopHorsesListener = () => {
  if (horsesUnsub) {
    horsesUnsub();
    horsesUnsub = null;
  }
  horsesMap = new Map();
  horsesList = [];
  horsesLoaded = false;
};

/** Gibt alle Pferde zurück (geteilter Listener, wird bei der letzten Abmeldung beendet). */
export const useHorsesStore = (enabled: boolean = true) => {
  const [, force] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const rerender = () => force((n) => n + 1);
    horsesListeners.add(rerender);
    horsesSubscribers += 1;
    startHorsesListener();
    rerender();
    return () => {
      horsesListeners.delete(rerender);
      horsesSubscribers -= 1;
      if (horsesSubscribers === 0) stopHorsesListener();
    };
  }, [enabled]);

  return {
    horses: horsesList,
    horsesById: horsesMap,
    loading: enabled && !horsesLoaded,
    error: horsesError,
  };
};

// ---- users: einmal pro Dokument, mit TTL ----------------------------------
const USER_TTL_MS = 10 * 60 * 1000;

type UserEntry = { data: any | null; fetchedAt: number };
const usersCache = new Map<string, UserEntry>();
const usersInFlight = new Map<string, Promise<any | null>>();
const usersListeners = new Set<() => void>();

const notifyUsers = () => usersListeners.forEach((l) => l());

/** Lädt einen Nutzer, jedes Dokument höchstens einmal pro TTL. */
export const getCachedUser = async (userId: string): Promise<any | null> => {
  if (!userId) return null;
  const cached = usersCache.get(userId);
  if (cached && Date.now() - cached.fetchedAt < USER_TTL_MS) return cached.data;

  const running = usersInFlight.get(userId);
  if (running) return running;

  const promise = (async () => {
    try {
      const snap = await getDoc(doc(db, 'users', userId));
      const data = snap.exists() ? { id: snap.id, ...snap.data() } : null;
      usersCache.set(userId, { data, fetchedAt: Date.now() });
      notifyUsers();
      return data;
    } catch (err) {
      console.error('Error loading user', userId, err);
      return cached?.data ?? null;
    } finally {
      usersInFlight.delete(userId);
    }
  })();
  usersInFlight.set(userId, promise);
  return promise;
};

/** Synchroner Zugriff auf bereits geladene Nutzer (für das Rendern). */
export const peekUser = (userId: string): any | null | undefined => {
  const entry = usersCache.get(userId);
  return entry ? entry.data : undefined;
};

/** Lädt mehrere Nutzer parallel, Duplikate werden nur einmal gelesen. */
export const prefetchUsers = async (userIds: string[]) => {
  const unique = Array.from(new Set(userIds.filter(Boolean)));
  await Promise.all(unique.map((id) => getCachedUser(id)));
};

/** Eigenen Nutzer nach einer Änderung sofort aus dem Cache nehmen. */
export const invalidateUser = (userId: string) => {
  usersCache.delete(userId);
};

export const userDisplayName = (userData: any | null | undefined, fallback = 'Unbekannter Benutzer') =>
  userData?.name || userData?.displayName || userData?.email || fallback;
