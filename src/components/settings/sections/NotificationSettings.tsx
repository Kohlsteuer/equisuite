import { useState } from 'react';
import { AlertCircle, Bell, CheckCircle, Loader2, Send } from 'lucide-react';
import { useNotifications } from '../../../contexts/NotificationContext';
import { BookingReminderSetting } from './BookingReminderSetting';
import { isIosBrowser, sendTestPush } from '../../../lib/push';

export const NotificationSettings = () => {
  const { notificationsEnabled, enableNotifications, disableNotifications } = useNotifications();
  const [busy, setBusy] = useState<'toggle' | 'test' | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async (kind: 'toggle' | 'test', action: () => Promise<string>) => {
    setBusy(kind);
    setMessage(null);
    try {
      setMessage({ ok: true, text: await action() });
    } catch (error) {
      setMessage({ ok: false, text: error instanceof Error ? error.message : 'Unbekannter Fehler' });
    } finally {
      setBusy(null);
    }
  };

  const toggle = () => run('toggle', async () => {
    if (notificationsEnabled) {
      await disableNotifications();
      return 'Push ist auf diesem Gerät ausgeschaltet.';
    }
    await enableNotifications();
    return 'Push ist auf diesem Gerät eingeschaltet.';
  });

  const test = () => run('test', async () => {
    const sent = await sendTestPush();
    if (sent === 0) throw new Error('Es wurde kein angemeldetes Gerät erreicht. Bitte Push aus- und wieder einschalten.');
    return sent === 1 ? 'Test-Push an 1 Gerät gesendet.' : `Test-Push an ${sent} Geräte gesendet.`;
  });

  return (
    <div className="space-y-6">
      <h3 className="text-lg font-medium text-gray-900 dark:text-white flex items-center">
        <Bell className="h-5 w-5 mr-2" />
        Benachrichtigungen
      </h3>

      {isIosBrowser() && (
        <div className="rounded-md bg-yellow-50 dark:bg-yellow-900/50 p-4 text-sm text-yellow-800 dark:text-yellow-200">
          Auf dem iPhone geht Push nur in der installierten App (ab iOS 16.4): In Safari auf „Teilen“, dann
          „Zum Home-Bildschirm“. Danach die App vom Home-Bildschirm öffnen und Push hier einschalten.
        </div>
      )}

      <div className="flex items-center justify-between gap-4">
        <div>
          <span id="push-label" className="block text-sm font-medium text-gray-900 dark:text-white">
            Push auf diesem Gerät
          </span>
          <span className="text-sm text-gray-500 dark:text-gray-400">
            Meldet Buchungen, Stornierungen, freie Plätze und Reitbeteiligungen
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={notificationsEnabled}
          aria-labelledby="push-label"
          onClick={toggle}
          disabled={busy !== null}
          className={`relative inline-flex h-6 w-11 flex-shrink-0 rounded-full border-2 border-transparent transition
            active:scale-90 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 disabled:opacity-60
            ${notificationsEnabled ? 'bg-indigo-600' : 'bg-gray-300 dark:bg-gray-600'}`}
        >
          <span className={`inline-flex h-5 w-5 items-center justify-center rounded-full bg-white shadow transition-transform
            ${notificationsEnabled ? 'translate-x-5' : 'translate-x-0'}`}>
            {busy === 'toggle' && <Loader2 className="h-3 w-3 animate-spin text-indigo-600" />}
          </span>
        </button>
      </div>

      <button
        type="button"
        onClick={test}
        disabled={!notificationsEnabled || busy !== null}
        className="inline-flex items-center px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-md shadow-sm text-sm
          font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700
          transition active:scale-95 active:bg-gray-100 dark:active:bg-gray-600 disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {busy === 'test' ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Send className="h-4 w-4 mr-2" />}
        {busy === 'test' ? 'Wird gesendet...' : 'Test-Push an mich senden'}
      </button>

      <BookingReminderSetting />

      {message && (
        <div role="status" className={`flex items-start text-sm ${message.ok ? 'text-green-700 dark:text-green-300' : 'text-red-600 dark:text-red-400'}`}>
          {message.ok ? <CheckCircle className="h-5 w-5 mr-2 flex-shrink-0" /> : <AlertCircle className="h-5 w-5 mr-2 flex-shrink-0" />}
          <span>{message.text}</span>
        </div>
      )}
    </div>
  );
};
