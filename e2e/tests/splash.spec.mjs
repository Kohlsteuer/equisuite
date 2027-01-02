import { expect, test } from './helpers.mjs';

const splash = (page) => page.getByRole('status', { name: 'Equisuite wird geladen' });

test('Ladebildschirm steht sofort und verschwindet mit der ersten Seite', async ({ loginAs }) => {
  const page = await loginAs('anna');
  let release;
  const held = new Promise((resolve) => { release = resolve; });
  // Programm zurückhalten: So sieht der Start bei langsamem Netz aus
  await page.route('**/assets/index-*.js', async (route) => { await held; await route.continue(); });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(splash(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Neu laden' })).toBeHidden();
  if (process.env.S) await page.screenshot({ path: `${process.env.S}/splash-hell.png` });
  release();
  await expect(page.getByText('Neuigkeiten').first()).toBeVisible();
  await expect(splash(page)).toHaveCount(0);
  await expect(page.getByTestId('logo').filter({ visible: true }).first()).toBeVisible();
  if (process.env.S) await page.screenshot({ path: `${process.env.S}/app.png` });
});

test('Ladebildschirm übernimmt das dunkle Design und hilft, wenn nichts lädt', async ({ browser }) => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.addInitScript(() => localStorage.setItem('equisuite_darkMode', 'true'));
  await page.route('**/assets/index-*.js', (route) => route.abort());
  await page.goto('/login', { waitUntil: 'commit' });
  await expect(splash(page)).toHaveCSS('background-color', 'rgb(19, 18, 36)');
  await expect(page.getByRole('button', { name: 'Neu laden' })).toBeHidden();
  await page.evaluate(() => document.querySelector('#splash .late').getAnimations()[0].finish()); // 12 Sekunden überspringen
  await expect(page.getByRole('button', { name: 'Neu laden' })).toBeVisible();
  if (process.env.S) await page.screenshot({ path: `${process.env.S}/splash-dunkel.png` });
  await page.close();
});

test('Anmeldeseite: Ladebildschirm verschwindet, Logo ist da', async ({ page }) => {
  await page.goto('/login');
  await expect(splash(page)).toHaveCount(0);
  await expect(page.getByTestId('logo')).toBeVisible();
});
