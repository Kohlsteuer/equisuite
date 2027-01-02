import { expect, test } from './helpers.mjs';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
// Wie live: Die Hilfsseite von Firebase antwortet bei Netlify nie
const GAPI = `
  const frame = { restyle: async () => {}, ping: () => new Promise(() => {}), register() {}, send() {} };
  window.gapi = { load: (name, o) => {
    gapi.iframes = { CROSS_ORIGIN_IFRAMES_FILTER: {}, getContext: () => ({ open: (options, ready) => ready(frame) }) };
    o.callback();
  } };
  window[new URL(document.currentScript.src).searchParams.get('onload')]();`;

test('Start auf dem iPhone wartet nicht auf die Login-Hilfsseite von Firebase', async ({ loginAs }) => {
  const page = await loginAs('anna', { userAgent: IPHONE, viewport: { width: 390, height: 844 } });
  const google = [];
  await page.route('https://apis.google.com/**', (route) => {
    google.push(route.request().url());
    return route.fulfill({ contentType: 'application/javascript', body: GAPI });
  });
  await page.goto('/');
  const start = Date.now();
  await expect(page.getByText('Neuigkeiten').first()).toBeVisible({ timeout: 15_000 });
  const ms = Date.now() - start;
  if (process.env.S) console.log('Start', ms, 'ms');
  expect(ms).toBeLessThan(4000);
  expect(google).toEqual([]);
});
