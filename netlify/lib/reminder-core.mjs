// "Brauchst du den Platz noch?": fragt am Vorabend und, ohne Antwort, 2 Stunden vor der Buchung noch einmal.
// Pro Buchung gibt es eine Benachrichtigung mit fester ID. Sie verhindert doppelte Nachrichten,
// und "gelesen" bedeutet beantwortet. Ohne Antwort bleibt die Buchung bestehen.
import { localTime } from './local-time.mjs';
import { sendToDevices } from './push-core.mjs';

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const ASK_AT = 18 * 60; // Vorabend, 18 Uhr Ortszeit
const ASK_WINDOW = 30; // Minuten, falls ein Lauf ausfällt
const QUIET_UNTIL = 7 * 60; // vorher keine Nachfrage am Buchungstag
const URL = '/dashboard';

export const reminderId = (bookingId) => `reminder_${bookingId}`;

const clip = (value) => String(value || 'Unbekannt').slice(0, 60);

const fetchAll = async (db, paths) => {
  const unique = [...new Set(paths)];
  if (unique.length === 0) return new Map();
  const docs = await db.getAll(...unique.map((path) => db.doc(path)));
  return new Map(docs.map((d, i) => [unique[i], d.data()]));
};

const bookingsBetween = async ({ db, Timestamp }, from, to) => {
  const snapshot = await db.collection('bookings')
    .where('startTime', '>', Timestamp.fromMillis(from)).where('startTime', '<=', Timestamp.fromMillis(to)).get();
  return snapshot.docs.map((d) => ({ id: d.id, ...d.data(), start: d.data().startTime.toMillis() }))
    .filter((b) => typeof b.userId === 'string' && b.userId && !b.userId.includes('/'))
    .sort((a, b) => a.start - b.start);
};

const slotKey = (x) => `${x.facilityId}_${x.startTime.toMillis()}`;

/** Wie viele andere Personen auf den Platz jeder Buchung warten */
const countWaiting = async ({ db, Timestamp }, bookings) => {
  if (bookings.length === 0) return () => 0;
  const starts = bookings.map((b) => b.start);
  const snapshot = await db.collection('waitlist')
    .where('startTime', '>=', Timestamp.fromMillis(Math.min(...starts)))
    .where('startTime', '<=', Timestamp.fromMillis(Math.max(...starts))).get();
  const slots = new Map();
  for (const d of snapshot.docs) {
    const key = slotKey(d.data());
    slots.set(key, (slots.get(key) || new Set()).add(d.data().userId));
  }
  return (b) => [...(slots.get(slotKey(b)) || [])].filter((uid) => uid !== b.userId).length;
};

const waitingText = (count) => (count === 0 ? '' : count === 1 ? 'Eine Person wartet auf den Platz.' : `${count} Personen warten auf den Platz.`);

const wantsReminders = (user) => !!user && user.approved === true && user.bookingReminders !== false;

const perUser = (bookings) => {
  const groups = new Map();
  for (const b of bookings) groups.set(b.userId, [...(groups.get(b.userId) || []), b]);
  return [...groups];
};

/** Fehler bei einem Nutzer halten die anderen nicht auf */
const forEachUser = async (bookings, run) => {
  const results = await Promise.allSettled(perUser(bookings).map(([uid, own]) => run(uid, own)));
  results.forEach((r) => r.status === 'rejected' && console.error('Nachfrage fehlgeschlagen:', r.reason?.code || r.reason?.name));
  return results.reduce((sum, r) => sum + (r.value || 0), 0);
};

const describe = (b) => `${localTime(b.start).time} Uhr ${b.horseName}, ${b.facilityName}`;

const askContent = (bookings) => (bookings.length === 1
  ? { title: `Morgen ${describe(bookings[0])}`, body: ['Brauchst du den Platz noch?', waitingText(bookings[0].waiting) || 'Tippe hier zum Bestätigen oder Freigeben.'].join(' ') }
  : { title: `Du hast morgen ${bookings.length} Buchungen`, body: `${bookings.map(describe).join(' · ').slice(0, 300)}\nBrauchst du alle Plätze noch?${bookings.some((b) => b.waiting > 0) ? ' Andere warten darauf.' : ''}` });

