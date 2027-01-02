import { getAuth } from 'firebase-admin/auth';
import { Timestamp, getFirestore } from 'firebase-admin/firestore';
import { adminHandler } from '../lib/admin-handler.mjs';
import { handleBooking } from '../lib/booking-core.mjs';

export default adminHandler(
  {
    notConfigured: 'Buchen ist auf dem Server noch nicht eingerichtet',
    failed: 'Die Buchung konnte nicht gespeichert werden. Bitte versuche es noch einmal.'
  },
  (idToken, payload) => handleBooking({ db: getFirestore(), auth: getAuth(), Timestamp }, idToken, payload)
);
