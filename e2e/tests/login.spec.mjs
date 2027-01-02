import { expect, test } from './helpers.mjs';

// Die App darf beim Anmelden nicht neu aufgebaut werden. Sonst gehen Eingaben und Meldungen verloren
// und die Weiterleitung nach der Anmeldung läuft manchmal ins Leere.
test('Abgelehnte Anmeldung: Meldung sichtbar, Eingabe bleibt stehen', async ({ page, db, ids }) => {
  await db.set(`users/${ids.anna}`, { approved: false, termsAccepted: true, emailVerified: true, name: 'Reiterin Anna', email: 'anna@test.de', role: 'rider' });
  await page.goto('/login');
  await page.fill('#email', 'anna@test.de');
  await page.fill('#password', 'Test1234!');
  await page.click('button[type=submit]');
  await expect(page.getByText('muss noch von einem Verwalter freigeschaltet werden')).toBeVisible();
  await expect(page.locator('#email')).toHaveValue('anna@test.de');
});
