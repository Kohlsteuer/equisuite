import { getAuth } from 'firebase-admin/auth';
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { adminHandler } from '../lib/admin-handler.mjs';
import { handleFeedback } from '../lib/feedback-core.mjs';

export default adminHandler(
  { notConfigured: 'Feedback ist auf dem Server noch nicht eingerichtet', failed: 'Das hat nicht geklappt. Bitte versuche es noch einmal.' },
  (idToken, payload) => handleFeedback(
    { db: getFirestore(), auth: getAuth(), messaging: getMessaging(), FieldValue, Timestamp }, idToken, payload, process.env.FEEDBACK_EMAIL
  )
);
