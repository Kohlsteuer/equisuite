import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { adminHandler } from '../lib/admin-handler.mjs';
import { handlePush } from '../lib/push-core.mjs';

export default adminHandler(
  { notConfigured: 'Push ist auf dem Server noch nicht eingerichtet', failed: 'Push-Versand fehlgeschlagen' },
  (idToken, payload) => handlePush(
    { db: getFirestore(), auth: getAuth(), messaging: getMessaging(), FieldValue }, idToken, payload
  )
);
