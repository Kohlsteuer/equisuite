import { useState, useEffect } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../contexts/AuthContext';

interface UserData {
  role: 'rider' | 'co-rider' | 'manager';
  approved: boolean;
  unlimitedAdvanceBooking?: boolean;
  /** Nachfrage zu Buchungen. Fehlt das Feld, ist sie an, aber noch nicht erklärt worden. */
  bookingReminders?: boolean;
}

// Das Nutzerdokument wird pro Sitzung nur einmal gelesen (statt einmal pro Komponente).
// Die Ablaufzeit sorgt dafür, dass Änderungen (z. B. Freigabe) trotzdem ankommen.
const ROLE_TTL_MS = 2 * 60 * 1000;
const roleCache = new Map<string, { data: UserData | null; at: number }>();
const roleInFlight = new Map<string, Promise<UserData | null>>();

export const loadRole = (uid: string): Promise<UserData | null> => {
  const cached = roleCache.get(uid);
  if (cached && Date.now() - cached.at < ROLE_TTL_MS) return Promise.resolve(cached.data);

  const running = roleInFlight.get(uid);
  if (running) return running;

  const promise = (async () => {
    try {
      const userDoc = await getDoc(doc(db, 'users', uid));
      const data = userDoc.exists() ? (userDoc.data() as UserData) : null;
      roleCache.set(uid, { data, at: Date.now() });
      return data;
    } catch (error) {
      console.error('Error fetching user role:', error);
      return cached?.data ?? null;
    } finally {
      roleInFlight.delete(uid);
    }
  })();
  roleInFlight.set(uid, promise);
  return promise;
};

/** Eigene Änderung am Nutzerdokument in den Zwischenspeicher übernehmen */
export const patchCachedRole = (uid: string, changes: Partial<UserData>) => {
  const cached = roleCache.get(uid);
  if (cached?.data) roleCache.set(uid, { ...cached, data: { ...cached.data, ...changes } });
};

export const useUserRole = () => {
  const { user } = useAuth();
  const cachedNow = user ? roleCache.get(user.uid) : undefined;
  const [userData, setUserData] = useState<UserData | null>(cachedNow?.data ?? null);
  const [loading, setLoading] = useState(!cachedNow);

  useEffect(() => {
    let active = true;
    if (!user) {
      setUserData(null);
      setLoading(false);
      return;
    }

    loadRole(user.uid).then((data) => {
      if (!active) return;
      setUserData(data);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [user]);

  return {
    isManager: userData?.role === 'manager',
    isRider: userData?.role === 'rider',
    isCoRider: userData?.role === 'co-rider',
    isApproved: userData?.approved === true,
    hasUnlimitedAdvanceBooking: userData?.unlimitedAdvanceBooking === true,
    loading
  };
};
