// Feedback zur App: senden darf jedes freigegebene Konto, lesen und bearbeiten nur die Person, deren
// bestätigte E-Mail in FEEDBACK_EMAIL steht. Die Sammlung "feedback" ist für die App selbst gesperrt
// (keine Security Rule), alles läuft über diese Function.
import { localTime } from './local-time.mjs';
import { sendToDevices } from './push-core.mjs';

const DAILY_LIMIT = 10;
const PAGE_SIZE = 30;
const KINDS = ['idea', 'bug', 'other'];
const STATUSES = ['new', 'in_progress', 'done', 'declined'];
const CLOSED = ['done', 'declined'];
const INBOX = '/dashboard/settings?section=feedback';
const ALREADY_EXISTS = 6;

const result = (status, body) => ({ status, body });
const clip = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** Nachricht in der App und Push. Ein Fehler hier macht das Speichern nicht ungültig. */
const notify = async (deps, recipientId, metadata, push) => {
  const { db, Timestamp } = deps;
  try {
    const user = (await db.doc(`users/${recipientId}`).get()).data();
    if (!user) return;
    const ref = await db.collection('notifications').add({
      recipientId, priority: 'medium', createdAt: Timestamp.now(), readAt: null, pushSentAt: Timestamp.now(), metadata
    });
    await sendToDevices(deps, recipientId, user, push, ref.id);
  } catch (error) {
    console.error('Feedback-Nachricht fehlgeschlagen:', error?.code || error?.name);
  }
};

const send = async (deps, uid, payload, ownerEmail) => {
  const { db, auth, Timestamp } = deps;
  const user = (await db.doc(`users/${uid}`).get()).data();
  if (user?.approved !== true || user?.termsAccepted !== true) return result(403, { error: 'Konto nicht freigegeben' });

  const text = clip(payload.text, 2000);
  if (!KINDS.includes(payload.kind) || !/^[\w-]{8,64}$/.test(payload.id ?? '')) return result(400, { error: 'Ungültige Anfrage' });
  if (text.length < 3) return result(400, { error: 'Bitte schreib kurz, worum es geht.' });

  // Tag in der ID: So lässt sich das Tageslimit ohne zusätzlichen Index zählen
  const prefix = `${uid}_${localTime(Date.now()).day}_`;
  const ref = db.doc(`feedback/${prefix}${payload.id}`);
  const today = db.collection('feedback').where('__name__', '>=', prefix).where('__name__', '<', `${prefix}~`);
  if ((await today.count().get()).data().count >= DAILY_LIMIT && !(await ref.get()).exists) {
    return result(429, { error: 'Für heute ist das Limit erreicht. Bitte versuche es morgen noch einmal.' });
  }

  const userName = clip(user.name, 80) || 'Unbekannt';
  try {
    await ref.create({
      userId: uid, userName, kind: payload.kind, text, status: 'new', reply: '', createdAt: Timestamp.now(),
      page: clip(payload.page, 200), device: clip(payload.device, 200), version: clip(payload.version, 40), error: clip(payload.error, 500)
    });
  } catch (error) {
    // Nach einem Verbindungsabbruch noch einmal gesendet: ist schon da
    if (error?.code === ALREADY_EXISTS) return result(200, { ok: true });
    throw error;
  }

  const owner = ownerEmail && await auth.getUserByEmail(ownerEmail).catch(() => null);
  if (owner) {
    const title = { idea: 'Neue Idee', bug: 'Fehler gemeldet', other: 'Neues Feedback' }[payload.kind];
    // Ohne den Text: Benachrichtigungen können laut Security Rules auch Verwalter lesen
    await notify(deps, owner.uid, { type: 'FEEDBACK_NEW', senderName: userName, kind: payload.kind },
      { title: `${title} von ${userName}`.slice(0, 100), body: text.slice(0, 200), url: INBOX });
  } else {
    console.warn('Feedback gespeichert, aber FEEDBACK_EMAIL fehlt oder gehört zu keinem Konto');
  }
  return result(200, { ok: true });
};

const list = async ({ db, Timestamp }, { before }) => {
  let query = db.collection('feedback').orderBy('createdAt', 'desc');
  if (Number.isFinite(before)) query = query.where('createdAt', '<', Timestamp.fromMillis(before));
  const { docs } = await query.limit(PAGE_SIZE + 1).get();
  const items = docs.slice(0, PAGE_SIZE).map((d) => {
    const { userId, createdAt, ...data } = d.data();
    return { id: d.id, ...data, createdAt: createdAt.toMillis() };
  });
  return result(200, { items, more: docs.length > PAGE_SIZE });
};

const update = async (deps, { id, status, reply }) => {
  const { db } = deps;
  if (!/^[\w-]{1,200}$/.test(id ?? '') || !STATUSES.includes(status)) return result(400, { error: 'Ungültige Anfrage' });
  const ref = db.doc(`feedback/${id}`);
  const answer = clip(reply, 1000);
  const before = await db.runTransaction(async (tx) => {
    const data = (await tx.get(ref)).data();
    if (data) tx.update(ref, { status, ...(CLOSED.includes(status) ? { reply: answer } : {}) });
    return data;
  });
  if (!before) return result(404, { error: 'Nicht gefunden' });

  if (CLOSED.includes(status) && before.status !== status) {
    const excerpt = before.text.slice(0, 80);
    const [type, title, fallback] = status === 'done'
      ? ['FEEDBACK_DONE', 'Dein Feedback ist erledigt', `Danke für deinen Hinweis: ${excerpt}`]
      : ['FEEDBACK_DECLINED', 'Dein Feedback wird nicht umgesetzt', `Danke trotzdem für deinen Hinweis: ${excerpt}`];
    await notify(deps, before.userId, { type, excerpt, reply: answer },
      { title, body: answer.slice(0, 200) || fallback, url: '/dashboard/notifications' });
  }
  return result(200, { ok: true });
};

/**
 * @param deps { db, auth, messaging, FieldValue, Timestamp } aus Firebase Admin
 * @param payload { action: 'send' | 'access' | 'list' | 'update', ... }
 * @param ownerEmail Wer das Feedback bekommt (Anmelde-E-Mail in der App)
 */
export async function handleFeedback(deps, idToken, payload, ownerEmail) {
  let token;
  try {
    token = await deps.auth.verifyIdToken(idToken);
  } catch {
    return result(401, { error: 'Nicht angemeldet' });
  }
  const owner = clip(ownerEmail, 200).toLowerCase();
  if (payload?.action === 'send') return send(deps, token.uid, payload, owner);

  const isOwner = !!owner && token.email_verified === true && token.email?.toLowerCase() === owner;
  if (payload?.action === 'access') return result(200, { owner: isOwner });
  if (!isOwner) return result(403, { error: 'Keine Berechtigung' });
  if (payload?.action === 'list') return list(deps, payload);
  if (payload?.action === 'update') return update(deps, payload);
  return result(400, { error: 'Ungültige Anfrage' });
}
