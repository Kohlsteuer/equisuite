// Prüft die Netlify Function zum Buchen gegen die Emulatoren.
import { createRequire } from 'node:module';
process.env.TZ = 'UTC'; // wie auf Netlify
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
delete process.env.FIREBASE_SERVICE_ACCOUNT;

const require = createRequire(new URL('../package.json', import.meta.url));
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
const { handleBooking } = await import('../netlify/lib/booking-core.mjs');
const { default: handler } = await import('../netlify/functions/create-booking.mjs');

let bad = 0;
const ok = (name, pass, info = '') => { if (!pass) bad++; console.log(`${pass ? 'OK    ' : 'FEHLER'} ${name}${pass ? '' : ` ${JSON.stringify(info)}`}`); };

const call = (init) => handler(new Request('http://x/', init));
ok('Handler: GET abgelehnt', (await call({ method: 'GET' })).status === 405);
ok('Handler: ohne Schlüssel 503', (await call({ method: 'POST' })).status === 503);
process.env.FIREBASE_SERVICE_ACCOUNT = '{kaputt';
ok('Handler: ohne Anmeldung 401', (await call({ method: 'POST' })).status === 401);
const broken = await call({ method: 'POST', headers: { authorization: 'Bearer x' }, body: '{}' });
ok('Handler: kaputter Schlüssel 500 ohne Details', broken.status === 500 && !/kaputt/.test(await broken.text()));

const app = initializeApp({ projectId: 'demo-booking' }, 'test');
const db = getFirestore(app);
// Die echte Anmeldung prüfen die Browser-Tests, hier ist das Token einfach die Nutzer-ID
const auth = { verifyIdToken: async (token) => { if (!token) throw new Error('kein Token'); return { uid: token }; } };
const deps = { db, auth, Timestamp };

// Feste Zeit: Montag, 1. Juni 2026, 8:00 Uhr in Deutschland (Sommerzeit, UTC+2)
const NOW = Date.parse('2026-06-01T06:00:00Z');
const t = (day, hour, minute = 0) => Date.parse(`2026-06-${String(day).padStart(2, '0')}T00:00:00Z`) + (hour - 2) * 36e5 + minute * 6e4;
const book = (uid, horseId, start, { minutes = 60, facilityId = 'halle', now = NOW } = {}) =>
  handleBooking(deps, uid, { facilityId, horseId, start, end: start + minutes * 6e4 }, now);

const settings = { defaultDuration: 60, minBookingNotice: 30, maxAdvanceBooking: 14, maxBookingsPerDay: 3, maxBookingDuration: 120, autoConfirm: true };
const hours = Array.from({ length: 7 }, (_, i) => ({ closed: i === 6, start: '06:00', end: '22:00' }));
const facility = (extra = {}) => ({ capacity: 1, openingHours: hours, bookingSettings: settings, blockedTimes: [], ...extra });
const seed = async () => {
  await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-booking/databases/(default)/documents', { method: 'DELETE' });
  const user = { approved: true, termsAccepted: true, role: 'rider' };
  const batch = db.batch();
  const set = (path, data) => batch.set(db.doc(path), data);
  set('users/anna', user); set('users/ben', user); set('users/co', user);
  set('users/marion', { ...user, unlimitedAdvanceBooking: true });
  set('users/neu', { ...user, approved: false });
  set('users/chef', { ...user, role: 'manager' });
  set('horses/blitz', { name: 'Blitz', owner: { id: 'anna' }, coRiders: { co: { status: 'approved' }, ben: { status: 'pending' } } });
  set('horses/donner', { name: 'Donner', owner: { id: 'ben' } });
  set('horses/luna', { name: 'Luna', owner: { id: 'marion' } });
  for (let i = 0; i < 6; i++) set(`horses/p${i}`, { name: `P${i}`, owner: { id: 'anna' } });
  set('facilities/halle', facility({ blockedTimes: [{ start: Timestamp.fromMillis(t(3, 12)), end: Timestamp.fromMillis(t(3, 14)), reason: 'Reitstunde' }] }));
  set('facilities/platz', facility({ capacity: 3, bookingSettings: { ...settings, autoConfirm: false, minBookingNotice: 0 } }));
  await batch.commit();
};
const all = async () => (await db.collection('bookings').get()).docs.map((d) => ({ id: d.id, ...d.data() }));
const says = (r, status, text = '') => r.status === status && (r.body.error || '').includes(text);
const check = async (name, run) => { await seed(); const [pass, info] = await run(); ok(name, pass, info); };
const expectRefusal = (name, run, status, text) => check(name, async () => {
  const r = await run();
  return [says(r, status, text) && (await all()).length === 0, r];
});

