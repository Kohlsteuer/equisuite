import { expect, test } from './helpers.mjs';

const phone = { viewport: { width: 390, height: 844 } };

test('Handy: untere Navigation, "Mehr" mit Design und Abmelden', async ({ loginAs }) => {
  const page = await loginAs('vera', phone);
  const nav = page.getByRole('navigation', { name: 'Hauptmenü' });
  for (const [name, url] of [['Kalender', 'bookings'], ['Pferde', 'horses'], ['Meldungen', 'notifications']]) {
    await nav.getByRole('link', { name }).click();
    await expect(page).toHaveURL(new RegExp(`/dashboard/${url}`));
    await expect(nav.getByRole('link', { name })).toHaveAttribute('aria-current', 'page');
  }
  const more = page.getByRole('dialog', { name: 'Mehr' });
  await nav.getByRole('button', { name: 'Mehr' }).click();
  await expect(more).toContainText('Verwalterin Vera');
  await more.getByRole('link', { name: 'Mitglieder' }).click();
  await expect(more).toHaveCount(0);
  await expect(page).toHaveURL(/members/);

  await nav.getByRole('button', { name: 'Mehr' }).click();
  await more.getByRole('button', { name: 'Dunkles Design' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await more.getByRole('button', { name: 'Abmelden' }).click();
  await expect(page.getByRole('button', { name: 'Anmelden' })).toBeVisible();
});

test('Handy: nichts ragt seitlich heraus, Fußzeile liegt über der Navigation', async ({ loginAs }) => {
  const page = await loginAs('vera', { viewport: { width: 360, height: 740 } });
  for (const path of ['', '/bookings', '/horses', '/members', '/facilities', '/notifications', '/settings']) {
    await page.goto(`/dashboard${path}`);
    await page.getByRole('navigation', { name: 'Hauptmenü' }).waitFor();
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
  }
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  const legal = await page.getByRole('link', { name: 'Impressum' }).boundingBox();
  const nav = await page.getByRole('navigation', { name: 'Hauptmenü' }).boundingBox();
  expect(legal.y + legal.height).toBeLessThan(nav.y);
});

test('Rechner: Seitenleiste statt unterer Navigation', async ({ loginAs }) => {
  const page = await loginAs('anna', { viewport: { width: 1280, height: 800 } });
  await expect(page.getByRole('button', { name: 'Mehr' })).toBeHidden();
  await page.getByRole('link', { name: 'Einstellungen' }).click();
  await expect(page).toHaveURL(/settings/);
  await expect(page.getByRole('button', { name: 'Abmelden' })).toBeVisible();
});

test('Handy: "Mehr" bleibt offen, wenn die vorherige Seite erst danach fertig lädt', async ({ loginAs }) => {
  const page = await loginAs('vera', phone);
  const nav = page.getByRole('navigation', { name: 'Hauptmenü' });
  const more = page.getByRole('dialog', { name: 'Mehr' });
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  await page.context().route('**/assets/MembersList-*.js', async (route) => { await held; await route.continue(); });
  await page.reload();
  await nav.getByRole('button', { name: 'Mehr' }).click();
  await more.getByRole('link', { name: 'Mitglieder' }).click();
  await expect(more).toHaveCount(0);
  await nav.getByRole('button', { name: 'Mehr' }).click();
  release();
  await expect(page.getByRole('heading', { name: 'Mitglieder' })).toBeVisible();
  await expect(more).toBeVisible();

  // Zurück schließt das Menü
  await page.goBack();
  await expect(more).toHaveCount(0);
});
