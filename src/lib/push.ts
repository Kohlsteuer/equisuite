import { deleteToken, getMessaging, getToken, isSupported } from 'firebase/messaging';
import { arrayRemove, arrayUnion, doc, updateDoc } from 'firebase/firestore';
import { app, auth, db } from './firebase';

const VAPID_KEY = 'BAdjapIYdcIaRRMxzyCmBTMNT3wZaccKLYjjJ6d54QsjnsQmDjkwyuxC4LUBgwVH7j2c2lJRflbrrJeJvS3__7k';
const OPT_OUT_KEY = 'pushDisabled';
const ENDPOINT = '/.netlify/functions/send-push';

const TOKEN_KEY = 'pushToken';

// Angemeldetes Gerät merken, damit Abmelden auch nach einem Neustart der App geht
const loadDevice = (): { uid: string; token: string } | null => {
  try {
    return JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null');
  } catch {
    return null;
  }
};

export const isIosBrowser = () =>
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) &&
  !window.matchMedia('(display-mode: standalone)').matches;

export const isPushOptedOut = () => localStorage.getItem(OPT_OUT_KEY) === '1';

/** Meldet dieses Gerät für Push an. Wirft eine verständliche Meldung, wenn es nicht geht. */
export async function registerPush(userId: string): Promise<void> {
  // Erlaubnis zuerst anfragen: iOS akzeptiert das nur direkt nach einem Tipp
  if (!('Notification' in window)) {
    throw new Error(isIosBrowser()
      ? 'Auf dem iPhone geht Push nur in der installierten App: In Safari auf „Teilen“, dann „Zum Home-Bildschirm“.'
      : 'Dieser Browser unterstützt keine Push-Benachrichtigungen.');
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Benachrichtigungen sind nicht erlaubt. Bitte in den Einstellungen des Geräts oder Browsers freigeben.');
  }
  await registerDevice(userId);
}

async function registerDevice(userId: string): Promise<void> {
  if (!(await isSupported())) throw new Error('Dieser Browser unterstützt keine Push-Benachrichtigungen.');

  const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
  await navigator.serviceWorker.ready;

  // Frühere zweite Anmeldung entfernen, sonst käme jede Nachricht doppelt
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(registrations
    .filter(r => r.scope.endsWith('/firebase-cloud-messaging-push-scope'))
    .map(r => r.unregister()));

  const token = await getToken(getMessaging(app), { vapidKey: VAPID_KEY, serviceWorkerRegistration: registration });
  if (!token) throw new Error('Das Gerät konnte nicht angemeldet werden.');

  await updateDoc(doc(db, 'users', userId), { fcmTokens: arrayUnion(token) });
  localStorage.setItem(TOKEN_KEY, JSON.stringify({ uid: userId, token }));
  localStorage.removeItem(OPT_OUT_KEY);
}

/**
 * Stellt Push nach einem Neustart wieder her, ohne um Erlaubnis zu fragen: iOS lehnt eine Abfrage
 * ohne Tipp ab. Eine bestehende Push-Anmeldung des Geräts gilt auch dann, wenn das Auffrischen
 * scheitert (z. B. offline) oder der Browser die Erlaubnis nach dem Start noch nicht meldet.
 */
export async function restorePush(userId: string): Promise<boolean> {
  if (isPushOptedOut() || !('Notification' in window) || Notification.permission === 'denied') return false;

  if (Notification.permission === 'granted') {
    try {
      await registerDevice(userId);
      return true;
    } catch (error) {
      console.warn('Push-Anmeldung nicht aufgefrischt:', error);
    }
  }

  const device = loadDevice();
  if (device && device.uid !== userId) return false;
  const registration = await navigator.serviceWorker?.getRegistration('/');
  return !!(await registration?.pushManager?.getSubscription());
}

/** Meldet dieses Gerät ab, z. B. beim Logout oder über den Schalter in den Einstellungen. */
export async function unregisterPush(userId: string, optOut = false): Promise<void> {
  if (optOut) localStorage.setItem(OPT_OUT_KEY, '1');
  const device = loadDevice();
  if (!device) return;
  localStorage.removeItem(TOKEN_KEY);
  await updateDoc(doc(db, 'users', userId), { fcmTokens: arrayRemove(device.token) });
  await deleteToken(getMessaging(app)).catch(() => undefined);
}

async function callPush(payload: object) {
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) throw new Error('Nicht angemeldet');
  return fetch(ENDPOINT, {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
    body: JSON.stringify(payload)
  });
}

/** Stößt den Push für eine gespeicherte Benachrichtigung an. Fehler stören den Ablauf in der App nicht. */
export function requestPush(notificationId: string): void {
  callPush({ notificationId })
    .then(res => { if (!res.ok) console.warn('Push nicht gesendet, Status', res.status); })
    .catch(() => console.warn('Push nicht gesendet'));
}

export async function sendTestPush(): Promise<number> {
  const res = await callPush({ test: true });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || `Der Push-Dienst antwortet nicht richtig (Status ${res.status}).`);
  if (data.sent === 0 && data.errors?.length) throw new Error(`Der Push wurde nicht zugestellt (${data.errors.join(', ')}).`);
  return data.sent;
}
