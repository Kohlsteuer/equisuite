import { BOOKING_URL, at, expect, freeSlot, openTomorrow, slot, test } from './helpers.mjs';

test('Kalender zeigt Buchungen in Tages- und Wochenansicht mit Namen', async ({ loginAs, db, ids }) => {
  await db.set('bookings/anna_bald', { facilityId: 'f1', userId: ids.anna, horseId: 'blitz', status: 'confirmed', ...slot(3, 9) });
  const page = await loginAs('anna');
  await openTomorrow(page);
  await expect(page.getByText(/Reiter Ben/).first()).toBeVisible();
  await expect(page.getByText(/Donner/).first()).toBeVisible();
  await expect(page.getByText(/Unbekannte/)).toHaveCount(0);

  await page.getByRole('button', { name: 'Woche', exact: true }).click();
  // Die Wochenansicht zeigt die Belegung: Ben morgen, Anna in drei Tagen
  await expect(page.getByRole('button', { name: /10:00 Uhr, Donner, Reiter Ben, Belegt/ })).toHaveCount(1);
  await expect(page.getByRole('button', { name: /09:00 Uhr, Blitz, deine Buchung, Belegt/ })).toHaveCount(1);
});

test('Freien Platz buchen', async ({ loginAs, db, ids }) => {
  const page = await loginAs('anna');
  await openTomorrow(page);
  await freeSlot(page).click();
  await page.click('button:has-text("Auswählen")');
  await page.click('button:has-text("Buchung bestätigen")');
  await expect(page.getByText('Buchung erfolgreich erstellt').first()).toBeVisible();
  expect((await db.list('bookings')).filter((b) => b.userId === ids.anna)).toHaveLength(1);
});

test('Belegter Platz: Warteliste ja, fremde Buchung stornieren nein', async ({ loginAs, db, ids }) => {
  const page = await loginAs('anna');
  await openTomorrow(page);
  await page.getByRole('button', { name: /^10:00 Uhr, Donner/ }).click();
  await expect(page.getByText('Buchungsübersicht')).toBeVisible();
  await expect(page.locator('button[title="Buchung stornieren"]')).toHaveCount(0);
  await page.click('button:has-text("Auswählen")');
  await page.click('button:has-text("Auf Warteliste setzen")');
  await expect.poll(async () => (await db.list('waitlist')).map((w) => w.userId)).toEqual([ids.anna]);
});

test('Stornierung informiert Wartende, die dann selbst buchen', async ({ loginAs, db, ids }) => {
  await db.set('waitlist/anna', { facilityId: 'f1', userId: ids.anna, horseId: 'blitz', status: 'pending', ...slot(1, 10) });
  await db.set('waitlist/andere_zeit', { facilityId: 'f1', userId: ids.vera, horseId: 'blitz', status: 'pending', ...slot(1, 8) });

  const pushes = [];
  const ben = await loginAs('ben', { pushes });
  await openTomorrow(ben);
  await ben.getByRole('button', { name: /^10:00 Uhr, Donner/ }).click();
  await expect(ben.getByText('Buchungsübersicht')).toBeVisible();
  await ben.locator('button[title="Buchung stornieren"]').last().click();
  await expect(ben.getByText(/Warteliste wurde informiert/).first()).toBeVisible();

  const notes = await db.list('notifications');
  const recipients = (type) => notes.filter((n) => n.metadata.type === type).map((n) => n.recipientId);
  expect(recipients('WAITLIST_SLOT_AVAILABLE')).toEqual([ids.anna]);
  expect(recipients('BOOKING_CANCELLED')).toEqual([ids.ben]);
  await expect.poll(() => pushes.map((p) => p.notificationId).sort()).toEqual(notes.map((n) => n.id).sort());
  expect(await db.list('bookings')).toHaveLength(0);

  const anna = await loginAs('anna');
  await anna.goto('/dashboard/notifications');
  await expect(anna.getByText('Platz frei geworden')).toBeVisible();
  await anna.locator('button:text-is("Löschen")').first().click();
  await expect(anna.getByText('Platz frei geworden')).toHaveCount(0);

  await openTomorrow(anna);
  await anna.getByRole('button', { name: '10:00 Uhr, Frei, Du wartest' }).click();
  await anna.locator('button:has-text("Auswählen")').first().click();
  await anna.click('button:has-text("Buchung bestätigen")');
  await expect.poll(async () => (await db.list('waitlist')).map((w) => w.id)).toEqual(['andere_zeit']);
  const booked = await db.list('bookings');
  expect(booked.map((b) => [b.userId, b.startTime.toMillis()])).toEqual([[ids.anna, at(1, 10).getTime()]]);
});

const chooseFreeSlot = async (page) => {
  await openTomorrow(page);
  await freeSlot(page).click();
  await page.click('button:has-text("Auswählen")');
};

test('Zwei Reiter buchen gleichzeitig denselben Platz: nur einer bekommt ihn', async ({ loginAs, db }) => {
  const pages = [await loginAs('anna'), await loginAs('ben')];
  for (const page of pages) {
    await chooseFreeSlot(page);
    // Anfragen gemeinsam loslassen, damit beide den Platz noch als frei sehen
    await page.evaluate(() => {
      const real = window.fetch;
      window.fetch = (url, options) => (String(url).includes('create-booking')
        ? new Promise((go) => { window.release = go; }).then(() => real(url, options)) : real(url, options));
    });
    await page.click('button:has-text("Buchung bestätigen")');
    await expect(page.getByRole('button', { name: 'Wird gebucht…' })).toBeDisabled();
  }
  await Promise.all(pages.map((page) => page.evaluate(() => window.release())));
  const message = (page) => page.getByText(/Buchung erfolgreich erstellt|Dieser Platz ist gerade vergeben/).first();
  await Promise.all(pages.map((page) => expect(message(page)).toBeVisible()));
  const texts = await Promise.all(pages.map((page) => message(page).textContent()));
  expect(texts.sort()).toEqual([expect.stringContaining('Buchung erfolgreich'), expect.stringContaining('vergeben')]);
  expect(await db.list('bookings')).toHaveLength(2); // Bens vorhandene und die eine neue
});

