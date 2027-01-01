import { subMinutes } from 'date-fns';
import { createNotification } from './notifications';

interface SlotEntry {
  userId: string;
  horseName?: string;
  startTime: Date;
}

/**
 * Informiert alle Wartenden eines frei gewordenen Slots. Gebucht wird von den Wartenden selbst,
 * der erste erhält den Platz. Gibt die Anzahl der erfolgreich Benachrichtigten zurück.
 */
export async function notifyWaitlist(
  slotEntries: SlotEntry[],
  facility: { name: string; bookingSettings?: { minBookingNotice?: number } },
  cancelledByUserId: string | undefined
): Promise<number> {
  const now = new Date();
  const recipients = slotEntries.filter(entry =>
    entry.userId !== cancelledByUserId &&
    // Nach Ablauf der Mindestvorlaufzeit könnte der Platz nicht mehr gebucht werden
    now <= subMinutes(entry.startTime, facility.bookingSettings?.minBookingNotice ?? 0)
  );

  const results = await Promise.allSettled(recipients.map(entry =>
    createNotification({
      recipientId: entry.userId,
      priority: 'high',
      metadata: {
        type: 'WAITLIST_SLOT_AVAILABLE',
        facilityName: facility.name,
        horseName: entry.horseName || 'Unbekanntes Pferd',
        startTime: entry.startTime
      }
    } as any)
  ));

  return results.filter(r => r.status === 'fulfilled').length;
}
