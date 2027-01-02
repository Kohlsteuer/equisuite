import { expect, test } from './helpers.mjs';

const phone = { viewport: { width: 390, height: 844 }, serviceWorkers: 'allow' };
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

// Erlaubnis und Push-Anmeldung des Geräts werden simuliert, Google und Apple sind hier nicht erreichbar
const device = (permission, subscribed = false) => ({
  init: [([p, s]) => {
    let current = p;
    window.asked = 0;
    Object.defineProperty(Notification, 'permission', { get: () => current });
    Notification.requestPermission = async () => { window.asked++; current = 'denied'; return current; };
    PushManager.prototype.getSubscription = async () => (s ? { endpoint: 'x', unsubscribe: async () => true, getKey: () => new ArrayBuffer(8), options: {} } : null);
    PushManager.prototype.subscribe = async () => { throw new Error('offline'); };
  }, [permission, subscribed]]
});
const prompt = (page) => page.getByRole('dialog', { name: /Benachrichtigungen/ });
const asked = (page) => page.evaluate(() => window.asked);

test('Nachfrage beim Start, Systemabfrage erst nach Tipp, "Später" gilt nach Neustart', async ({ loginAs }) => {
  const page = await loginAs('anna', { ...phone, ...device('default') });
  await expect(prompt(page)).toBeVisible();
  expect(await asked(page)).toBe(0);
  await page.getByRole('button', { name: 'Einschalten' }).click();
  await expect(prompt(page).getByRole('alert')).toContainText('nicht erlaubt');
  expect(await asked(page)).toBe(1);
  await page.getByRole('button', { name: 'Später' }).click();
  await page.goto('/dashboard/settings?section=notifications');
  await expect(page.getByRole('switch', { name: 'Push auf diesem Gerät' })).toHaveAttribute('aria-checked', 'false');
  await page.waitForTimeout(1500);
  await expect(prompt(page)).toHaveCount(0);
});

for (const permission of ['granted', 'default']) {
  test(`Push bleibt nach Neustart an (Erlaubnis: ${permission})`, async ({ loginAs }) => {
    const page = await loginAs('anna', { ...phone, ...device(permission, true) });
    await page.goto('/dashboard/settings?section=notifications');
    await expect(page.getByRole('switch', { name: 'Push auf diesem Gerät' })).toHaveAttribute('aria-checked', 'true');
    await expect(prompt(page)).toHaveCount(0);
    expect(await asked(page)).toBe(0);
  });
}

test('iPhone im Browser: Hinweis auf den Home-Bildschirm', async ({ loginAs }) => {
  const page = await loginAs('anna', { ...phone, ...device('default'), userAgent: IPHONE });
  await expect(prompt(page)).toContainText('Zum Home-Bildschirm');
});

test('Service Worker zeigt Push an, Tipp öffnet nur eigene Seiten', async ({ browser }) => {
  const context = await browser.newContext({ serviceWorkers: 'allow' });
  const page = await context.newPage();
  const started = context.waitForEvent('serviceworker');
  await page.goto('/login');
  const worker = await started;
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  const { shown, opened } = await worker.evaluate(async () => {
    const shown = [];
    const opened = [];
    const wait = () => new Promise((r) => setTimeout(r, 100));
    self.registration.showNotification = async (title, options) => { shown.push([title, options.data.url]); };
    const push = (data) => self.dispatchEvent(new PushEvent('push', data ? { data } : {}));
    push(JSON.stringify({ data: { title: 'Platz frei geworden', body: 'Halle', url: '/dashboard/bookings' } }));
    push('kein json');
    push();

    let windows = [{ focus: async () => windows[0], navigate: async (url) => { opened.push(url); } }];
    Object.defineProperty(self.clients, 'matchAll', { value: async () => windows });
    Object.defineProperty(self.clients, 'openWindow', { value: async (url) => { opened.push(url); } });
    const click = async (url) => {
      const event = new ExtendableEvent('notificationclick');
      event.notification = { close() {}, data: { url } };
      self.dispatchEvent(event);
      await wait();
    };
    await click('/dashboard/bookings');
    windows = [];
    await click('/dashboard/horses');
    await click('https://fremd.example/');
    return { shown, opened };
  });
  const fallback = ['Neue Benachrichtigung', '/dashboard/notifications'];
  expect(shown).toEqual([['Platz frei geworden', '/dashboard/bookings'], fallback, fallback]);
  expect(opened.map((u) => new URL(u).pathname)).toEqual(['/dashboard/bookings', '/dashboard/horses']);
  await context.close();
});
