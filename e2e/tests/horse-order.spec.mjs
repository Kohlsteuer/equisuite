import { expect, openTomorrow, slot, test } from './helpers.mjs';
import { Timestamp } from 'firebase/firestore';

const DAY = 24 * 60 * 60 * 1000;

const addHorses = async (db, ids) => {
  const other = { id: ids.ben, email: 'ben@test.de' };
  const vera = { id: ids.vera, email: 'vera@test.de' };
  await db.set('horses/zora', { name: 'Zora', owner: vera, coRiders: {} });
  await db.set('horses/momo', { name: 'Momo', owner: other, coRiders: { [ids.vera]: { status: 'approved' } } });
  await db.set('horses/angefragt', { name: 'Xaver', owner: other, coRiders: { [ids.vera]: { status: 'pending' } } });
  await db.set('horses/alt', { name: 'Alba', owner: other });
  await db.set('horses/neu', { name: 'Yuma', owner: other });
  await db.set('horses/frueher', { name: 'Caro', owner: other });
  await db.set('horses/aerger', { name: 'Ärger', owner: other });
  const booked = (horseId, days, hour, createdDaysAgo) => ({
    facilityId: 'f2', userId: ids.vera, horseId, status: 'confirmed', ...slot(days, hour),
    createdAt: Timestamp.fromMillis(Date.now() - createdDaysAgo * DAY)
  });
  await db.set('bookings/v1', booked('alt', 5, 9, 9));
  await db.set('bookings/v2', booked('neu', -3, 9, 4));
  await db.set('bookings/v3', booked('alt', -10, 9, 12));
  await db.set('bookings/v4', booked('zora', 4, 9, 1)); // eigenes Pferd bleibt in Gruppe 2
  await db.set('bookings/v5', booked('frueher', -40, 9, 41)); // älter als 30 Tage
};

/** Liste im Buchungsfenster als Text: Überschriften mit "#", Pferde mit Namen */
const list = (page) => page.evaluate(() => {
  const search = document.querySelector('input[placeholder="Pferd oder Besitzer suchen..."]');
  return [...search.closest('div').nextElementSibling.children].map((el) =>
    (el.tagName === 'H4' ? `#${el.textContent}` : el.querySelector('span').textContent));
});

/** Zählt Abfragen nach eigenen Buchungen */
const countQueries = (page) => {
  const seen = { count: 0 };
  page.on('request', (r) => {
    const body = decodeURIComponent((r.postData() || '').replace(/\+/g, ' '));
    if (body.includes('addTarget') && body.includes('"bookings"') && body.includes('"userId"')) seen.count++;
  });
  return seen;
};

const openFree = async (page, n = 0) => {
  await page.getByText('Verfügbar').nth(n).click();
  await expect(page.getByText('Buchungsübersicht')).toBeVisible();
};
const closeDialog = (page) => page.getByRole('alertdialog').getByRole('button', { name: 'Schließen' }).click();
const pick = (page, name) => page.locator('div.rounded-md', { has: page.locator(`span:text-is("${name}")`) })
  .getByRole('button', { name: 'Auswählen' }).click();

const START = [
  '#Eigene und Reitbeteiligungen', 'Momo', 'Zora',
  '#Zuletzt von dir gebucht', 'Yuma', 'Alba',
  '#Alle weiteren Pferde', 'Ärger', 'Blitz', 'Caro', 'Donner', 'Xaver'
];

test('Verwalterin: Pferde in Gruppen, gebuchtes Pferd rückt sofort nach oben', async ({ loginAs, db, ids }) => {
  await addHorses(db, ids);
  const page = await loginAs('vera');
  const queries = countQueries(page);
  await openTomorrow(page);
  expect(queries.count).toBe(0); // erst beim Öffnen des Fensters
  await openFree(page);
  await expect.poll(() => list(page)).toEqual(START);

  await pick(page, 'Donner');
  await page.click('button:has-text("Buchung bestätigen")');
  await expect(page.getByRole('alertdialog')).toContainText('Buchung erfolgreich erstellt');
  await closeDialog(page);
  await expect.poll(() => list(page)).toEqual([
    '#Gerade gebucht', 'Donner',
    ...START.filter((x) => x !== 'Donner')
  ]);

  // Nächste Buchung: eigenes Pferd nach oben, Donner wandert an die Spitze der selbst gebuchten
  await page.getByRole('button', { name: 'Abbrechen' }).click();
  await openFree(page, 1);
  await pick(page, 'Zora');
  await page.click('button:has-text("Buchung bestätigen")');
  await closeDialog(page);
  const afterSecond = [
    '#Gerade gebucht', 'Zora', '#Eigene und Reitbeteiligungen', 'Momo',
    '#Zuletzt von dir gebucht', 'Donner', 'Yuma', 'Alba',
    '#Alle weiteren Pferde', 'Ärger', 'Blitz', 'Caro', 'Xaver'
  ];
  await expect.poll(() => list(page)).toEqual(afterSecond);

  // Stornieren: zurück in die eigene Gruppe
  await page.getByRole('button', { name: 'Stornieren' }).first().click();
  await expect(page.getByRole('alertdialog')).toContainText('storniert');
  await closeDialog(page);
  await expect.poll(() => list(page)).toEqual([
    '#Eigene und Reitbeteiligungen', 'Momo', 'Zora', ...afterSecond.slice(4)
  ]);
  expect(queries.count).toBe(1);
});

test('Verwalterin: Suche behält die Gruppen', async ({ loginAs, db, ids }) => {
  await addHorses(db, ids);
  const page = await loginAs('vera');
  await openTomorrow(page);
  await openFree(page);
  await expect.poll(() => list(page)).toEqual(START);
  await page.getByPlaceholder('Pferd oder Besitzer suchen...').fill('m');
  await page.getByPlaceholder('Pferd oder Besitzer suchen...').fill('ma');
  await expect.poll(() => list(page)).toEqual(['#Zuletzt von dir gebucht', 'Yuma']);
});

test('Reiter: Liste unverändert, keine zusätzliche Abfrage', async ({ loginAs, db, ids }) => {
  await addHorses(db, ids);
  const page = await loginAs('ben');
  const queries = countQueries(page);
  await openTomorrow(page);
  await openFree(page);
  // Reihenfolge wie bisher: nach Dokument-ID, ohne Überschriften
  const before = ['Ärger', 'Alba', 'Xaver', 'Donner', 'Caro', 'Momo', 'Yuma'];
  await expect.poll(() => list(page)).toEqual(before);
  await pick(page, 'Yuma');
  await page.click('button:has-text("Buchung bestätigen")');
  await closeDialog(page);
  await expect.poll(() => list(page)).toEqual(before);
  expect(queries.count).toBe(0);
});
