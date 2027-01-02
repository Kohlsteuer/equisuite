import { useEffect, useState } from 'react';
import { format, isToday, isTomorrow } from 'date-fns';
import { de } from 'date-fns/locale';
import { CalendarCheck, CheckCircle, Loader2, Users } from 'lucide-react';
import { OpenReminder, markAnswered, releaseBooking } from '../../lib/bookingReminders';

interface Props {
  uid: string;
  items: OpenReminder[];
  /** Noch unbeantwortete Nachfragen laut Datenbank */
  openIds: string[];
  onClose: () => void;
}

type Step = { at: 'confirm' } | { at: 'keeping' } | { at: 'releasing' } | { at: 'done'; text: string } | { at: 'failed'; text: string };

const dayLabel = (date: Date) => (isToday(date) ? 'Heute' : isTomorrow(date) ? 'Morgen' : format(date, 'EEEE, d. MMMM', { locale: de }));

const button = 'inline-flex flex-1 items-center justify-center rounded-lg px-3 py-3 text-sm font-semibold transition active:scale-95 disabled:opacity-60';
const primary = `${button} bg-indigo-600 text-white hover:bg-indigo-700 active:bg-indigo-800`;
const secondary = `${button} border border-gray-300 text-gray-700 hover:bg-gray-50 active:bg-gray-200 dark:border-gray-600 dark:text-gray-200 dark:hover:bg-gray-700 dark:active:bg-gray-600`;
const danger = `${button} bg-red-600 text-white hover:bg-red-700 active:bg-red-800`;

/** "Brauchst du den Platz noch?": behalten oder freigeben. Ohne Antwort bleibt die Buchung bestehen. */
export const BookingReminderCard = ({ uid, items, openIds, onClose }: Props) => {
  const [steps, setSteps] = useState<Record<string, Step | undefined>>({});
  const setStep = (id: string, step?: Step) => setSteps((all) => ({ ...all, [id]: step }));

  // Anderswo beantwortet oder storniert: nicht mehr zeigen
  const inProgress = (id: string) => ['keeping', 'releasing', 'done'].includes(steps[id]?.at ?? '');
  const visible = items.filter((r) => openIds.includes(r.id) || inProgress(r.id));
  const finished = visible.every((r) => steps[r.id]?.at === 'done');

  useEffect(() => {
    if (!finished) return;
    const timer = setTimeout(onClose, visible.length === 0 ? 0 : 5000);
    return () => clearTimeout(timer);
  }, [finished, visible.length, onClose]);

  const keep = async (r: OpenReminder) => {
    setStep(r.id, { at: 'keeping' });
    try {
      await markAnswered(r.id);
      setStep(r.id, { at: 'done', text: 'Alles klar, deine Buchung bleibt bestehen.' });
    } catch {
      setStep(r.id, { at: 'failed', text: 'Das hat nicht geklappt. Deine Buchung bleibt trotzdem bestehen.' });
    }
  };

  const release = async (r: OpenReminder) => {
    setStep(r.id, { at: 'releasing' });
    try {
      const { waitlistInformed } = await releaseBooking(uid, r);
      setStep(r.id, { at: 'done', text: waitlistInformed ? 'Platz freigegeben. Die Warteliste wurde informiert. Danke!' : 'Platz freigegeben. Danke!' });
    } catch {
      setStep(r.id, { at: 'failed', text: 'Der Platz konnte nicht freigegeben werden. Bitte versuche es noch einmal.' });
    }
  };

  if (visible.length === 0) return null;

  return (
    <div
      role="dialog"
      aria-labelledby="booking-reminder-title"
      className="fixed inset-x-4 bottom-24 lg:bottom-4 z-30 mx-auto max-h-[80vh] max-w-md overflow-y-auto rounded-xl bg-white p-5 shadow-2xl ring-1 ring-black/10 dark:bg-gray-800 dark:ring-white/10"
    >
      <h3 id="booking-reminder-title" className="flex items-center text-base font-semibold text-gray-900 dark:text-white">
        <CalendarCheck className="mr-2 h-6 w-6 flex-shrink-0 text-indigo-600 dark:text-indigo-400" />
        {visible.length === 1 ? 'Brauchst du den Platz noch?' : 'Brauchst du die Plätze noch?'}
      </h3>

      <ul className="mt-3 space-y-4">
        {visible.map((r) => {
          const step = steps[r.id];
          const busy = step?.at === 'keeping' || step?.at === 'releasing';
          return (
            <li key={r.id} className="rounded-lg bg-gray-50 p-4 dark:bg-gray-900/50">
              <p className="font-medium text-gray-900 dark:text-white">{dayLabel(r.start)}, {format(r.start, 'HH:mm')} Uhr</p>
              <p className="text-sm text-gray-600 dark:text-gray-300">{r.horseName} · {r.facilityName}</p>

              {step?.at === 'done' ? (
                <p role="status" className="mt-3 flex items-start text-sm font-medium text-green-700 dark:text-green-300">
                  <CheckCircle className="mr-2 h-5 w-5 flex-shrink-0" />
                  {step.text}
                </p>
              ) : (
                <>
                  {r.waiting > 0 && (
                    <p className="mt-2 flex items-center text-sm font-medium text-amber-700 dark:text-amber-300">
                      <Users className="mr-2 h-4 w-4 flex-shrink-0" />
                      {r.waiting === 1 ? 'Eine Person wartet auf den Platz.' : `${r.waiting} Personen warten auf den Platz.`}
                    </p>
                  )}
                  {step?.at === 'failed' && <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">{step.text}</p>}
                  {step?.at === 'confirm' || step?.at === 'releasing' ? (
                    <>
                      <p className="mt-3 text-sm text-gray-700 dark:text-gray-200">Deine Buchung wird storniert. Wirklich freigeben?</p>
                      <div className="mt-3 flex gap-3">
                        <button type="button" className={secondary} disabled={busy} onClick={() => setStep(r.id)}>Zurück</button>
                        <button type="button" className={danger} disabled={busy} onClick={() => release(r)}>
                          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Ja, freigeben
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="mt-3 flex gap-3">
                      <button type="button" className={secondary} disabled={busy} onClick={() => setStep(r.id, { at: 'confirm' })}>Platz freigeben</button>
                      <button type="button" className={primary} disabled={busy} onClick={() => keep(r)}>
                        {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Ja, ich komme
                      </button>
                    </div>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>

      <div className="mt-3 text-center">
        <button
          type="button"
          onClick={onClose}
          className="rounded-md px-4 py-2 text-sm font-medium text-gray-600 transition hover:bg-gray-100 active:scale-95 active:bg-gray-200 dark:text-gray-300 dark:hover:bg-gray-700 dark:active:bg-gray-600"
        >
          {finished ? 'Schließen' : 'Später entscheiden'}
        </button>
      </div>
    </div>
  );
};
