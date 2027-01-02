import { at, BOOKING_URL, FEEDBACK_URL, expect, feedbackRoute, freeSlot, openTomorrow, test } from './helpers.mjs';

const phone = { viewport: { width: 390, height: 844 } };
const sheet = (page) => page.getByRole('dialog', { name: 'Feedback geben' });
const openFromMenu = async (page) => {
  await page.getByRole('navigation', { name: 'Hauptmenü' }).getByRole('button', { name: 'Mehr' }).click();
  await page.getByRole('button', { name: 'Feedback geben' }).click();
};

test('Feedback senden, bearbeiten und Antwort erhalten', async ({ loginAs, db }) => {
  const anna = await loginAs('anna', phone);
  await openFromMenu(anna);
  await sheet(anna).getByRole('button', { name: 'Idee' }).click();
  await expect(sheet(anna).getByRole('button', { name: 'Absenden' })).toBeDisabled();
  await sheet(anna).getByLabel('Was würde dir helfen?').fill('Wochenansicht auf dem Handy');
  await sheet(anna).getByRole('button', { name: 'Absenden' }).click();
  await expect(sheet(anna)).toContainText('Danke, ist angekommen');
  await sheet(anna).getByRole('button', { name: 'Fertig' }).click();
  await expect(sheet(anna)).toHaveCount(0);
  const [saved] = await db.list('feedback');
  expect(saved).toMatchObject({ kind: 'idea', userName: 'Reiterin Anna', page: '/dashboard', status: 'new' });
  expect(saved.device).toContain('390×844');
  expect(saved.version).not.toBe('');

  // Nach dem Absenden ist das Fenster wieder leer
  await openFromMenu(anna);
  await expect(sheet(anna).getByRole('textbox')).toHaveCount(0);

  // Reiter sehen den Posteingang nicht
  await anna.goto('/dashboard/settings?section=feedback');
  await expect(anna.getByRole('button', { name: 'Darstellung' })).toBeVisible();
  await expect(anna.getByRole('button', { name: 'Feedback', exact: true })).toHaveCount(0);

  const vera = await loginAs('vera', phone);
  await vera.goto('/dashboard/settings?section=feedback');
  const open = vera.getByRole('region', { name: 'Offen' });
  await expect(open).toContainText('Wochenansicht auf dem Handy');
  await open.getByRole('button', { name: 'In Arbeit' }).click();
  await expect(open.getByRole('button', { name: 'In Arbeit' })).toHaveCount(0);
  await open.getByRole('button', { name: 'Erledigt' }).click();
  await open.getByLabel(/Antwort an Reiterin Anna/).fill('Kommt im Februar');
  await open.getByRole('button', { name: 'Erledigt und Bescheid geben' }).click();
  await expect(vera.getByRole('region', { name: 'Abgeschlossen' })).toContainText('Deine Antwort: Kommt im Februar');

  await anna.goto('/dashboard/notifications');
  await expect(anna.getByText('Dein Feedback ist erledigt')).toBeVisible();
  await expect(anna.getByText(/Antwort: Kommt im Februar/)).toBeVisible();
});

test('Text bleibt bei Fehler und Neustart erhalten, kommt danach nur einmal an', async ({ loginAs, db }) => {
  const page = await loginAs('anna', { viewport: { width: 1280, height: 800 } });
  await page.context().route(FEEDBACK_URL, (route) => route.abort());
  await page.getByRole('button', { name: 'Feedback geben' }).click();
  await sheet(page).getByRole('button', { name: 'Sonstiges' }).click();
  await sheet(page).getByRole('textbox').fill('Schöne App');
  await sheet(page).getByRole('button', { name: 'Absenden' }).click();
  await expect(sheet(page).getByRole('alert')).toContainText('Dein Text bleibt gespeichert');
  await page.reload();
  await page.getByRole('button', { name: 'Feedback geben' }).click();
  await expect(sheet(page).getByRole('textbox')).toHaveValue('Schöne App');
  await page.context().unroute(FEEDBACK_URL);
  await page.context().route(FEEDBACK_URL, feedbackRoute);
  await sheet(page).getByRole('button', { name: 'Absenden' }).click();
  await expect(sheet(page)).toContainText('Danke, ist angekommen');
  expect(await db.list('feedback')).toHaveLength(1);
});

test('Aus einer Fehlermeldung heraus melden', async ({ loginAs, db }) => {
  const page = await loginAs('anna', phone);
  await page.context().route(BOOKING_URL, (route) => route.fulfill({ status: 500, json: { error: 'Testfehler beim Buchen' } }));
  await openTomorrow(page);
  await freeSlot(page).click();
  await page.getByRole('button', { name: 'Auswählen' }).click();
  await page.getByRole('button', { name: 'Buchung bestätigen' }).click();
  await page.getByRole('button', { name: 'Problem melden' }).click();
  await expect(sheet(page).getByRole('button', { name: 'Fehler' })).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet(page)).toContainText('Testfehler beim Buchen');
  await sheet(page).getByLabel('Was hat nicht geklappt?').fill('Buchen geht nicht');
  await sheet(page).getByRole('button', { name: 'Absenden' }).click();
  await expect(sheet(page)).toContainText('Danke, ist angekommen');
  expect((await db.list('feedback'))[0]).toMatchObject({ kind: 'bug', error: 'Testfehler beim Buchen', page: '/dashboard/bookings' });
});

test('Feedback begründet ablehnen und wieder öffnen', async ({ loginAs, db, ids }) => {
  await db.set('feedback/wunsch', {
    userId: ids.anna, userName: 'Reiterin Anna', kind: 'idea', text: 'Bitte alles in Rosa', status: 'new', reply: '',
    page: '/dashboard', device: 'iPhone', version: 'abc', error: '', createdAt: at(0, 0)
  });
  const vera = await loginAs('vera', phone);
  await vera.goto('/dashboard/settings?section=feedback');
  const open = vera.getByRole('region', { name: 'Offen' });
  await open.getByRole('button', { name: 'Ablehnen' }).click();
  await open.getByLabel(/Begründung für Reiterin Anna/).fill('Passt nicht zum Design');
  await open.getByRole('button', { name: 'Ablehnen und Bescheid geben' }).click();
  const closed = vera.getByRole('region', { name: 'Abgeschlossen' });
  await expect(closed).toContainText('Abgelehnt');
  await expect(closed).toContainText('Deine Begründung: Passt nicht zum Design');

  const anna = await loginAs('anna', phone);
  await anna.goto('/dashboard/notifications');
  await expect(anna.getByText('Dein Feedback wird nicht umgesetzt')).toBeVisible();
  await expect(anna.getByText(/Begründung: Passt nicht zum Design/)).toBeVisible();

  await closed.getByRole('button', { name: 'Wieder öffnen' }).click();
  await expect(open).toContainText('Bitte alles in Rosa');
});