test('Buchungsdienst nicht erreichbar: klare Meldung, neuer Versuch möglich', async ({ loginAs, db, ids }) => {
  const page = await loginAs('anna');
  await chooseFreeSlot(page);
  const down = (route) => route.abort();
  await page.route(BOOKING_URL, down);
  await page.click('button:has-text("Buchung bestätigen")');
  const dialog = page.getByRole('alertdialog', { name: 'Fehler' });
  await expect(dialog).toContainText('Keine Verbindung zum Server');
  expect((await db.list('bookings')).filter((b) => b.userId === ids.anna)).toHaveLength(0);
  // Die Meldung liegt über dem Buchungsfenster, das Pferd bleibt ausgewählt
  await dialog.getByRole('button', { name: 'Schließen' }).click();
  await page.unroute(BOOKING_URL, down);
  await page.click('button:has-text("Buchung bestätigen")');
  await expect(page.getByRole('alertdialog', { name: 'Erfolg' })).toContainText('Buchung erfolgreich erstellt');
});

test('Verwalterin bucht für ein fremdes Pferd, Besitzerin wird informiert', async ({ loginAs, db, ids }) => {
  const page = await loginAs('vera');
  await openTomorrow(page);
  await freeSlot(page).click();
  await page.locator('button:has-text("Auswählen")').first().click();
  await page.click('button:has-text("Buchung bestätigen")');
  await expect(page.getByText('Buchung erfolgreich erstellt').first()).toBeVisible();
  const booking = (await db.list('bookings')).find((b) => b.userId === ids.vera);
  const notes = (await db.list('notifications')).filter((n) => n.metadata.type === 'BOOKING_CREATED');
  expect(notes.map((n) => [n.recipientId, n.metadata.bookingId])).toEqual([[booking.horseId === 'blitz' ? ids.anna : ids.ben, booking.id]]);
});

test('Kalender: Woche zum Antippen, eigene Buchung, Warteliste und Sperrzeit erkennbar', async ({ loginAs, db, ids }) => {
  const time = (days, hour) => slot(days, hour).startTime;
  await db.set('facilities/f1', {
    name: 'Reithalle', type: 'indoor', description: '', status: 'available', capacity: 2,
    blockedTimes: [{ start: time(1, 15), end: time(1, 16), reason: 'Reitstunde' }],
    openingHours: Array.from({ length: 7 }, () => ({ closed: false, start: '06:00', end: '22:00' })),
    bookingSettings: { defaultDuration: 60, minBookingNotice: 30, maxAdvanceBooking: 14, maxBookingsPerDay: 3, maxBookingDuration: 120, autoConfirm: true }
  });
  await db.set('bookings/a', { facilityId: 'f1', userId: ids.anna, horseId: 'blitz', status: 'confirmed', ...slot(1, 12) });
  await db.set('bookings/b', { facilityId: 'f1', userId: ids.ben, horseId: 'donner', status: 'confirmed', ...slot(1, 12) });
  await db.set('waitlist/w', { facilityId: 'f1', userId: ids.vera, horseId: 'blitz', status: 'pending', ...slot(1, 12) });

  const page = await loginAs('anna', { viewport: { width: 390, height: 844 } });
  await openTomorrow(page);
  const at12 = page.getByRole('button', { name: /^12:00 Uhr/ });
  await expect(at12).toHaveAccessibleName(/Blitz, deine Buchung/);
  await expect(at12).toHaveAccessibleName(/Donner, Reiter Ben, Belegt, 1 wartet$/);
  await expect(page.getByRole('button', { name: /^10:00 Uhr, Donner/ })).toContainText('Noch 1 frei');
  await page.getByRole('button', { name: '15:00 Uhr, Gesperrt: Reitstunde' }).click();
  await expect(page.getByText('Sperrzeit Details')).toBeVisible();
  await page.getByRole('button', { name: 'Schließen', exact: true }).click();

  const tomorrow = at(1, 12).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
  await expect(page.getByRole('button', { name: tomorrow, pressed: true })).toBeVisible();
  await page.getByRole('button', { name: 'Heute', exact: true }).click();
  await expect(page.locator('[aria-current="date"][aria-pressed="true"]')).toBeVisible();

  await page.getByTitle('Datum auswählen').click();
  await page.locator(`.react-datepicker__day--0${String(at(1, 12).getDate()).padStart(2, '0')}:not(.react-datepicker__day--outside-month)`).first().waitFor();
  await page.keyboard.press('Escape');

  // Außerhalb des Buchungsfensters ist für Reiter nichts anzutippen
  for (let i = 0; i < 16; i++) await page.click('button[title="Nächster Tag"]');
  await expect(page.getByRole('button', { name: /^10:00 Uhr, Max. 14 Tage im Voraus/ })).toBeDisabled();
});

test('Tageswechsel: sofortiges Antippen trifft den neuen Tag', async ({ loginAs }) => {
  const page = await loginAs('vera');
  await openTomorrow(page);
  // Beides im selben Moment, schneller als jede Animation
  await page.evaluate(async () => {
    document.querySelector('button[title="Nächster Tag"]').click();
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    document.querySelector('button[aria-label^="10:00 Uhr"]').click();
  });
  const day = at(2, 12).toLocaleDateString('de-DE', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  await expect(page.getByText('Buchungsübersicht')).toBeVisible();
  await expect(page.getByText(day)).toBeVisible();
});
