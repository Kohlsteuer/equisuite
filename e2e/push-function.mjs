// Prüft die Netlify Function gegen die Emulatoren. Google (FCM) ist durch eine Attrappe ersetzt.
// Läuft mit --no-experimental-require-module, weil Netlify das Laden von ESM per require() nicht zulässt.
import { createRequire } from 'node:module';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
delete process.env.FIREBASE_SERVICE_ACCOUNT;

const require = createRequire(new URL('../package.json', import.meta.url));
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue, Timestamp } = require('firebase-admin/firestore');
const { handlePush } = await import('../netlify/lib/push-core.mjs');
const { default: handler } = await import('../netlify/functions/send-push.mjs');

let bad = 0;
const ok = (name, pass) => { if (!pass) bad++; console.log(`${pass ? 'OK    ' : 'FEHLER'} ${name}`); };
ok('Handler: ohne Schlüssel 503',(await handler(new Request('http://x/',{method:'POST'}))).status===503);
process.env.FIREBASE_SERVICE_ACCOUNT='{kaputt';
const h=await handler(new Request('http://x/',{method:'POST',headers:{authorization:'Bearer x'},body:'{}'}));
ok('Handler: kaputter Schlüssel 500 ohne Details',h.status===500&&!/kaputt/.test(await h.text()));
delete process.env.FIREBASE_SERVICE_ACCOUNT;

const app = initializeApp({ projectId: 'demo-equisuite' }, 'test');
const db = getFirestore(app);
const auth = getAuth(app);
const sent = [];
const messaging = {
  sendEachForMulticast: async (message) => {
    sent.push(message);
    const responses = message.tokens.map((t) => (t === 'dead'
      ? { success: false, error: { code: 'messaging/registration-token-not-registered' } }
      : { success: true }));
    const successCount = responses.filter((r) => r.success).length;
    return { responses, successCount, failureCount: responses.length - successCount };
  }
};
const deps = { db, auth, messaging, FieldValue };
const mk = async (email) => {
  const r = await (await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=x', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: 'Test1234!', returnSecureToken: true })
  })).json();
  return { uid: r.localId, tok: r.idToken };
};

const a=await mk('pa@t.de'),b=await mk('pb@t.de'),x=await mk('px@t.de');
const base={approved:true,termsAccepted:true,role:'rider'};
await db.doc('users/'+a.uid).set({...base,fcmTokens:['phone','dead'],fcmToken:'pc'});
await db.doc('users/'+b.uid).set({...base});
await db.doc('users/'+x.uid).set({approved:false,role:'rider'});
const note=async(d)=>(await db.collection('notifications').add(d)).id;
const st=Timestamp.fromDate(new Date('2027-01-02T09:00:00Z'));
const id=await note({recipientId:a.uid,metadata:{type:'WAITLIST_SLOT_AVAILABLE',horseName:'Blitz',facilityName:'Reithalle',startTime:st}});
ok('Ohne gültiges Token abgelehnt',(await handlePush(deps,'falsch',{notificationId:id})).status===401);
ok('Nicht freigegebenes Konto abgelehnt',(await handlePush(deps,x.tok,{notificationId:id})).status===403);
ok('Ungültige ID abgelehnt',(await handlePush(deps,b.tok,{notificationId:'../users/x'})).status===400);
let r=await handlePush(deps,b.tok,{notificationId:id,body:'Spam',recipientId:b.uid});
ok('Text kommt aus der Datenbank, nicht vom Aufrufer',sent[0].data.body.includes('Blitz')&&/10:00/.test(sent[0].data.body)&&!/Spam/.test(JSON.stringify(sent[0])));
ok('Push an alle Geräte der Empfängerin',r.body.sent===2&&sent[0].tokens.length===3);
const u=(await db.doc('users/'+a.uid).get()).data();
ok('Abgemeldetes Gerät ausgetragen',u.fcmTokens.join()==='phone'&&u.fcmToken==='pc');
r=await handlePush(deps,b.tok,{notificationId:id});
ok('Kein zweiter Versand',r.body.sent===0&&sent.length===1);
const sys=await note({recipientId:a.uid,metadata:{type:'SYSTEM_ANNOUNCEMENT',message:'x'}});
ok('Systemmeldung durch Reiter abgelehnt',(await handlePush(deps,b.tok,{notificationId:sys})).status===403);
r=await handlePush(deps,a.tok,{test:true});
ok('Test-Push nur an eigene Geräte',r.body.sent===2&&sent.at(-1).tokens.join()==='phone,pc');
r=await handlePush(deps,b.tok,{test:true});
ok('Ohne Gerät: 0',r.body.sent===0);
process.exit(bad ? 1 : 0);
