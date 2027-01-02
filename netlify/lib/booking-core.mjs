// Kernlogik des Buchens, ohne direkte Abhängigkeit von Firebase Admin (testbar).
// Prüfen und Speichern laufen in einer Transaktion, damit kein Platz doppelt vergeben wird.

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const result = (status, body) => ({ status, body });
const refuse = (error) => result(409, { error });
const isId = (value) => typeof value === 'string' && /^[\w-]{1,128}$/.test(value);

// Öffnungszeiten und "pro Tag" gelten nach Ortszeit, der Server läuft in UTC
const berlin = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
const localTime = (ms) => {
  const p = Object.fromEntries(berlin.formatToParts(ms).map(({ type, value }) => [type, value]));
  return { day: `${p.year}-${p.month}-${p.day}`, weekday: WEEKDAYS.indexOf(p.weekday), minutes: Number(p.hour) * 60 + Number(p.minute) };
};
const toMinutes = (time) => {
  const [hour, minute = 0] = String(time).split(':').map(Number);
  return hour * 60 + minute;
};

const millis = (value) => value?.toMillis?.() ?? new Date(value).getTime();

/** Regeln der Anlage für Reiter. Verwalter dürfen sie übergehen. */
function checkRules({ facility, start, end, now, unlimited }) {
  const settings = facility.bookingSettings || {};
  const notice = settings.minBookingNotice || 0;
  const ahead = Math.trunc((start - now) / MINUTE);

  if (ahead < notice || start < now) return `Buchungen müssen mindestens ${notice} Minuten im Voraus erfolgen`;
  if (!unlimited && ahead / (24 * 60) > settings.maxAdvanceBooking) {
    return `Buchungen können maximal ${settings.maxAdvanceBooking} Tage im Voraus getätigt werden`;
  }
  if ((end - start) / MINUTE > settings.maxBookingDuration) {
    return `Die maximale Buchungsdauer beträgt ${settings.maxBookingDuration} Minuten`;
  }

  const local = localTime(start);
  const hours = facility.openingHours?.[local.weekday];
  if (hours && (hours.closed || local.minutes < toMinutes(hours.start) || local.minutes >= toMinutes(hours.end))) {
    return 'Die Anlage ist zu dieser Zeit geschlossen';
  }
  const blocked = facility.blockedTimes?.find((b) => millis(b.start) < end && millis(b.end) > start);
  if (blocked) return `Die Anlage ist zu dieser Zeit gesperrt${blocked.reason ? ` (${blocked.reason})` : ''}`;
  return null;
}

/** Höchste Zahl gleichzeitiger Buchungen innerhalb des Zeitraums */
function peakUsage(bookings, start, end) {
  const overlapping = bookings.filter((b) => b.start < end && b.end > start);
  return Math.max(0, ...overlapping.map(({ start: s }) => {
    const moment = Math.max(s, start);
    return overlapping.filter((b) => b.start <= moment && b.end > moment).length;
  }));
}

/**
 * @param deps { db, auth, Timestamp } aus Firebase Admin
 * @param idToken Firebase-ID-Token des Aufrufers
 * @param payload { facilityId, horseId, start, end } mit Zeiten in Millisekunden
 */
export async function handleBooking({ db, auth, Timestamp }, idToken, payload, now = Date.now()) {
  let uid;
  try {
    ({ uid } = await auth.verifyIdToken(idToken));
  } catch {
    return result(401, { error: 'Nicht angemeldet' });
  }

  const { facilityId, horseId, start, end } = payload || {};
  if (!isId(facilityId) || !isId(horseId) || !Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
      end <= start || end - start > DAY || Math.abs(start - now) > 3650 * DAY) {
    return result(400, { error: 'Ungültige Anfrage' });
  }

  const at = (ms) => Timestamp.fromMillis(ms);
  const bookings = db.collection('bookings');

  return db.runTransaction(async (tx) => {
    const [userDoc, horseDoc, facilityDoc] = await tx.getAll(
      db.doc(`users/${uid}`), db.doc(`horses/${horseId}`), db.doc(`facilities/${facilityId}`)
    );
    const user = userDoc.data();
    if (user?.approved !== true || user?.termsAccepted !== true) return result(403, { error: 'Konto nicht freigegeben' });
    if (!facilityDoc.exists) return result(404, { error: 'Anlage nicht gefunden' });
    if (!horseDoc.exists) return result(404, { error: 'Pferd nicht gefunden' });

    const horse = horseDoc.data();
    const facility = facilityDoc.data();
    const settings = facility.bookingSettings || {};
    const isManager = user.role === 'manager';
    if (!isManager && horse.owner?.id !== uid && horse.coRiders?.[uid]?.status !== 'approved') {
      return result(403, { error: 'Für dieses Pferd darfst du nicht buchen' });
    }

    if (!isManager) {
      const broken = checkRules({ facility, start, end, now, unlimited: user.unlimitedAdvanceBooking === true });
      if (broken) return refuse(broken);

      const day = localTime(start).day;
      const nearby = await tx.get(bookings.where('horseId', '==', horseId)
        .where('startTime', '>=', at(start - DAY - 60 * MINUTE)).where('startTime', '<=', at(start + DAY + 60 * MINUTE)));
      const sameDay = nearby.docs.map((d) => d.data().startTime.toMillis()).filter((ms) => localTime(ms).day === day);
      if (sameDay.includes(start)) return refuse('Dieses Pferd hat bereits eine Buchung in diesem Zeitslot');
      if (sameDay.length >= settings.maxBookingsPerDay) {
        return refuse(`Maximale Anzahl von ${settings.maxBookingsPerDay} Buchungen pro Tag für dieses Pferd erreicht`);
      }
    }

    // Plätze gelten auch für Verwalter. Der Vorlauf erfasst Buchungen, die vorher begonnen haben.
    const lookback = Math.max(settings.maxBookingDuration || 0, settings.defaultDuration || 0, 4 * 60) * MINUTE;
    const around = await tx.get(bookings.where('facilityId', '==', facilityId)
      .where('startTime', '>', at(start - lookback)).where('startTime', '<', at(end)));
    const taken = around.docs.map((d) => d.data()).map((b) => ({
      start: b.startTime.toMillis(), end: b.endTime?.toMillis() ?? b.startTime.toMillis() + 60 * MINUTE
    }));
    if (peakUsage(taken, start, end) >= (facility.capacity || 1)) return refuse('Dieser Platz ist gerade vergeben');

    const ref = bookings.doc();
    tx.create(ref, {
      facilityId,
      horseId,
      userId: uid,
      startTime: at(start),
      endTime: at(end),
      createdAt: at(now),
      status: settings.autoConfirm ? 'confirmed' : 'pending',
      ...(settings.minBookingNotice ? { confirmationDeadline: at(start - settings.minBookingNotice * MINUTE) } : {})
    });
    return result(200, { bookingId: ref.id });
  });
}
