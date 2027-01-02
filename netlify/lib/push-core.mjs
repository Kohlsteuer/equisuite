// Kernlogik des Push-Versands, ohne direkte Abhängigkeit von Firebase Admin (testbar).

const MAX_AGE_MS = 10 * 60 * 1000;
const MANAGER_ONLY = ['SYSTEM_ANNOUNCEMENT', 'FEATURE_UPDATE', 'MAINTENANCE_MODE',
  'FACILITY_MAINTENANCE', 'FACILITY_AVAILABLE', 'FACILITY_BLOCKED'];
const INVALID_TOKEN = ['messaging/registration-token-not-registered', 'messaging/invalid-registration-token'];

const clip = (value, max = 120) => String(value ?? '').slice(0, max);

const formatTime = (value) => {
  const date = value?.toDate ? value.toDate() : value instanceof Date ? value : null;
  if (!date) return '';
  const day = date.toLocaleDateString('de-DE', { timeZone: 'Europe/Berlin', weekday: 'short', day: '2-digit', month: '2-digit' });
  const time = date.toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' });
  return `${day}, ${time} Uhr`;
};

export function buildContent(metadata = {}) {
  const horse = clip(metadata.horseName || 'Unbekanntes Pferd', 60);
  const facility = clip(metadata.facilityName, 60);
  const when = formatTime(metadata.startTime);
  const bookings = '/dashboard/bookings';
  const horses = '/dashboard/horses';

  switch (metadata.type) {
    case 'WAITLIST_SLOT_AVAILABLE':
      return { title: 'Platz frei geworden', body: `${facility}, ${when}: Platz für ${horse} frei. Wer zuerst bucht, erhält ihn.`, url: bookings };
    case 'BOOKING_CREATED':
      return { title: 'Neue Buchung', body: `${horse} in ${facility}, ${when}`, url: bookings };
    case 'BOOKING_CONFIRMED':
      return { title: 'Buchung bestätigt', body: `${horse}, ${when}`, url: bookings };
    case 'BOOKING_CANCELLED':
      return { title: 'Buchung storniert', body: `${horse}, ${when}`, url: bookings };
    case 'HORSE_CREATED':
      return { title: 'Neues Pferd registriert', body: horse, url: horses };
    case 'HORSE_UPDATE':
      return { title: 'Pferdedaten aktualisiert', body: horse, url: horses };
    case 'HORSE_DELETED':
      return { title: 'Pferd entfernt', body: horse, url: horses };
    case 'HORSE_CORIDER_REQUEST':
      return { title: 'Neue Reitbeteiligungsanfrage', body: `${clip(metadata.details?.requesterName || 'Jemand', 60)} möchte Reitbeteiligung für ${horse} werden.`, url: horses };
    case 'HORSE_CORIDER_UPDATE':
      return {
        title: 'Reitbeteiligung aktualisiert',
        body: metadata.details?.status === 'approved' ? `Ihre Anfrage für ${horse} wurde angenommen.` : `Ihre Reitbeteiligung für ${horse} wurde beendet.`,
        url: horses
      };
    case 'SYSTEM_ANNOUNCEMENT':
    case 'FEATURE_UPDATE':
    case 'MAINTENANCE_MODE':
      return { title: clip(metadata.title || 'Equisuite', 60), body: clip(metadata.message, 200), url: '/dashboard/notifications' };
    default:
      return { title: 'Neue Benachrichtigung', body: 'Sie haben eine neue Benachrichtigung erhalten.', url: '/dashboard/notifications' };
  }
}

const result = (status, body) => ({ status, body });

/** Sendet an alle Geräte eines Nutzers und trägt abgemeldete Geräte aus. */
export async function sendToDevices({ db, messaging, FieldValue }, recipientId, user, content, tag) {
  const tokens = [...new Set([...(Array.isArray(user.fcmTokens) ? user.fcmTokens : []), user.fcmToken])]
    .filter(t => typeof t === 'string' && t).slice(0, 20);
  if (tokens.length === 0) return null;

  const response = await messaging.sendEachForMulticast({
    tokens,
    data: { title: content.title, body: content.body, url: content.url, tag },
    webpush: { headers: { Urgency: 'high', TTL: String(content.ttl ?? 86400) } }
  });

  const invalid = tokens.filter((_, i) => INVALID_TOKEN.includes(response.responses[i].error?.code));
  if (invalid.length > 0) {
    await db.doc(`users/${recipientId}`).update({
      fcmTokens: FieldValue.arrayRemove(...invalid),
      ...(invalid.includes(user.fcmToken) ? { fcmToken: FieldValue.delete() } : {})
    });
  }
  response.responses.forEach(r => r.error && console.error('Push-Fehler:', r.error.code));
  return response;
}

/**
 * @param deps { db, auth, messaging, FieldValue } aus Firebase Admin
 * @param idToken Firebase-ID-Token des Aufrufers
 * @param payload { notificationId } oder { test: true }
 */
export async function handlePush({ db, auth, messaging, FieldValue }, idToken, payload) {
  let uid;
  try {
    ({ uid } = await auth.verifyIdToken(idToken));
  } catch {
    return result(401, { error: 'Nicht angemeldet' });
  }

  const caller = (await db.doc(`users/${uid}`).get()).data();
  if (caller?.approved !== true || caller?.termsAccepted !== true) {
    return result(403, { error: 'Konto nicht freigegeben' });
  }

  let recipientId;
  let content;
  let tag;

  if (payload?.test === true) {
    // Test geht ausschließlich an die eigenen Geräte
    recipientId = uid;
    content = { title: 'Test-Push von Equisuite', body: 'Push-Benachrichtigungen funktionieren auf diesem Gerät.', url: '/dashboard/notifications' };
    tag = 'test';
  } else {
    const id = payload?.notificationId;
    if (typeof id !== 'string' || !/^[\w-]{1,128}$/.test(id)) return result(400, { error: 'Ungültige Anfrage' });

    // Empfänger und Inhalt kommen aus der Datenbank, nie vom Aufrufer. Jede Nachricht nur einmal senden.
    const ref = db.doc(`notifications/${id}`);
    const claim = await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return result(404, { error: 'Nicht gefunden' });
      const data = snap.data();
      if (typeof data.recipientId !== 'string' || !data.recipientId || data.recipientId.includes('/')) return result(400, { error: 'Kein Empfänger' });
      if (data.pushSentAt) return result(200, { sent: 0, skipped: 'bereits gesendet' });
      if (Date.now() - snap.createTime.toMillis() > MAX_AGE_MS) return result(200, { sent: 0, skipped: 'zu alt' });
      if (MANAGER_ONLY.includes(data.metadata?.type) && caller.role !== 'manager') return result(403, { error: 'Keine Berechtigung' });
      tx.update(ref, { pushSentAt: FieldValue.serverTimestamp() });
      return { data };
    });
    if (!claim.data) return claim;
    recipientId = claim.data.recipientId;
    content = buildContent(claim.data.metadata);
    tag = id;
  }

  const user = (await db.doc(`users/${recipientId}`).get()).data();
  if (!user) return result(200, { sent: 0, skipped: 'Empfänger unbekannt' });

  const response = await sendToDevices({ db, messaging, FieldValue }, recipientId, user, content, tag);
  if (!response) return result(200, { sent: 0, skipped: 'kein Gerät angemeldet' });

  return result(200, {
    sent: response.successCount,
    failed: response.failureCount,
    ...(tag === 'test' ? { errors: [...new Set(response.responses.filter(r => r.error).map(r => r.error.code))] } : {})
  });
}
