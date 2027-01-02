import { useEffect, useState } from 'react';
import { format } from 'date-fns';
import { de } from 'date-fns/locale';
import { Loader2 } from 'lucide-react';
import { loadFeedback, updateFeedback, type FeedbackItem, type FeedbackStatus } from '../../../lib/feedback';
import { KINDS } from '../../feedback/kinds';

const STATUS: Record<FeedbackStatus, { label: string; style: string }> = {
  new: { label: 'Neu', style: 'bg-indigo-600 text-white dark:bg-indigo-500' },
  in_progress: { label: 'In Arbeit', style: 'bg-amber-100 text-amber-900 dark:bg-amber-900/60 dark:text-amber-100' },
  done: { label: 'Erledigt', style: 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-200' },
  declined: { label: 'Abgelehnt', style: 'bg-gray-200 text-gray-700 dark:bg-gray-700 dark:text-gray-200' }
};

const isClosed = (status: FeedbackStatus) => status === 'done' || status === 'declined';

const button = 'inline-flex min-h-[44px] items-center justify-center rounded-md px-4 text-sm font-semibold transition active:scale-95 disabled:opacity-50';
const primary = `${button} bg-indigo-600 text-white active:bg-indigo-800 dark:bg-indigo-500`;
const soft = `${button} bg-indigo-100 text-indigo-700 active:bg-indigo-200 dark:bg-indigo-900 dark:text-indigo-100 dark:active:bg-indigo-800`;

const Entry = ({ item, onChange }: { item: FeedbackItem; onChange: (item: FeedbackItem) => void }) => {
  const [closing, setClosing] = useState<'done' | 'declined' | null>(null);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { icon: Icon, label } = KINDS[item.kind];

  const setStatus = async (status: FeedbackStatus) => {
    setBusy(true);
    setError('');
    try {
      await updateFeedback(item.id, status, reply);
      setClosing(null);
      onChange({ ...item, status, reply: isClosed(status) ? reply.trim() : item.reply });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="rounded-lg bg-gray-50 p-4 dark:bg-gray-900/50">
      <div className="flex items-center gap-2">
        <Icon aria-label={label} className="h-5 w-5 shrink-0 text-indigo-600 dark:text-indigo-300" />
        <span className="min-w-0 flex-1 truncate font-semibold text-gray-900 dark:text-white">{item.userName}</span>
        <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS[item.status].style}`}>{STATUS[item.status].label}</span>
      </div>
      <p className="mt-2 whitespace-pre-line break-words text-gray-800 dark:text-gray-200">{item.text}</p>
      {item.error && <p className="mt-2 break-words text-sm text-gray-700 dark:text-gray-300">Fehlermeldung: {item.error}</p>}
      {item.reply && <p className="mt-2 whitespace-pre-line break-words text-sm text-gray-700 dark:text-gray-300">{item.status === 'declined' ? 'Deine Begründung' : 'Deine Antwort'}: {item.reply}</p>}
      <p className="mt-2 break-words text-xs text-gray-600 dark:text-gray-400">
        {[format(item.createdAt, 'd. MMM yyyy, HH:mm', { locale: de }), item.page, item.device, item.version && `Version ${item.version}`].filter(Boolean).join(' · ')}
      </p>

      {closing ? (
        <div className="mt-3">
          <label className="block text-sm font-semibold text-gray-900 dark:text-white">
            {closing === 'declined' ? `Begründung für ${item.userName} (empfohlen)` : `Antwort an ${item.userName} (freiwillig)`}
            <textarea
              autoFocus
              value={reply}
              onChange={(event) => setReply(event.target.value)}
              rows={2}
              maxLength={1000}
              className="mt-1 w-full rounded-md border border-gray-300 bg-white p-3 text-base font-normal text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
            />
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => setStatus(closing)} className={primary}>{closing === 'declined' ? 'Ablehnen und Bescheid geben' : 'Erledigt und Bescheid geben'}</button>
            <button type="button" disabled={busy} onClick={() => setClosing(null)} className={soft}>Abbrechen</button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          {isClosed(item.status)
            ? <button type="button" disabled={busy} onClick={() => setStatus('in_progress')} className={soft}>Wieder öffnen</button>
            : <button type="button" disabled={busy} onClick={() => setClosing('done')} className={primary}>Erledigt</button>}
          {item.status === 'new' && <button type="button" disabled={busy} onClick={() => setStatus('in_progress')} className={soft}>In Arbeit</button>}
          {!isClosed(item.status) && <button type="button" disabled={busy} onClick={() => setClosing('declined')} className={soft}>Ablehnen</button>}
        </div>
      )}
      {error && <p role="alert" className="mt-2 text-sm font-medium text-red-700 dark:text-red-300">{error}</p>}
    </li>
  );
};

/** Posteingang für Feedback. Geladen wird nur beim Öffnen, in Seiten zu 30 Einträgen. */
export const FeedbackInbox = () => {
  const [items, setItems] = useState<FeedbackItem[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = async (before?: number) => {
    setLoading(true);
    setError('');
    try {
      const page = await loadFeedback(before);
      setItems((current) => (before ? [...current, ...page.items] : page.items));
      setMore(page.more);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const groups = [
    { title: 'Offen', entries: items.filter((item) => !isClosed(item.status)) },
    { title: 'Abgeschlossen', entries: items.filter((item) => isClosed(item.status)) }
  ].filter((group) => group.entries.length > 0);

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-bold text-gray-900 dark:text-white">Feedback</h3>
        <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">Nur du siehst diese Liste.</p>
      </div>
      {groups.map(({ title, entries }) => (
        <section key={title} aria-label={title}>
          <h4 className="mb-2 font-sans text-sm font-semibold text-gray-600 dark:text-gray-400">{title}</h4>
          <ul className="space-y-3">
            {entries.map((item) => (
              <Entry key={item.id} item={item} onChange={(next) => setItems((all) => all.map((i) => (i.id === next.id ? next : i)))} />
            ))}
          </ul>
        </section>
      ))}
      {!loading && !error && items.length === 0 && <p className="text-gray-600 dark:text-gray-400">Noch kein Feedback.</p>}
      {error && (
        <div role="alert" className="text-sm font-medium text-red-700 dark:text-red-300">
          <p>{error}</p>
          <button type="button" onClick={() => load(items[items.length - 1]?.createdAt)} className={`${soft} mt-2`}>Noch einmal versuchen</button>
        </div>
      )}
      {loading && <Loader2 aria-label="Wird geladen" className="mx-auto h-6 w-6 animate-spin text-indigo-600 dark:text-indigo-300" />}
      {more && !loading && !error && <button type="button" onClick={() => load(items[items.length - 1]?.createdAt)} className={soft}>Ältere laden</button>}
    </div>
  );
};
