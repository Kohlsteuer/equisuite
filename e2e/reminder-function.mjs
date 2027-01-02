// Prüft die geplante Netlify Function "Brauchst du den Platz noch?" gegen den Emulator. Google (FCM) ist eine Attrappe.
import { createRequire } from 'node:module';
process.env.TZ = 'UTC'; // wie auf Netlify
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
delete process.env.FIREBASE_SERVICE_ACCOUNT;

const require = createRequire(new URL('../package.json', import.meta.url));
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore');
const { runReminders } = await import('../netlify/lib/reminder-core.mjs');
const { default: handler, config } = await import('../netlify/functions/booking-reminders.mjs');

let bad = 0;
const ok = (name, pass, info = '') => { if (!pass) bad++; console.log(`${pass ? 'OK    ' : 'FEHLER'} ${name}${pass ? '' : ` ${JSON.stringify(info)}`}`); };

ok('Zeitplan: alle 15 Minuten', config.schedule === '*/15 * * * *');
ok('Ohne Schlüssel passiert nichts', (await handler()) === undefined);

const db = getFirestore(initializeApp({ projectId: 'demo-reminder' }, 'test'));
let sent = [];
const messaging = {
  sendEachForMulticast: async (m) => {
    if (m.tokens.includes('kaputt')) throw new Error('FCM');
    sent.push(m);
    return { responses: m.tokens.map(() => ({ success: true })), successCount: m.tokens.length, failureCount: 0 };
  }
};
const deps = { db, messaging, FieldValue, Timestamp };

// Ortszeit in Deutschland, Juni = UTC+2
const t = (day, hour, minute = 0) => Date.parse(`2026-06-${String(day).padStart(2, '0')}T00:00:00Z`) + (hour - 2) * 36e5 + minute * 6e4;
const booking = (userId, horseId, start, created = t(1, 9)) => ({
  userId, horseId, facilityId: 'halle', status: 'confirmed',
  startTime: Timestamp.fromMillis(start), endTime: Timestamp.fromMillis(start + 36e5), createdAt: Timestamp.fromMillis(created)
});
const check = async (name, bookings, run, extra = {}) => {
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-reminder/databases/(default)/documents', { method: 'DELETE' });
  sent = [];
  const user = { approved: true, termsAccepted: true, role: 'rider' };
  const docs = {
    'users/anna': { ...user, fcmTokens: ['anna1', 'anna2'] }, 'users/ben': { ...user, fcmTokens: ['ben'] },
    'users/aus': { ...user, fcmTokens: ['aus'], bookingReminders: false }, 'users/ohne': user,
    'users/defekt': { ...user, fcmTokens: ['kaputt'] },
    'horses/blitz': { name: 'Blitz', owner: { id: 'anna' } }, 'horses/donner': { name: 'Donner' },
    'facilities/halle': { name: 'Reithalle' },
    ...Object.fromEntries(Object.entries(bookings).map(([id, b]) => [`bookings/${id}`, b])), ...extra
  };
  const batch = db.batch();
  for (const [path, data] of Object.entries(docs)) batch.set(db.doc(path), data);
  await batch.commit();
  const [pass, info] = await run();
  ok(name, pass, info);
};
const run = (now) => runReminders(deps, now);
const to = () => sent.map((m) => m.tokens[0]).sort().join();
const note = async (id) => (await db.doc(`notifications/reminder_${id}`).get()).data();
const morgen = { b1: booking('anna', 'blitz', t(2, 10)) };

