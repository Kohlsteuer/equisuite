// Prüft die Netlify Function für Feedback gegen die Emulatoren. Google (FCM) ist durch eine Attrappe ersetzt.
import { createRequire } from 'node:module';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
delete process.env.FIREBASE_SERVICE_ACCOUNT;

const require = createRequire(new URL('../package.json', import.meta.url));
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore');
const { handleFeedback } = await import('../netlify/lib/feedback-core.mjs');
const { default: handler } = await import('../netlify/functions/feedback.mjs');

let bad = 0;
const ok = (name, pass) => { if (!pass) bad++; console.log(`${pass ? 'OK    ' : 'FEHLER'} ${name}`); };

const app = initializeApp({ projectId: 'demo-equisuite' }, 'feedback-test');
const db = getFirestore(app);
const auth = getAuth(app);
const sent = [];
const messaging = {
  sendEachForMulticast: async (message) => {
    sent.push(message);
    return { responses: message.tokens.map(() => ({ success: true })) };
  }
};
const deps = { db, auth, messaging, FieldValue, Timestamp };
const OWNER = 'Chef@Feedback.de';
const run = (token, payload, owner = OWNER) => handleFeedback(deps, token, payload, owner);

const signIn = async (email, verified, profile) => {
  const { uid } = await auth.createUser({ email, password: 'Test1234!', emailVerified: verified });
  const { idToken } = await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=x', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'Test1234!', returnSecureToken: true })
  })).json();
  await db.doc(`users/${uid}`).set({ approved: true, termsAccepted: true, role: 'rider', fcmTokens: [`phone-${email}`], ...profile });
  return { uid, token: idToken };
};
const entries = async (uid) => (await db.collection('feedback').where('userId', '==', uid).get()).docs;
const notes = async (uid) => (await db.collection('notifications').where('recipientId', '==', uid).get()).docs.map((d) => d.data());
const entry = (n, more) => ({ action: 'send', id: `eintrag-${n}`, kind: 'idea', text: 'Mehr Licht im Kalender', ...more });

ok('Handler: ohne Schlüssel 503', (await handler(new Request('http://x/', { method: 'POST' }))).status === 503);

const chef = await signIn('chef@feedback.de', true, { name: 'Chef' });
const anna = await signIn('anna@feedback.de', true, { name: 'Anna' });
const manager = await signIn('verwalter@feedback.de', true, { name: 'Verwalter', role: 'manager' });
const blocked = await signIn('neu@feedback.de', true, { approved: false });

ok('Ohne gültiges Token abgelehnt', (await run('falsch', entry(0))).status === 401);
ok('Nicht freigegebenes Konto abgelehnt', (await run(blocked.token, entry(0))).status === 403);
ok('Unbekannte Art abgelehnt', (await run(anna.token, entry(0, { kind: 'x' }))).status === 400);
ok('Leerer Text abgelehnt', (await run(anna.token, entry(0, { text: '  ' }))).status === 400);
ok('Unsaubere ID abgelehnt', (await run(anna.token, entry(0, { id: '../users/x' }))).status === 400);

ok('Senden klappt', (await run(anna.token, entry(1, { userName: 'Falsch', status: 'done', error: 'x'.repeat(900) }))).status === 200);
const [saved] = await entries(anna.uid);
ok('Name und Status kommen vom Server, Fehlermeldung gekürzt', saved.data().userName === 'Anna' && saved.data().status === 'new' && saved.data().error.length === 500);
ok('Push nur an die zuständige Person', sent.length === 1 && sent[0].tokens.join() === 'phone-chef@feedback.de' && /Neue Idee von Anna/.test(sent[0].data.title));
ok('Text steht nicht in der Benachrichtigung', !JSON.stringify(await notes(chef.uid)).includes('Licht'));
ok('Erneutes Senden legt nichts doppelt an', (await run(anna.token, entry(1))).status === 200 && (await entries(anna.uid)).length === 1 && sent.length === 1);

for (const action of ['list', 'update']) {
  ok(`${action}: Verwalter und Reiter abgelehnt`, (await run(manager.token, { action })).status === 403 && (await run(anna.token, { action })).status === 403);
  ok(`${action}: ohne FEEDBACK_EMAIL niemand`, (await run(chef.token, { action }, '')).status === 403);
}
ok('access', (await run(chef.token, { action: 'access' })).body.owner === true && (await run(manager.token, { action: 'access' })).body.owner === false);
const fake = await signIn('unbestaetigt@feedback.de', false, {});
ok('Unbestätigte E-Mail zählt nicht', (await run(fake.token, { action: 'list' }, 'unbestaetigt@feedback.de')).status === 403);

const update = (status, reply) => run(chef.token, { action: 'update', id: saved.id, status, reply });
await update('in_progress');
ok('"In Arbeit" benachrichtigt niemanden', (await notes(anna.uid)).length === 0);
await update('done', 'Ist drin');
ok('"Erledigt" meldet sich mit Antwort', (await notes(anna.uid))[0]?.metadata.reply === 'Ist drin' && sent.at(-1).tokens.join() === 'phone-anna@feedback.de' && sent.at(-1).data.body === 'Ist drin');
await update('done', 'Ist drin');
ok('Zweimal "Erledigt" meldet sich nur einmal', (await notes(anna.uid)).length === 1);
await update('in_progress');
await update('declined', 'Zu aufwendig');
const declined = (await notes(anna.uid)).filter((n) => n.metadata.type === 'FEEDBACK_DECLINED');
ok('"Abgelehnt" meldet sich mit Begründung', declined.length === 1 && declined[0].metadata.reply === 'Zu aufwendig' && /nicht umgesetzt/.test(sent.at(-1).data.title) && sent.at(-1).data.body === 'Zu aufwendig');
ok('Unbekannter Eintrag und Status', (await run(chef.token, { action: 'update', id: 'gibtsnicht', status: 'done' })).status === 404 && (await update('weg')).status === 400);

for (let n = 2; n <= 10; n++) await run(anna.token, entry(n));
ok('Tageslimit greift ab dem elften', (await run(anna.token, entry(11))).status === 429 && (await entries(anna.uid)).length === 10);
ok('Limit gilt je Person, auch ohne FEEDBACK_EMAIL wird gespeichert', (await run(manager.token, entry(1), '')).status === 200 && (await entries(manager.uid)).length === 1);

const old = db.batch();
for (let n = 0; n < 25; n++) old.set(db.doc(`feedback/alt_${n}`), { ...saved.data(), userId: 'alt', createdAt: Timestamp.fromMillis(1e12 + n) });
await old.commit();
const first = (await run(chef.token, { action: 'list' })).body;
const second = (await run(chef.token, { action: 'list', before: first.items.at(-1).createdAt })).body;
ok('Liste in Seiten, neueste zuerst, ohne Nutzer-ID', first.items.length === 30 && first.more && second.items.length === 6 && !second.more && !('userId' in first.items[0]));

console.log(bad ? `${bad} FEHLER` : 'ALLE OK');
process.exit(bad ? 1 : 0);
