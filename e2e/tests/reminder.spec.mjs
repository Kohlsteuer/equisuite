import { Timestamp } from 'firebase/firestore';
import { at, expect, slot, test } from './helpers.mjs';

const phone = { viewport: { width: 390, height: 844 } };
const card = (page) => page.getByRole('dialog', { name: /Brauchst du d(en Platz|ie Plätze) noch/ });
const button = (page, name) => page.getByRole('button', { name, exact: true });

// Wie der Server sie anlegt (netlify/lib/reminder-core.mjs)
const reminder = (ids, bookingId = 'ben_morgen', hour = 10, days = 1) => ({
  recipientId: ids.ben, priority: 'high', createdAt: Timestamp.now(), readAt: null, pushSentAt: Timestamp.now(),
  metadata: { type: 'BOOKING_REMINDER', bookingId, facilityName: 'Reithalle', horseName: 'Donner', startTime: Timestamp.fromDate(at(days, hour)) }
});
const note = async (db, id = 'reminder_ben_morgen') => (await db.list('notifications')).find((n) => n.id === id);

test('Behalten: Buchung bleibt, Frage kommt nicht wieder', async ({ loginAs, db, ids }) => {
  await db.set('notifications/reminder_ben_morgen', reminder(ids));
  const page = await loginAs('ben', phone);
  await expect(card(page)).toContainText('Morgen, 10:00 Uhr');
  await expect(card(page)).toContainText('Donner · Reithalle');
  await expect(card(page)).not.toContainText('wartet');
  await button(page, 'Ja, ich komme').click();
  await expect(card(page).getByRole('status')).toContainText('bleibt bestehen');
  expect((await note(db)).readAt).toBeTruthy();
  expect((await db.list('bookings')).length).toBe(1);
  await expect(card(page)).toHaveCount(0, { timeout: 8000 });
  await page.reload();
  await page.waitForTimeout(1500);
  await expect(card(page)).toHaveCount(0);
});

test('Freigeben: erst nach Bestätigung storniert, Warteliste wird informiert', async ({ loginAs, db, ids }) => {
  await db.set('notifications/reminder_ben_morgen', reminder(ids));
  await db.set('waitlist/w1', { facilityId: 'f1', userId: ids.anna, horseId: 'blitz', horseName: 'Blitz', ...slot(1, 10) });
  const pushes = [];
  const page = await loginAs('ben', { ...phone, pushes });
  await expect(card(page)).toContainText('Eine Person wartet auf den Platz.');
  await button(page, 'Platz freigeben').click();
  await button(page, 'Zurück').click();
  expect((await db.list('bookings')).length).toBe(1);
  await button(page, 'Platz freigeben').click();
  await button(page, 'Ja, freigeben').click();
  await expect(card(page).getByRole('status')).toContainText('Warteliste wurde informiert');
  expect(await db.list('bookings')).toEqual([]);
  expect((await note(db)).readAt).toBeTruthy();
  const waiting = (await db.list('notifications')).filter((n) => n.metadata.type === 'WAITLIST_SLOT_AVAILABLE');
  expect(waiting.map((n) => n.recipientId)).toEqual([ids.anna]);
  await expect.poll(() => pushes.length).toBe(1);
});

test('Mehrere Buchungen: jede einzeln beantworten', async ({ loginAs, db, ids }) => {
  await db.set('bookings/b2', { facilityId: 'f1', userId: ids.ben, horseId: 'donner', status: 'confirmed', ...slot(1, 15) });
  await db.set('notifications/reminder_ben_morgen', reminder(ids));
  await db.set('notifications/reminder_b2', reminder(ids, 'b2', 15));
  const page = await loginAs('ben', phone);
  const items = card(page).getByRole('listitem');
  await expect(items).toHaveCount(2);
  await items.nth(0).getByRole('button', { name: 'Ja, ich komme' }).click();
  await items.nth(1).getByRole('button', { name: 'Platz freigeben' }).click();
  await items.nth(1).getByRole('button', { name: 'Ja, freigeben' }).click();
  await expect(card(page).getByRole('status')).toHaveCount(2);
  expect((await db.list('bookings')).map((b) => b.id)).toEqual(['ben_morgen']);
});

test('Neue Frage erscheint bei offener App, "Später" stellt sie zurück', async ({ loginAs, db, ids }) => {
  const page = await loginAs('ben', phone);
  await page.waitForTimeout(1000);
  await expect(card(page)).toHaveCount(0);
  await db.set('notifications/reminder_ben_morgen', reminder(ids));
  await expect(card(page)).toBeVisible();
  await button(page, 'Später entscheiden').click();
  await expect(card(page)).toHaveCount(0);
  expect((await note(db)).readAt).toBeNull();
  await page.reload();
  await expect(card(page)).toBeVisible();
});

test('Keine Frage zu vergangenen oder schon stornierten Buchungen', async ({ loginAs, db, ids }) => {
  await db.set('bookings/alt', { facilityId: 'f1', userId: ids.ben, horseId: 'donner', status: 'confirmed', ...slot(-1, 10) });
  await db.set('notifications/reminder_alt', reminder(ids, 'alt', 10, -1));
  await db.set('notifications/reminder_weg', reminder(ids, 'weg'));
  const page = await loginAs('ben', phone);
  await expect.poll(async () => (await db.list('notifications')).every((n) => n.readAt)).toBe(true);
  await expect(card(page)).toHaveCount(0);
});

test('Einführung: einmal pro Nutzer, danach die Frage nach Push', async ({ loginAs, db, ids }) => {
  await db.set(`users/${ids.anna}`, { approved: true, termsAccepted: true, emailVerified: true, name: 'Reiterin Anna', email: 'anna@test.de', role: 'rider' });
  const page = await loginAs('anna', {
    ...phone,
    init: [() => {
      localStorage.getItem('x') || localStorage.setItem('pushPromptSnoozedUntil', String(Date.now() + 1e9));
      localStorage.setItem('x', '1');
      Object.defineProperty(Notification, 'permission', { get: () => 'default' });
    }]
  });
  const intro = card(page);
  await expect(intro).toContainText('Neu in Equisuite');
  await expect(intro).toContainText('Jederzeit abschaltbar');
  await button(page, 'Eingeschaltet lassen (empfohlen)').click();
  await expect(intro).toHaveCount(0);
  await expect(page.getByRole('dialog', { name: 'Benachrichtigungen einschalten?' })).toBeVisible();
  expect((await db.list('users')).find((u) => u.id === ids.anna).bookingReminders).toBe(true);
  await page.reload();
  await page.waitForTimeout(1500);
  await expect(intro).toHaveCount(0);
});

test('Abschalten in der Einführung und wieder einschalten in den Einstellungen', async ({ loginAs, db, ids }) => {
  await db.set(`users/${ids.anna}`, { approved: true, termsAccepted: true, emailVerified: true, name: 'Reiterin Anna', email: 'anna@test.de', role: 'rider' });
  const choice = async () => (await db.list('users')).find((u) => u.id === ids.anna).bookingReminders;
  const page = await loginAs('anna', phone);
  await button(page, 'Ausschalten').click();
  await expect(card(page)).toHaveCount(0);
  expect(await choice()).toBe(false);
  await page.goto('/dashboard/settings?section=notifications');
  const toggle = page.getByRole('switch', { name: /Brauchst du den Platz noch/ });
  await expect(toggle).toBeEnabled();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  expect(await choice()).toBe(true);
});
