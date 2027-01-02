import { useCallback, useEffect, useRef, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { useFeatureFlags } from '../../contexts/FeatureFlagsContext';
import { OpenReminder, loadReminder, loadReminderChoice, markAnswered } from '../../lib/bookingReminders';
import { BookingReminderCard } from './BookingReminderCard';
import { BookingReminderIntro } from './BookingReminderIntro';
import { PushPrompt } from './PushPrompt';

/**
 * Karten, die sich beim Öffnen der App melden, immer nur eine zur Zeit:
 * offene Nachfrage zu Buchungen, dann die Einführung dazu, dann die Frage nach Push.
 */
export const StartCards = () => {
  const { user, needsTermsAcceptance } = useAuth();
  const { features } = useFeatureFlags();
  const [reminders, setReminders] = useState<OpenReminder[] | null>(null);
  const [showIntro, setShowIntro] = useState<boolean | null>(null);
  const uid = needsTermsAcceptance ? undefined : user?.uid;
  const active = features.notifications && features.bookingSystem;

  useEffect(() => {
    setReminders(null);
    setShowIntro(null);
    setCard([]);
    seen.current.clear();
    if (!uid || !active) return;
    let current = true;
    let run = 0;

    loadReminderChoice(uid).then((choice) => current && setShowIntro(choice === undefined));

    // Nur die Nachfragen haben readAt von Anfang an (null), andere Benachrichtigungen werden hier nicht gelesen
    const unsubscribe = onSnapshot(
      query(collection(db, 'notifications'), where('recipientId', '==', uid), where('readAt', '==', null)),
      async (snapshot) => {
        const thisRun = ++run;
        const docs = snapshot.docs.filter((d) => d.data().metadata?.type === 'BOOKING_REMINDER');
        const loaded = await Promise.all(docs.map((d) => loadReminder(uid, d.id, d.data().metadata).catch(() => undefined)));
        // Vorbei oder schon storniert: erledigt
        loaded.forEach((r, i) => { if (r === null) markAnswered(docs[i].id).catch(() => undefined); });
        if (!current || thisRun !== run) return;
        setReminders(loaded.filter((r): r is OpenReminder => !!r).sort((a, b) => a.start.getTime() - b.start.getTime()));
      },
      (error) => {
        console.warn('Nachfragen nicht geladen:', error.message);
        if (current) setReminders([]);
      }
    );
    return () => { current = false; unsubscribe(); };
  }, [uid, active]);

  // Die Karte behält beantwortete Nachfragen, bis sie geschlossen wird. Neue kommen dazu, auch bei offener App.
  const [card, setCard] = useState<OpenReminder[]>([]);
  const seen = useRef(new Set<string>());
  useEffect(() => {
    const fresh = (reminders ?? []).filter((r) => !seen.current.has(r.id));
    fresh.forEach((r) => seen.current.add(r.id));
    if (fresh.length > 0) setCard((items) => [...items, ...fresh]);
  }, [reminders]);
  const closeCard = useCallback(() => setCard([]), []);

  if (!uid) return null;
  if (!active) return <PushPrompt />;
  if (reminders === null || showIntro === null) return null;
  if (card.length > 0) return <BookingReminderCard uid={uid} items={card} openIds={reminders.map((r) => r.id)} onClose={closeCard} />;
  if (showIntro) return <BookingReminderIntro uid={uid} onDone={() => setShowIntro(false)} />;
  return <PushPrompt />;
};