await check('Besitzerin bucht, Daten wie bisher', async () => {
  const r = await book('anna', 'blitz', t(2, 10));
  const [b] = await all();
  return [r.status === 200 && b.id === r.body.bookingId && b.userId === 'anna' && b.horseId === 'blitz' && b.facilityId === 'halle' &&
    b.status === 'confirmed' && b.startTime.toMillis() === t(2, 10) && b.endTime.toMillis() === t(2, 11) &&
    b.confirmationDeadline.toMillis() === t(2, 9, 30) && b.createdAt.toMillis() === NOW && Object.keys(b).length === 9, [r, b]];
});
await check('Anlage ohne Auto-Bestätigung und Vorlauf', async () => {
  const r = await book('anna', 'blitz', t(2, 10), { facilityId: 'platz' });
  const [b] = await all();
  return [r.status === 200 && b.status === 'pending' && !('confirmationDeadline' in b), r];
});
await check('Genehmigte Reitbeteiligung bucht', async () => { const r = await book('co', 'blitz', t(2, 10)); return [r.status === 200, r]; });
await expectRefusal('Ohne Anmeldung', () => book('', 'blitz', t(2, 10)), 401);
await expectRefusal('Nicht freigegebenes Konto', () => book('neu', 'blitz', t(2, 10)), 403);
await expectRefusal('Fremdes Pferd', () => book('anna', 'donner', t(2, 10)), 403);
await expectRefusal('Nur angefragte Reitbeteiligung', () => book('ben', 'blitz', t(2, 10)), 403);
await expectRefusal('Unbekanntes Pferd', () => book('chef', 'gibtsnicht', t(2, 10)), 404);
await expectRefusal('Unbekannte Anlage', () => book('chef', 'blitz', t(2, 10), { facilityId: 'nix' }), 404);
await expectRefusal('Ungültige ID', () => book('chef', '../users/x', t(2, 10)), 400);
await expectRefusal('Ende vor Beginn', () => book('chef', 'blitz', t(2, 10), { minutes: -60 }), 400);
await expectRefusal('Leere Anfrage', () => handleBooking(deps, 'anna', null, NOW), 400);
await expectRefusal('Zu kurzfristig', () => book('anna', 'blitz', t(1, 8, 29)), 409, '30 Minuten');
await expectRefusal('In der Vergangenheit, auch ohne Vorlauf', () => book('anna', 'blitz', t(1, 7), { facilityId: 'platz' }), 409, 'im Voraus');
await expectRefusal('Zu weit im Voraus', () => book('anna', 'blitz', t(15, 9)), 409, '14 Tage');
await check('Genau an der Frist', async () => { const r = await book('anna', 'blitz', t(15, 8)); return [r.status === 200, r]; });
await check('Unbegrenzte Vorausbuchung', async () => { const r = await book('marion', 'luna', t(25, 10)); return [r.status === 200, r]; });
await expectRefusal('Unbegrenzt gilt nicht für Sperrzeiten', () => book('marion', 'luna', t(3, 12)), 409, 'Reitstunde');
await expectRefusal('Zu lange Buchung', () => book('anna', 'blitz', t(2, 10), { minutes: 180 }), 409, '120 Minuten');
await expectRefusal('Vor der Öffnung (5 Uhr Ortszeit)', () => book('anna', 'blitz', t(2, 5)), 409, 'geschlossen');
await check('Erster Platz am Morgen (6 Uhr Ortszeit)', async () => { const r = await book('anna', 'blitz', t(2, 6)); return [r.status === 200, r]; });
await expectRefusal('Nach Betriebsschluss', () => book('anna', 'blitz', t(2, 22)), 409, 'geschlossen');
await expectRefusal('Sonntag geschlossen', () => book('anna', 'blitz', t(7, 10)), 409, 'geschlossen');
await expectRefusal('Gesperrte Zeit', () => book('anna', 'blitz', t(3, 13)), 409, 'Reitstunde');
await check('Direkt nach der Sperrzeit', async () => { const r = await book('anna', 'blitz', t(3, 14)); return [r.status === 200, r]; });
await check('Verwalter: Frist, Sperrzeit und Öffnung egal', async () => {
  const r = [await book('chef', 'blitz', t(25, 10)), await book('chef', 'blitz', t(3, 13)), await book('chef', 'blitz', t(7, 10))];
  return [r.every((x) => x.status === 200), r];
});
await check('Belegt, auch für Verwalter und bei Überschneidung', async () => {
  await book('ben', 'donner', t(2, 10));
  const r = [await book('anna', 'blitz', t(2, 10)), await book('chef', 'blitz', t(2, 10)), await book('anna', 'blitz', t(2, 10, 30)), await book('anna', 'blitz', t(2, 9, 30))];
  return [r.every((x) => says(x, 409, 'vergeben')) && (await all()).length === 1, r];
});
await check('Platz davor und danach bleibt frei', async () => {
  await book('ben', 'donner', t(2, 10));
  const r = [await book('anna', 'blitz', t(2, 9)), await book('anna', 'blitz', t(2, 11))];
  return [r.every((x) => x.status === 200), r];
});
await check('Gleiches Pferd zur gleichen Zeit woanders', async () => {
  await book('anna', 'blitz', t(2, 10));
  const r = await book('anna', 'blitz', t(2, 10), { facilityId: 'platz' });
  return [says(r, 409, 'bereits eine Buchung'), r];
});
await check('Höchstzahl pro Tag gilt je Kalendertag in Deutschland', async () => {
  for (const h of [6, 10, 21]) await book('anna', 'blitz', t(2, h));
  const r = [await book('anna', 'blitz', t(2, 15), { facilityId: 'platz' }), await book('anna', 'blitz', t(3, 6))];
  return [says(r[0], 409, '3 Buchungen pro Tag') && r[1].status === 200, r];
});

// Gleichzeitige Anfragen
const won = (rs) => rs.filter((r) => r.status === 200).length;
await check('6 gleichzeitig auf 1 Platz: genau 1 bekommt ihn', async () => {
  const r = await Promise.all([0, 1, 2, 3, 4, 5].map((i) => book('anna', `p${i}`, t(2, 10))));
  return [won(r) === 1 && r.every((x) => x.status === 200 || says(x, 409, 'vergeben')) && (await all()).length === 1, r];
});
await check('6 gleichzeitig auf 3 Plätze: genau 3', async () => {
  const r = await Promise.all([0, 1, 2, 3, 4, 5].map((i) => book('anna', `p${i}`, t(2, 10), { facilityId: 'platz' })));
  return [won(r) === 3 && (await all()).length === 3, r];
});
await check('Höchstzahl pro Tag auch bei gleichzeitigen Anfragen', async () => {
  const r = await Promise.all([8, 10, 12, 14, 16].map((h) => book('anna', 'blitz', t(2, h))));
  return [won(r) === 3 && (await all()).length === 3, r];
});
console.log(bad ? `${bad} FEHLER` : 'ALLE OK');
process.exit(bad ? 1 : 0);
