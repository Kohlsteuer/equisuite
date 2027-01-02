import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { loadReminderChoice, saveReminderChoice } from '../../../lib/bookingReminders';

/** Schalter für die Nachfrage zu Buchungen. Gilt für das Konto, also auf allen Geräten. */
export const BookingReminderSetting = () => {
  const { user } = useAuth();
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    if (user) loadReminderChoice(user.uid).then((choice) => active && setEnabled(choice !== false));
    return () => { active = false; };
  }, [user]);

  const toggle = async () => {
    if (!user) return;
    setBusy(true);
    setError(false);
    try {
      await saveReminderChoice(user.uid, !enabled);
      setEnabled(!enabled);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-4">
        <div>
          <span id="reminder-label" className="block text-sm font-medium text-gray-900 dark:text-white">
            „Brauchst du den Platz noch?“
          </span>
          <span className="text-sm text-gray-500 dark:text-gray-400">
            Fragt am Vorabend um 18 Uhr und ohne Antwort 2 Stunden vor der Buchung. Empfohlen, damit kein Platz ungenutzt bleibt.
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled === true}
          aria-labelledby="reminder-label"
          onClick={toggle}
          disabled={busy || enabled === null}
          className={`relative inline-flex h-6 w-11 flex-shrink-0 rounded-full border-2 border-transparent transition
            active:scale-90 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:opacity-60
            ${enabled ? 'bg-indigo-600' : 'bg-gray-300 dark:bg-gray-600'}`}
        >
          <span className={`inline-flex h-5 w-5 items-center justify-center rounded-full bg-white shadow transition-transform
            ${enabled ? 'translate-x-5' : 'translate-x-0'}`}>
            {busy && <Loader2 className="h-3 w-3 animate-spin text-indigo-600" />}
          </span>
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">Das wurde nicht gespeichert. Bitte versuche es noch einmal.</p>}
    </div>
  );
};
