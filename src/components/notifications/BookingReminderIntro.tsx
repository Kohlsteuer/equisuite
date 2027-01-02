import { useState } from 'react';
import { Bell, CalendarCheck, Loader2, Settings, Users } from 'lucide-react';
import { saveReminderChoice } from '../../lib/bookingReminders';
import { wakePushPrompt } from './PushPrompt';

const POINTS = [
  { icon: Bell, title: 'Wir fragen kurz nach', text: 'Am Abend vor deiner Buchung fragen wir dich um 18 Uhr, ob du den Platz noch brauchst. Ohne Antwort melden wir uns 2 Stunden vorher noch einmal.' },
  { icon: Users, title: 'Ein Tipp genügt', text: 'Du behältst den Platz oder gibst ihn für andere frei. Wer auf der Warteliste steht, erfährt es sofort.' },
  { icon: CalendarCheck, title: 'Nichts geht verloren', text: 'Antwortest du nicht, bleibt deine Buchung bestehen.' },
  { icon: Settings, title: 'Jederzeit abschaltbar', text: 'Unter Einstellungen → Benachrichtigungen. Wir empfehlen, es eingeschaltet zu lassen: So bleibt kein Platz ungenutzt.' }
];

/** Erklärt die Nachfrage zu Buchungen, einmal pro Nutzer. */
export const BookingReminderIntro = ({ uid, onDone }: { uid: string; onDone: () => void }) => {
  const [busy, setBusy] = useState<'on' | 'off' | null>(null);
  const [error, setError] = useState(false);

  const choose = async (enabled: boolean) => {
    setBusy(enabled ? 'on' : 'off');
    setError(false);
    try {
      await saveReminderChoice(uid, enabled);
      // Ohne Push käme die Nachfrage nur in der App an: gleich im Anschluss danach fragen
      if (enabled) wakePushPrompt();
      onDone();
    } catch {
      setError(true);
      setBusy(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-gray-900/60 p-4 sm:items-center">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="reminder-intro-title"
        className="max-h-full w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl dark:bg-gray-800"
      >
        <p className="text-sm font-semibold text-indigo-600 dark:text-indigo-400">Neu in Equisuite</p>
        <h2 id="reminder-intro-title" className="mt-1 text-xl font-bold text-gray-900 dark:text-white">Brauchst du den Platz noch?</h2>
        <ul className="mt-5 space-y-4">
          {POINTS.map(({ icon: Icon, title, text }) => (
            <li key={title} className="flex">
              <Icon className="mr-3 mt-0.5 h-5 w-5 flex-shrink-0 text-indigo-600 dark:text-indigo-400" />
              <div>
                <p className="text-sm font-semibold text-gray-900 dark:text-white">{title}</p>
                <p className="text-sm text-gray-600 dark:text-gray-300">{text}</p>
              </div>
            </li>
          ))}
        </ul>
        {error && <p role="alert" className="mt-4 text-sm text-red-600 dark:text-red-400">Das wurde nicht gespeichert. Bitte versuche es noch einmal.</p>}
        <button
          type="button"
          onClick={() => choose(true)}
          disabled={busy !== null}
          className="mt-6 inline-flex w-full items-center justify-center rounded-lg bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 active:scale-95 active:bg-indigo-800 disabled:opacity-60"
        >
          {busy === 'on' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Eingeschaltet lassen (empfohlen)
        </button>
        <button
          type="button"
          onClick={() => choose(false)}
          disabled={busy !== null}
          className="mt-2 inline-flex w-full items-center justify-center rounded-lg px-4 py-3 text-sm font-medium text-gray-600 transition hover:bg-gray-100 active:scale-95 active:bg-gray-200 disabled:opacity-60 dark:text-gray-300 dark:hover:bg-gray-700 dark:active:bg-gray-600"
        >
          {busy === 'off' && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Ausschalten
        </button>
      </div>
    </div>
  );
};
