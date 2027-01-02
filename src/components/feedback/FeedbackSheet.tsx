import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCircle, Loader2, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { closeFeedback as close, sendFeedback, useFeedbackSheet, type FeedbackKind } from '../../lib/feedback';
import { KINDS } from './kinds';

interface Draft {
  uid?: string;
  /** Bleibt bei einem erneuten Versuch gleich, damit nichts doppelt ankommt */
  id: string;
  kind: FeedbackKind | null;
  text: string;
}

const DRAFT_KEY = 'feedbackDraft';

const loadDraft = (uid?: string): Draft => {
  try {
    const draft = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    if (draft && draft.uid === uid) return draft;
  } catch { /* unlesbar: neu beginnen */ }
  return { uid, id: crypto.randomUUID(), kind: null, text: '' };
};

export const FeedbackSheet = () => {
  const { user } = useAuth();
  const { error: reportedError } = useFeedbackSheet();
  const [draft, setDraft] = useState<Draft>(() => {
    const saved = loadDraft(user?.uid);
    return reportedError ? { ...saved, kind: 'bug' } : saved;
  });
  const [state, setState] = useState<'edit' | 'sending' | 'sent'>('edit');
  const [error, setError] = useState('');
  const textarea = useRef<HTMLTextAreaElement>(null);
  const { kind, text } = draft;

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Nach der Auswahl direkt losschreiben
  useEffect(() => { if (kind) textarea.current?.focus(); }, [kind]);

  const change = (next: Partial<Draft>) => {
    const updated = { ...draft, ...next };
    setDraft(updated);
    localStorage.setItem(DRAFT_KEY, JSON.stringify(updated));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!kind || state === 'sending') return;
    setState('sending');
    setError('');
    try {
      await sendFeedback({ id: draft.id, kind, text, error: reportedError });
      localStorage.removeItem(DRAFT_KEY);
      setState('sent');
    } catch (e) {
      setError(`${(e as Error).message} Dein Text bleibt gespeichert.`);
      setState('edit');
    }
  };

  return (
    <div className="fixed inset-0 z-[100000] flex items-end justify-center bg-gray-950/60 sm:items-center sm:p-4" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Feedback geben"
        onClick={(event) => event.stopPropagation()}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 pb-8 dark:bg-gray-800 sm:rounded-2xl sm:pb-5"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-gray-900 dark:text-white">{state === 'sent' ? 'Danke, ist angekommen' : 'Feedback zur App'}</h2>
          <button type="button" onClick={close} aria-label="Fenster schließen" className="-mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-gray-500 active:bg-gray-100 dark:text-gray-400 dark:active:bg-gray-700">
            <X className="h-6 w-6" />
          </button>
        </div>

        {state === 'sent' ? (
          <div role="status" className="mt-2">
            <p className="flex items-start gap-3 text-gray-700 dark:text-gray-300">
              <CheckCircle className="h-6 w-6 shrink-0 text-indigo-600 dark:text-indigo-400" />
              Du bekommst eine Nachricht, sobald darüber entschieden ist.
            </p>
            <button type="button" autoFocus onClick={close} className="mt-5 min-h-[48px] w-full rounded-md bg-indigo-600 font-semibold text-white transition active:scale-[0.98] active:bg-indigo-800 dark:bg-indigo-500">Fertig</button>
          </div>
        ) : (
          <form onSubmit={submit} className="mt-3 space-y-4">
            <div role="group" aria-label="Art des Feedbacks" className="grid grid-cols-3 gap-2">
              {Object.entries(KINDS).map(([id, { label, icon: Icon }]) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={kind === id}
                  onClick={() => change({ kind: id as FeedbackKind })}
                  className={`flex min-h-[84px] flex-col items-center justify-center gap-2 rounded-lg text-sm font-semibold transition active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-gray-800 ${kind === id
                    ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                    : 'bg-indigo-100 text-indigo-700 active:bg-indigo-200 dark:bg-indigo-900 dark:text-indigo-100 dark:active:bg-indigo-800'}`}
                >
                  <Icon className="h-6 w-6" />
                  {label}
                </button>
              ))}
            </div>

            {kind && (
              <>
                {reportedError && (
                  <p className="rounded-md bg-gray-100 p-3 text-sm text-gray-700 dark:bg-gray-700 dark:text-gray-200">Fehlermeldung: {reportedError}</p>
                )}
                <label className="block">
                  <span className="font-semibold text-gray-900 dark:text-white">{KINDS[kind].question}</span>
                  <textarea
                    ref={textarea}
                    value={text}
                    onChange={(event) => change({ text: event.target.value })}
                    rows={4}
                    maxLength={2000}
                    className="mt-2 w-full rounded-md border border-gray-300 bg-white p-3 text-base text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-700 dark:text-white"
                  />
                </label>
                {error && <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-300">{error}</p>}
                <button
                  type="submit"
                  disabled={text.trim().length < 3 || state === 'sending'}
                  className="inline-flex min-h-[48px] w-full items-center justify-center rounded-md bg-indigo-600 font-semibold text-white transition active:scale-[0.98] active:bg-indigo-800 disabled:opacity-50 dark:bg-indigo-500"
                >
                  {state === 'sending' && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
                  {state === 'sending' ? 'Wird gesendet' : 'Absenden'}
                </button>
                <p className="text-sm text-gray-600 dark:text-gray-400">Mitgeschickt werden dein Name, die geöffnete Seite, dein Gerät und die App-Version.</p>
              </>
            )}
          </form>
        )}
      </div>
    </div>
  );
};
