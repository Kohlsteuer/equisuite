import { cert, getApps, initializeApp } from 'firebase-admin/app';

const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json' }
});

/** Dienstkonto-Schlüssel (JSON) liegt nur in den Netlify-Umgebungsvariablen */
export const initAdmin = () => {
  if (getApps().length === 0) initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
};

/**
 * Gemeinsamer Rahmen der Functions: Schlüssel laden, Anmeldung und Anfrage auslesen, Fehler abfangen.
 * @param run (idToken, payload) => Promise<{ status, body }>
 */
export const adminHandler = ({ notConfigured, failed }, run) => async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Nur POST' });

  if (!process.env.FIREBASE_SERVICE_ACCOUNT) return json(503, { error: notConfigured });

  const idToken = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!idToken) return json(401, { error: 'Nicht angemeldet' });

  try {
    initAdmin();
    const payload = await req.json().catch(() => null);
    const { status, body } = await run(idToken, payload);
    return json(status, body);
  } catch (error) {
    // Keine Details nach außen, die Meldung könnte Teile der Konfiguration enthalten
    console.error(`${failed}:`, error?.code || error?.name);
    return json(500, { error: failed });
  }
};
