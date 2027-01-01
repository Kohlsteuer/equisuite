import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { handlePush } from '../lib/push-core.mjs';

const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json' }
});

export default async (req) => {
  if (req.method !== 'POST') return json(405, { error: 'Nur POST' });

  // Dienstkonto-Schlüssel (JSON) liegt nur in den Netlify-Umgebungsvariablen
  const serviceAccount = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!serviceAccount) return json(503, { error: 'Push ist auf dem Server noch nicht eingerichtet' });

  const idToken = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!idToken) return json(401, { error: 'Nicht angemeldet' });

  try {
    if (getApps().length === 0) initializeApp({ credential: cert(JSON.parse(serviceAccount)) });
    const payload = await req.json().catch(() => null);
    const { status, body } = await handlePush(
      { db: getFirestore(), auth: getAuth(), messaging: getMessaging(), FieldValue }, idToken, payload
    );
    return json(status, body);
  } catch (error) {
    // Keine Details nach außen, die Meldung könnte Teile der Konfiguration enthalten
    console.error('Push-Versand fehlgeschlagen:', error?.code || error?.name);
    return json(500, { error: 'Push-Versand fehlgeschlagen' });
  }
};