await check('18 Uhr: Nachricht mit Zeit, Pferd und Anlage, an alle Geräte', morgen, async () => {
  await run(t(1, 18));
  const [m] = sent; const n = await note('b1');
  return [sent.length === 1 && m.tokens.length === 2 && m.data.title === 'Morgen 10:00 Uhr Blitz, Reithalle' && /Brauchst du den Platz noch/.test(m.data.body) &&
    m.data.url === '/dashboard' && n.recipientId === 'anna' && n.metadata.type === 'BOOKING_REMINDER' && n.metadata.day === '2026-06-02' && n.readAt === null, [sent, n]];
});
const wait = (userId, start, facilityId = 'halle') => ({ userId, facilityId, startTime: Timestamp.fromMillis(start) });
await check('Wartende stehen in beiden Nachrichten, nur für genau diesen Platz und ohne sich selbst', morgen, async () => {
  await run(t(1, 18)); await run(t(2, 8));
  return [sent.length === 2 && sent.every((m) => /2 Personen warten/.test(m.data.body)), sent];
}, { 'waitlist/1': wait('ben', t(2, 10)), 'waitlist/2': wait('ohne', t(2, 10)), 'waitlist/3': wait('anna', t(2, 10)), 'waitlist/4': wait('aus', t(2, 11)), 'waitlist/5': wait('aus', t(2, 10), 'platz') });
await check('Ohne Wartende kein Hinweis darauf', morgen, async () => { await run(t(1, 18)); await run(t(2, 8)); return [sent.length === 2 && sent.every((m) => !/wart/.test(m.data.body)), sent]; });
await check('Mehrere Buchungen mit Wartenden', { ...morgen, b2: booking('anna', 'donner', t(2, 15)) }, async () => { await run(t(1, 18)); return [/Andere warten/.test(sent[0].data.body), sent]; }, { 'waitlist/1': wait('ben', t(2, 15)) });
await check('Vor 18 Uhr und nach 18:30 Uhr keine Frage', morgen, async () => { await run(t(1, 17, 45)); await run(t(1, 18, 30)); return [sent.length === 0, sent]; });
await check('Weitere Läufe fragen nicht doppelt', morgen, async () => { await run(t(1, 18)); await run(t(1, 18, 15)); return [sent.length === 1, sent]; });
await check('Zwei Läufe gleichzeitig: nur eine Nachricht', morgen, async () => { await Promise.all([run(t(1, 18)), run(t(1, 18)), run(t(1, 18))]); return [sent.length === 1, sent]; });
await check('Mehrere Buchungen: eine Nachricht, eine Antwort je Buchung', { ...morgen, b2: booking('anna', 'donner', t(2, 15)) }, async () => {
  await run(t(1, 18));
  return [sent.length === 1 && sent[0].data.title === 'Du hast morgen 2 Buchungen' && /10:00 Uhr Blitz.*15:00 Uhr Donner/.test(sent[0].data.body) && !!(await note('b1')) && !!(await note('b2')), sent];
});
await check('Nur morgen: erster und letzter Platz ja, heute und übermorgen nein', {
  frueh: booking('anna', 'blitz', t(2, 0, 30)), spaet: booking('anna', 'blitz', t(2, 23, 30)), heute: booking('ben', 'donner', t(1, 21)), danach: booking('ben', 'donner', t(3, 0))
}, async () => {
  await run(t(1, 18));
  return [to() === 'anna1' && !!(await note('frueh')) && !!(await note('spaet')) && !(await note('heute')) && !(await note('danach')), sent];
});
await check('Auch wer erst heute gebucht hat, wird gefragt', { b1: booking('anna', 'blitz', t(2, 10), t(1, 17, 50)) }, async () => { await run(t(1, 18)); return [sent.length === 1, sent]; });
await check('Nach 18 Uhr gebucht: keine Frage', { b1: booking('anna', 'blitz', t(2, 10), t(1, 18, 5)) }, async () => { await run(t(1, 18, 15)); await run(t(2, 8)); return [sent.length === 0, sent]; });
await check('Abgeschaltet: keine Nachricht', { b1: booking('aus', 'blitz', t(2, 10)) }, async () => { await run(t(1, 18)); await run(t(2, 8)); return [sent.length === 0 && !(await note('b1')), sent]; });
await check('Ohne Push: Frage liegt für die App bereit', { b1: booking('ohne', 'blitz', t(2, 10)) }, async () => { await run(t(1, 18)); return [sent.length === 0 && !!(await note('b1')), sent]; });
await check('Fehler bei einem Nutzer hält andere nicht auf', { b0: booking('defekt', 'donner', t(2, 9)), ...morgen }, async () => { await run(t(1, 18)); return [to() === 'anna1', sent]; });
await check('Benachrichtigungen in der App ausgeschaltet', morgen, async () => { await run(t(1, 18)); return [sent.length === 0, sent]; }, { 'settings/features': { notifications: false } });

const again = async (...times) => { await run(t(1, 18)); sent = []; for (const x of times) await run(x); };
await check('2 Stunden vorher: einmal nachfragen', morgen, async () => {
  await again(t(2, 7, 45)); const early = sent.length;
  for (const m of [0, 15, 30, 45]) await run(t(2, 8, m));
  return [early === 0 && sent.length === 1 && sent[0].data.title === 'Heute 10:00 Uhr Blitz, Reithalle', sent];
});
await check('Beantwortet: keine zweite Nachfrage', morgen, async () => {
  await run(t(1, 18)); sent = [];
  await db.doc('notifications/reminder_b1').update({ readAt: Timestamp.fromMillis(t(1, 19)) });
  await run(t(2, 8)); return [sent.length === 0, sent];
});
await check('Storniert: keine zweite Nachfrage', morgen, async () => {
  await run(t(1, 18)); sent = []; await db.doc('bookings/b1').delete(); await run(t(2, 8)); return [sent.length === 0, sent];
});
await check('Inzwischen abgeschaltet: keine zweite Nachfrage', morgen, async () => {
  await run(t(1, 18)); sent = []; await db.doc('users/anna').update({ bookingReminders: false }); await run(t(2, 8)); return [sent.length === 0, sent];
});
await check('Zweite Nachfrage doppelt gestartet: nur eine Nachricht', morgen, async () => {
  await run(t(1, 18)); sent = []; await Promise.all([run(t(2, 8)), run(t(2, 8))]); return [sent.length === 1, sent];
});
await check('Nachtruhe: nie vor 7 Uhr', { b1: booking('anna', 'blitz', t(2, 6)), b2: booking('ben', 'donner', t(2, 8, 30)) }, async () => {
  await again(t(2, 4), t(2, 5), t(2, 6, 45)); const night = sent.length; await run(t(2, 7)); return [night === 0 && to() === 'ben', sent];
});

// Winterzeit (UTC+1) und Umstellung am 28. März 2027
const utc = (iso) => Date.parse(iso);
await check('Winterzeit', { b1: booking('anna', 'blitz', utc('2027-01-12T09:00:00Z'), utc('2027-01-10T09:00:00Z')) }, async () => {
  await run(utc('2027-01-11T16:00:00Z')); const early = sent.length; await run(utc('2027-01-11T17:00:00Z'));
  return [early === 0 && sent.length === 1 && /10:00 Uhr/.test(sent[0].data.title), sent];
});
await check('Zeitumstellung in der Nacht', { b1: booking('anna', 'blitz', utc('2027-03-28T08:00:00Z'), utc('2027-03-20T09:00:00Z')) }, async () => {
  await run(utc('2027-03-27T17:00:00Z')); return [sent.length === 1 && /10:00 Uhr/.test(sent[0].data.title), sent];
});
console.log(bad ? `${bad} FEHLER` : 'ALLE OK');
process.exit(bad ? 1 : 0);
