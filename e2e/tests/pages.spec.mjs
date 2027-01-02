import { at, expect, slot, test } from './helpers.mjs';

const phone = { viewport: { width: 390, height: 844 } };
const horse = async (db, name) => (await db.list('horses')).find((h) => h.name === name);

test('Fellfarbe: freiwillig beim Anlegen, später änderbar, im Buchungsfenster sichtbar', async ({ loginAs, db, ids }) => {
  await db.set('horses/blitz', { name: 'Blitz', breed: 'Friese', gender: 'gelding', owner: { id: ids.anna, email: 'anna@test.de' }, coRiders: {} });
  const page = await loginAs('anna', phone);
  await page.goto('/dashboard/horses');
  const mine = page.getByRole('region', { name: 'Dein Pferd' });
  await expect(mine).toContainText('Blitz');
  await expect(page.getByRole('region', { name: 'Im Stall' })).toContainText('gehört Reiter Ben');

  const save = () => page.locator('button[form=horse-form]').click();
  const before = await horse(db, 'Blitz');
  await page.getByTitle('Pferd bearbeiten').click();
  await save();
  await expect(page.locator('#horse-form')).toHaveCount(0);
  await expect.poll(async () => (await horse(db, 'Blitz')).notes).toBe(''); // gespeichert
  expect(await horse(db, 'Blitz')).not.toHaveProperty('color'); // ohne Auswahl kein neues Feld
  expect((await horse(db, 'Blitz')).owner.id).toBe(before.owner.id);

  await page.getByTitle('Pferd bearbeiten').click();
  await page.getByRole('button', { name: 'Fuchs' }).click();
  await save();
  await expect(mine).toContainText('Fuchs');
  await expect(mine.locator('[data-coat="Fuchs"]')).toBeVisible();
  expect((await horse(db, 'Blitz')).color).toBe('Fuchs');

  await page.goto('/dashboard/bookings');
  await page.getByText('Reithalle').first().click();
  await page.click('button[title="Nächster Tag"]');
  await page.getByRole('button', { name: /^09:00 Uhr, Frei/ }).click();
  await expect(page.locator('[data-coat="Fuchs"]')).toBeVisible();
});

test('Startseite: nächste Buchung führt zum richtigen Tag im Kalender', async ({ loginAs, db, ids }) => {
  await db.set('bookings/spaeter', { facilityId: 'f1', userId: ids.ben, horseId: 'donner', status: 'confirmed', ...slot(5, 9) });
  await db.set('bookings/vorbei', { facilityId: 'f1', userId: ids.ben, horseId: 'donner', status: 'confirmed', ...slot(-1, 9) });
  const page = await loginAs('ben', phone);
  const next = page.getByRole('region', { name: 'Deine nächste Buchung' });
  await expect(next).toContainText('Morgen, 10:00');
  await expect(next).toContainText('Reithalle mit Donner');
  await next.getByRole('link', { name: 'Im Kalender ansehen' }).click();
  const tomorrow = at(1, 12).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  await expect(page.getByRole('button', { name: tomorrow, pressed: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^10:00 Uhr, Donner, deine Buchung/ })).toBeVisible();
});

test('Startseite: freie Plätze von heute, gezählt statt alle Buchungen zu laden', async ({ loginAs, db, ids }) => {
  await db.set('facilities/f1', {
    name: 'Reithalle', type: 'indoor', description: '', status: 'available', capacity: 2, blockedTimes: [],
    openingHours: Array.from({ length: 7 }, () => ({ closed: false, start: '00:00', end: '24:00' })),
    bookingSettings: { defaultDuration: 60, minBookingNotice: 30, maxAdvanceBooking: 14, maxBookingsPerDay: 3, maxBookingDuration: 120, autoConfirm: true }
  });
  await db.set('facilities/f2', { name: 'Außenplatz', status: 'available', capacity: 1, openingHours: Array.from({ length: 7 }, () => ({ closed: true, start: '', end: '' })), bookingSettings: { defaultDuration: 60, minBookingNotice: 30 } });
  const open = Array.from({ length: 24 }, (_, hour) => hour).filter((hour) => at(0, hour) - Date.now() >= 30 * 60_000);
  const last = open.at(-1);
  if (last !== undefined) await db.set('bookings/heute', { facilityId: 'f1', userId: ids.ben, horseId: 'donner', status: 'confirmed', ...slot(0, last) });

  const page = await loginAs('anna', phone);
  const today = page.getByRole('region', { name: 'Heute noch frei' });
  await expect(today).toContainText(last === undefined ? 'Für heute vorbei' : `${open.length * 2 - 1} von ${open.length * 2} Plätzen`);
  await expect(today).toContainText('Geschlossen');
  await expect(page.getByRole('region', { name: 'Deine nächste Buchung' })).toContainText('Du hast gerade keine Buchung.');
  await today.getByRole('link', { name: /Reithalle/ }).click();
  await expect(page.getByRole('heading', { name: 'Reithalle' })).toBeVisible();
});

test('Pferd anlegen mit Rasse und Fellfarbe', async ({ loginAs, db }) => {
  const page = await loginAs('anna', phone);
  await page.goto('/dashboard/horses');
  await page.getByRole('button', { name: 'Pferd hinzufügen' }).click();
  await page.locator('#horse-form input[type=text]').first().fill('Sturmwind');
  await page.getByRole('combobox').first().click();
  await page.getByRole('option', { name: 'Friese' }).click();
  await page.getByRole('button', { name: 'Rappe' }).click();
  await page.locator('button[form=horse-form]').click();
  await expect(page.getByText('Rappe, Friese')).toBeVisible();
  expect(await horse(db, 'Sturmwind')).toMatchObject({ breed: 'Friese', color: 'Rappe' });
});