async function askForTomorrow(deps, now, local) {
  const { db, Timestamp } = deps;
  const tomorrow = localTime(now + 12 * HOUR).day;
  const sixPm = Math.floor(now / MINUTE) * MINUTE - (local.minutes - ASK_AT) * MINUTE;
  const bookings = (await bookingsBetween(deps, now, now + 32 * HOUR)).filter((b) =>
    localTime(b.start).day === tomorrow &&
    // Wer erst nach 18 Uhr bucht, wird nicht gleich darauf gefragt
    !(b.createdAt?.toMillis?.() > sixPm));
  if (bookings.length === 0) return 0;

  const known = await fetchAll(db, bookings.map((b) => `notifications/${reminderId(b.id)}`));
  const open = bookings.filter((b) => !known.get(`notifications/${reminderId(b.id)}`));
  const data = await fetchAll(db, open.flatMap((b) => [`users/${b.userId}`, `horses/${b.horseId}`, `facilities/${b.facilityId}`]));

  const waiting = await countWaiting(deps, open);

  return forEachUser(open, async (uid, own) => {
    const user = data.get(`users/${uid}`);
    if (!wantsReminders(user)) return 0;
    const named = own.map((b) => ({
      ...b,
      waiting: waiting(b),
      horseName: clip(data.get(`horses/${b.horseId}`)?.name),
      facilityName: clip(data.get(`facilities/${b.facilityId}`)?.name)
    }));

    // create scheitert, wenn es die Nachricht schon gibt: So fragt auch bei zwei gleichzeitigen Läufen nur einer
    const batch = db.batch();
    for (const b of named) {
      batch.create(db.doc(`notifications/${reminderId(b.id)}`), {
        recipientId: uid,
        priority: 'high',
        createdAt: Timestamp.fromMillis(now),
        readAt: null,
        pushSentAt: Timestamp.fromMillis(now),
        metadata: {
          type: 'BOOKING_REMINDER', bookingId: b.id, day: tomorrow,
          facilityName: b.facilityName, horseName: b.horseName, startTime: b.startTime
        }
      });
    }
    await batch.commit();
    await sendToDevices(deps, uid, user, { ...askContent(named), url: URL, ttl: 12 * 3600 }, 'booking-reminder');
    return named.length;
  });
}

async function askAgain(deps, now) {
  const { db, Timestamp } = deps;
  const bookings = await bookingsBetween(deps, now + HOUR, now + 2 * HOUR);
  if (bookings.length === 0) return 0;
  const reminders = await fetchAll(db, bookings.map((b) => `notifications/${reminderId(b.id)}`));
  const unanswered = (r) => !!r && !r.readAt && !r.askedAgainAt;
  const open = bookings.filter((b) => unanswered(reminders.get(`notifications/${reminderId(b.id)}`)));
  const waiting = await countWaiting(deps, open);
  const users = await fetchAll(db, open.map((b) => `users/${b.userId}`));

  return forEachUser(open, async (uid, own) => {
    const user = users.get(`users/${uid}`);
    if (!wantsReminders(user)) return 0;
    for (const b of own) {
      const ref = db.doc(`notifications/${reminderId(b.id)}`);
      const claimed = await db.runTransaction(async (tx) => {
        const current = (await tx.get(ref)).data();
        if (!unanswered(current)) return null;
        tx.update(ref, { askedAgainAt: Timestamp.fromMillis(now) });
        return current.metadata;
      });
      if (!claimed) continue;
      await sendToDevices(deps, uid, user, {
        title: `Heute ${describe({ ...b, ...claimed })}`,
        body: ['Kommst du? Wenn nicht, gib den Platz bitte jetzt frei.', waitingText(waiting(b))].filter(Boolean).join(' '),
        url: URL,
        ttl: 3600
      }, reminderId(b.id));
    }
    return own.length;
  });
}

/**
 * Läuft alle 15 Minuten.
 * @param deps { db, messaging, FieldValue, Timestamp } aus Firebase Admin
 */
export async function runReminders(deps, now = Date.now()) {
  const local = localTime(now);
  if (local.minutes < QUIET_UNTIL) return { asked: 0, askedAgain: 0 };

  const features = (await deps.db.doc('settings/features').get()).data() || {};
  if (features.notifications === false || features.bookingSystem === false || features.maintenanceMode === true) {
    return { asked: 0, askedAgain: 0 };
  }

  const isEvening = local.minutes >= ASK_AT && local.minutes < ASK_AT + ASK_WINDOW;
  return {
    asked: isEvening ? await askForTomorrow(deps, now, local) : 0,
    askedAgain: await askAgain(deps, now)
  };
}
