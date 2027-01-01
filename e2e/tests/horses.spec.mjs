import { expect, test } from './helpers.mjs';

const phone = { viewport: { width: 390, height: 844 }, hasTouch: true };

test('Pferdeliste zeigt Pferde und Besitzer', async ({ loginAs }) => {
  const page = await loginAs('anna');
  await page.goto('/dashboard/horses');
  for (const text of ['Blitz', 'Donner', 'Reiter Ben']) await expect(page.getByText(text).first()).toBeVisible();
});

for (const [name, who, options] of [['Reiterin am Handy', 'anna', phone], ['Reiterin am Computer', 'anna', {}], ['Verwalterin am Handy', 'vera', phone]]) {
  test(`Pferd hinzufügen: ${name}`, async ({ loginAs, db, ids }) => {
    const page = await loginAs(who, options);
    await page.goto('/dashboard/horses');
    await expect(page.getByText('Blitz').first()).toBeVisible();
    await page.getByRole('button', { name: 'Pferd hinzufügen' }).click();
    await expect(page.getByText('Neues Pferd', { exact: true })).toBeVisible();
    await page.locator('#horse-form input[type=text]').first().fill('Sturmwind');
    await page.locator('button[form=horse-form]').click();
    await expect(page.getByText('Sturmwind').first()).toBeVisible();
    expect((await db.list('horses')).find((h) => h.name === 'Sturmwind').owner.id).toBe(ids[who]);
  });
}
