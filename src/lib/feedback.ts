import { useSyncExternalStore } from 'react';
import { auth } from './firebase';

export type FeedbackKind = 'idea' | 'bug' | 'other';
export type FeedbackStatus = 'new' | 'in_progress' | 'done' | 'declined';

export interface FeedbackItem {
  id: string;
  userName: string;
  kind: FeedbackKind;
  text: string;
  status: FeedbackStatus;
  reply: string;
  page: string;
  device: string;
  version: string;
  error: string;
  createdAt: number;
}

// Fenster, das sich von überall in der App öffnen lässt. error: Fehlermeldung, aus der heraus gemeldet wird.
let sheet = { isOpen: false, error: '' };
const listeners = new Set<() => void>();
const setSheet = (next: typeof sheet) => { sheet = next; listeners.forEach((listener) => listener()); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

export const openFeedback = (error = '') => setSheet({ isOpen: true, error });
export const closeFeedback = () => setSheet({ isOpen: false, error: '' });
export const useFeedbackSheet = () => useSyncExternalStore(subscribe, () => sheet);

const call = async <T,>(payload: object): Promise<T> => {
  const idToken = await auth.currentUser?.getIdToken().catch(() => null);
  let res: Response;
  try {
    if (!idToken) throw new Error();
    res = await fetch('/.netlify/functions/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify(payload)
    });
  } catch {
    throw new Error('Keine Verbindung zum Server. Bitte versuche es gleich noch einmal.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || 'Der Server ist gerade nicht erreichbar. Bitte versuche es später noch einmal.');
  return data;
};

/** Zum Beispiel "iPhone, Safari 18, installierte App, 390×844" */
const describeDevice = () => {
  const ua = navigator.userAgent;
  const system = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : 'Anderes Gerät';
  const [, browser, version] = ua.match(/(Edg|Firefox|SamsungBrowser|CriOS|Chrome)\/(\d+)/) ?? ua.match(/(Version)\/(\d+)/) ?? [];
  const name = ({ Edg: 'Edge', SamsungBrowser: 'Samsung Internet', CriOS: 'Chrome', Version: 'Safari' } as Record<string, string>)[browser] ?? browser;
  const installed = window.matchMedia('(display-mode: standalone)').matches;
  return [system, name && `${name} ${version}`, installed && 'installierte App', `${window.innerWidth}×${window.innerHeight}`].filter(Boolean).join(', ');
};

export const sendFeedback = (entry: { id: string; kind: FeedbackKind; text: string; error: string }) =>
  call<{ ok: true }>({ action: 'send', ...entry, page: window.location.pathname, device: describeDevice(), version: __APP_VERSION__ });

/** Nur die in Netlify hinterlegte Person darf das Feedback lesen. Der Server prüft das bei jedem Aufruf. */
export const hasFeedbackAccess = () => call<{ owner: boolean }>({ action: 'access' }).then((data) => data.owner).catch(() => false);

export const loadFeedback = (before?: number) => call<{ items: FeedbackItem[]; more: boolean }>({ action: 'list', before });

export const updateFeedback = (id: string, status: FeedbackStatus, reply = '') => call<{ ok: true }>({ action: 'update', id, status, reply });
