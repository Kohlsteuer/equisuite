import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { initAdmin } from '../lib/admin-handler.mjs';
import { runReminders } from '../lib/reminder-core.mjs';

// Netlify ruft die Function nach diesem Plan auf, von außen ist sie nicht erreichbar.
// Die Uhrzeiten in Deutschland prüft runReminders, deshalb stimmt es auch bei der Zeitumstellung.
export const config = { schedule: '*/15 * * * *' };

export default async () => {
  // Nur das Projekt mit Schlüssel verschickt Nachrichten
  if (!process.env.FIREBASE_SERVICE_ACCOUNT) return;
  try {
    initAdmin();
    const { asked, askedAgain } = await runReminders({ db: getFirestore(), messaging: getMessaging(), FieldValue, Timestamp });
    if (asked || askedAgain) console.log(`Nachfragen: ${asked} am Vorabend, ${askedAgain} vor der Buchung`);
  } catch (error) {
    console.error('Nachfrage zu Buchungen fehlgeschlagen:', error?.code || error?.name);
  }
};
