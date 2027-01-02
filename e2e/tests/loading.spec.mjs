import { expect, test } from './helpers.mjs';

const PAGES = ['/dashboard', '/dashboard/facilities', '/dashboard/bookings', '/dashboard/horses', '/dashboard/members', '/dashboard/notifications', '/dashboard/settings', '/impressum', '/datenschutz'];
const loading = (page) => page.getByRole('status', { name: 'Lädt' });
const failed = (page) => page.getByText('konnte nicht geladen werden');

test('Jede Seite lässt sich direkt öffnen', async ({ loginAs }) => {
  const page = await loginAs('vera');
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.getByRole('heading').first()).toBeVisible();
    await expect(loading(page)).toHaveCount(0);
    await expect(failed(page)).toHaveCount(0);
  }
});

test('Registrierung ist ohne Anmeldung erreichbar', async ({ page }) => {
  await page.goto('/register');
  await expect(page.locator('input[type=password]').first()).toBeVisible();
});

test('Meldung schreiben lädt den Editor erst beim Öffnen', async ({ loginAs, db }) => {
  const page = await loginAs('vera');
  const scripts = () => page.evaluate(() => performance.getEntriesByType('resource').map((r) => r.name).join());
  // Die übrigen Seiten werden im Hintergrund vorgeladen, der Editor nicht
  await expect.poll(scripts).toContain('BookingsList');
  expect(await scripts()).not.toContain('editor-');
  await page.getByRole('button', { name: /Meldung|Neuigkeit/ }).first().click();
  await page.locator('#news-form input[type=text]').fill('Hallenboden');
  await page.locator('.ProseMirror').fill('Wird morgen abgezogen');
  await page.getByRole('button', { name: 'Erstellen', exact: true }).click();
  await expect(page.locator('#news-form')).toHaveCount(0);
  await expect(page.getByText('Hallenboden')).toBeVisible();
  const [news] = await db.list('news');
  expect(news.content).toContain('Wird morgen abgezogen');
});

test('Nach einem Update: fehlender Programmteil lädt die App einmal neu', async ({ loginAs }) => {
  const page = await loginAs('anna');
  let missing = 0;
  // Netlify liefert für Dateien der alten Version die Startseite
  await page.route('**/assets/HorsesList-*.js', (route) => (missing++ ? route.continue() : route.fulfill({ contentType: 'text/html', body: '<!doctype html>' })));
  await page.goto('/dashboard/horses');
  await expect(page.getByText('Blitz').first()).toBeVisible();
  expect(missing).toBeGreaterThan(1);
});

test('Programmteil dauerhaft nicht ladbar: Hinweis statt weißer Seite', async ({ loginAs }) => {
  const page = await loginAs('anna');
  await page.route('**/assets/HorsesList-*.js', (route) => route.abort());
  await page.goto('/dashboard/horses');
  await expect(failed(page)).toBeVisible();
  await page.unroute('**/assets/HorsesList-*.js');
  await page.getByRole('button', { name: 'Erneut versuchen' }).click();
  await expect(page.getByText('Blitz').first()).toBeVisible();
});

test('Neue Version löscht den Speicher der alten', async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'allow' });
  const page = await context.newPage();
  await page.goto('/offline.html');
  await page.evaluate(async () => (await caches.open('stallmanagement-v1')).put('/assets/alt.js', new Response('alt')));
  await page.goto('/login');
  await expect.poll(() => page.evaluate(() => caches.keys())).toEqual([expect.stringMatching(/^equisuite-[0-9a-f]{12}$/)]);
  await context.close();
});

test('Alle App-Symbole sind echte Bilder', async ({ page, request }) => {
  await page.goto('/login');
  const manifest = await (await request.get('/manifest.json')).json();
  const links = await page.locator('link[rel*=icon]').evaluateAll((l) => l.map((x) => x.getAttribute('href')));
  for (const src of [...links, '/icons/badge-96.png', ...manifest.icons.map((i) => i.src), ...manifest.shortcuts.flatMap((s) => s.icons.map((i) => i.src))]) {
    const width = await page.evaluate((s) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i.naturalWidth); i.onerror = () => ok(0); i.src = s; }), src);
    expect(width, src).toBeGreaterThan(0);
  }
});
