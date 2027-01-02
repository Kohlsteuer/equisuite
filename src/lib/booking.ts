import { auth } from './firebase';

const ENDPOINT = '/.netlify/functions/create-booking';

interface BookingRequest {
  facilityId: string;
  horseId: string;
  start: Date;
  end: Date;
}

/** Bucht über den Server. Er prüft alle Regeln und vergibt jeden Platz nur einmal. Liefert die ID der Buchung. */
export async function createBooking({ facilityId, horseId, start, end }: BookingRequest): Promise<string> {
  const idToken = await auth.currentUser?.getIdToken();
  if (!idToken) throw new Error('Nicht angemeldet');

  let res: Response;
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
      body: JSON.stringify({ facilityId, horseId, start: start.getTime(), end: end.getTime() })
    });
  } catch {
    throw new Error('Keine Verbindung zum Server. Bitte prüfe im Kalender, ob die Buchung angekommen ist, und versuche es sonst noch einmal.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.bookingId) throw new Error(data?.error || 'Der Buchungsdienst ist gerade nicht erreichbar. Bitte versuche es später noch einmal.');
  return data.bookingId;
}
