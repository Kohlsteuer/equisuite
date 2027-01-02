import { useState } from 'react';
import { Bell, CheckCircle, Loader2 } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useFeatureFlags } from '../../contexts/FeatureFlagsContext';
import { useNotifications } from '../../contexts/NotificationContext';
import { isIosBrowser, isPushOptedOut } from '../../lib/push';

const SNOOZE_KEY = 'pushPromptSnoozedUntil';
export const wakePushPrompt = () => localStorage.removeItem(SNOOZE_KEY);
const SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;

const shouldAsk = () => {
  if (isPushOptedOut() || Date.now() < Number(localStorage.getItem(SNOOZE_KEY) || 0)) return false;
  // Im iPhone-Browser geht Push nicht, dort zeigt die Karte den Weg zur App
  if (isIosBrowser()) return true;
  // Bei "granted" läuft die Anmeldung von selbst, bei "denied" fragt das Gerät nicht erneut
  return 'Notification' in window && Notification.permission === 'default';
};

/** Fragt beim Start der App einmalig, ob Push eingeschaltet werden soll. */
export const PushPrompt = () => {
  const { user } = useAuth();
  const { features } = useFeatureFlags();
  const { notificationsEnabled, notificationsChecked, enableNotifications } = useNotifications();
  const [open, setOpen] = useState(shouldAsk);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user || !features.notifications || !notificationsChecked || !open || (notificationsEnabled && !done)) return null;

  const ios = isIosBrowser();

  const later = () => {
    localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_MS));
    setOpen(false);
  };

  const enable = async () => {
    setBusy(true);
    setError(null);
    try {
      await enableNotifications();
      setDone(true);
      setTimeout(() => setOpen(false), 2500);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Das hat nicht geklappt.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-labelledby="push-prompt-title"
      className="fixed inset-x-4 bottom-24 lg:bottom-4 z-30 mx-auto max-w-md rounded-xl bg-white dark:bg-gray-800 p-5 shadow-2xl ring-1 ring-black/10 dark:ring-white/10"
    >
      {done ? (
        <p id="push-prompt-title" role="status" className="flex items-center text-sm font-medium text-green-700 dark:text-green-300">
          <CheckCircle className="h-5 w-5 mr-2" />
          Benachrichtigungen sind eingeschaltet.
        </p>
      ) : (
        <>
          <div className="flex items-start">
            <Bell className="h-6 w-6 mr-3 flex-shrink-0 text-indigo-600 dark:text-indigo-400" />
            <div>
              <h3 id="push-prompt-title" className="text-base font-semibold text-gray-900 dark:text-white">
                {ios ? 'Benachrichtigungen aufs iPhone?' : 'Benachrichtigungen einschalten?'}
              </h3>
              <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
                {ios
                  ? 'Dafür muss Equisuite auf dem Home-Bildschirm liegen: unten auf „Teilen“ tippen, dann „Zum Home-Bildschirm“. Danach die App von dort öffnen.'
                  : 'Sie erfahren sofort, wenn ein Platz frei wird oder sich eine Buchung ändert.'}
              </p>
              {error && <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>}
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-3">
            <button
              type="button"
              onClick={later}
              disabled={busy}
              className="px-4 py-2 rounded-md text-sm font-medium text-gray-700 dark:text-gray-300 transition hover:bg-gray-100 dark:hover:bg-gray-700 active:scale-95 active:bg-gray-200 dark:active:bg-gray-600 disabled:opacity-50"
            >
              {ios ? 'Verstanden' : 'Später'}
            </button>
            {!ios && (
              <button
                type="button"
                onClick={enable}
                disabled={busy}
                className="inline-flex items-center px-4 py-2 rounded-md text-sm font-medium text-white bg-indigo-600 transition hover:bg-indigo-700 active:scale-95 active:bg-indigo-800 disabled:opacity-60"
              >
                {busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                {busy ? 'Einen Moment...' : 'Einschalten'}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
};
