import fs from 'node:fs';
import { createRequire } from 'node:module';
import { test as base, expect } from '@playwright/test';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { Timestamp, collection, doc, getDocs, setDoc } from 'firebase/firestore';
import { handleFeedback } from '../../netlify/lib/feedback-core.mjs';
import { handleBooking } from '../../netlify/lib/booking-core.mjs';

process.env.TZ = 'Europe/Berlin';
const PROJECT = 'demo-equisuite';
const AUTH = 'http://127.0.0.1:9099';
const PASSWORD = 'Test1234!';
export const PUSH_URL = '**/.netlify/functions/send-push';
export const BOOKING_URL = '**/.netlify/functions/create-booking';

// Ersetzt Netlify: dieselbe Buchungslogik mit Admin-Zugriff auf die Emulatoren
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
const requireRoot = createRequire(new URL('../../package.json', import.meta.url));
const admin = requireRoot('firebase-admin/app').initializeApp({ projectId: PROJECT }, 'functions');
const adminFirestore = requireRoot('firebase-admin/firestore');
const functionDeps = {
  db: adminFirestore.getFirestore(admin),
  auth: requireRoot('firebase-admin/auth').getAuth(admin),
  Timestamp: adminFirestore.Timestamp,
  FieldValue: adminFirestore.FieldValue,
  messaging: { sendEachForMulticast: async () => ({ responses: [] }) }
};
const bookViaFunction = async (route) => {
  const idToken = route.request().headers().authorization.replace('Bearer ', '');
  const { status, body } = await handleBooking(functionDeps, idToken, route.request().postDataJSON());
  return route.fulfill({ status, json: body });
};

export const FEEDBACK_URL = '**/.netlify/functions/feedback';
// Vera bekommt in den Tests das Feedback
export const feedbackRoute = async (route) => {
  const idToken = route.request().headers().authorization.replace('Bearer ', '');
  const { status, body } = await handleFeedback(functionDeps, idToken, route.request().postDataJSON(), 'vera@test.de');
  return route.fulfill({ status, json: body });
};

export const at = (days, hour) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(hour, 0, 0, 0);
  return d;
};
export const slot = (days, hour) => ({
  startTime: Timestamp.fromDate(at(days, hour)),
  endTime: Timestamp.fromDate(at(days, hour + 1)),
  createdAt: Timestamp.now()
});

const post = async (path, body, method = 'POST') =>
  (await fetch(AUTH + path, {
    method,
    headers: { 'content-type': 'application/json', Authorization: 'Bearer owner' },
    body: body && JSON.stringify(body)
  })).json();

const createUser = async (email) => {
  const { localId } = await post('/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x', { email, password: PASSWORD });
  await post(`/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`, { localId, emailVerified: true });
  return localId;
};

/** Frischer Datenbestand je Test: Verwalterin Vera, Reiterin Anna (Blitz), Reiter Ben (Donner), eine Halle. */
const seed = async (env) => {
  await env.clearFirestore();
  await post(`/emulator/v1/projects/${PROJECT}/accounts`, undefined, 'DELETE');
  const ids = { vera: await createUser('vera@test.de'), anna: await createUser('anna@test.de'), ben: await createUser('ben@test.de') };
  // bookingReminders gesetzt: Die Einführung wurde schon gesehen und verdeckt in den Tests nichts
  const user = (name, email, role) => ({ bookingReminders: true, approved: true, termsAccepted: true, emailVerified: true, name, email, role });
  const booking = (userId, horseId, days, hour) => ({ facilityId: 'f1', userId, horseId, status: 'confirmed', ...slot(days, hour) });

  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const docs = {
      [`users/${ids.vera}`]: user('Verwalterin Vera', 'vera@test.de', 'manager'),
      [`users/${ids.anna}`]: user('Reiterin Anna', 'anna@test.de', 'rider'),
      [`users/${ids.ben}`]: user('Reiter Ben', 'ben@test.de', 'rider'),
      'horses/blitz': { name: 'Blitz', owner: { id: ids.anna, email: 'anna@test.de' }, coRiders: {} },
      'horses/donner': { name: 'Donner', owner: { id: ids.ben, email: 'ben@test.de' }, coRiders: {} },
      'settings/features': { bookingSystem: true, autoApproveUsers: false, notifications: true, coRiderSystem: true, publicProfiles: false, maintenanceMode: false },
      'facilities/f1': {
        name: 'Reithalle', type: 'indoor', description: 'Testhalle', status: 'available', capacity: 1, blockedTimes: [],
        openingHours: Array.from({ length: 7 }, () => ({ closed: false, start: '06:00', end: '22:00' })),
        bookingSettings: { defaultDuration: 60, minBookingNotice: 30, maxAdvanceBooking: 14, maxBookingsPerDay: 3, maxBookingDuration: 120, autoConfirm: true }
      },
      'bookings/ben_morgen': booking(ids.ben, 'donner', 1, 10)
    };
    for (const [path, data] of Object.entries(docs)) await setDoc(doc(db, path), data);
  });
  return ids;
};

export const test = base.extend({
  env: [async ({}, use) => {
    const env = await initializeTestEnvironment({
      projectId: PROJECT,
      firestore: { host: '127.0.0.1', port: 8080, rules: fs.readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') }
    });
    await use(env);
    await env.cleanup();
  }, { scope: 'worker' }],

  ids: [async ({ env }, use) => use(await seed(env)), { auto: true }],

  /** Datenbankzugriff an den Regeln vorbei, zum Vorbereiten und Prüfen */
  db: async ({ env }, use) => use({
    set: (path, data) => env.withSecurityRulesDisabled((c) => setDoc(doc(c.firestore(), path), data)),
    list: async (name) => {
      let rows;
      await env.withSecurityRulesDisabled(async (c) => {
        rows = (await getDocs(collection(c.firestore(), name))).docs.map((d) => ({ id: d.id, ...d.data() }));
      });
      return rows;
    }
  }),

  /** Meldet einen Nutzer in einem eigenen Browserfenster an. Abstürze der Seite lassen den Test scheitern. */
  loginAs: async ({ browser }, use) => {
    const errors = [];
    const contexts = [];
    await use(async (name, { init, pushes = [], ...options } = {}) => {
      const context = await browser.newContext(options);
      contexts.push(context);
      if (init) await context.addInitScript(...init);
      const page = await context.newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      // Nichts verlässt den Rechner
      await context.route((url) => !['localhost', '127.0.0.1'].includes(url.hostname), (route) => route.abort());
      await context.route(PUSH_URL, (route) => {
        pushes.push(route.request().postDataJSON());
        return route.fulfill({ json: { sent: 1 } });
      });
      await context.route(BOOKING_URL, bookViaFunction);
      await context.route(FEEDBACK_URL, feedbackRoute);
      await page.goto('/login');
      await page.fill('#email', `${name}@test.de`);
      await page.fill('#password', PASSWORD);
      await page.click('button[type=submit]');
      await page.waitForURL('**/dashboard**');
      return page;
    });
    await Promise.all(contexts.map((c) => c.close()));
    expect(errors, 'JavaScript-Fehler im Browser').toEqual([]);
  }
});

export const openTomorrow = async (page) => {
  await page.goto('/dashboard/bookings');
  await page.getByText('Reithalle').first().click();
  await page.click('button[title="Nächster Tag"]');
};

/** Freier Platz in der Tagesansicht */
export const freeSlot = (page, n = 0) => page.getByRole('button', { name: /^\d\d:\d\d Uhr, Frei/ }).nth(n);

export { expect };
