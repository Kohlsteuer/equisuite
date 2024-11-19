import { doc, updateDoc, getDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { Horse, CoRider } from '../types/horse';

export async function requestCoRider(horseId: string, userId: string, userEmail: string, userName: string) {
  const horseRef = doc(db, 'horses', horseId);
  const horseDoc = await getDoc(horseRef);
  
  if (!horseDoc.exists()) {
    throw new Error('Pferd nicht gefunden');
  }

  const horse = horseDoc.data() as Horse;
  
  // Check if already a co-rider
  if (horse.coRiders?.[userId]) {
    throw new Error('Bereits als Mitreiter registriert oder angefragt');
  }

  // Initialize coRiders if it doesn't exist
  const currentCoRiders = horse.coRiders || {};

  const coRider: CoRider = {
    id: userId,
    email: userEmail,
    name: userName,
    status: 'pending',
    requestedAt: new Date()
  };

  await updateDoc(horseRef, {
    coRiders: {
      ...currentCoRiders,
      [userId]: coRider
    }
  });
}

export async function updateCoRiderStatus(
  horseId: string, 
  coRiderId: string, 
  status: 'approved' | 'denied'
) {
  const horseRef = doc(db, 'horses', horseId);
  const horseDoc = await getDoc(horseRef);
  
  if (!horseDoc.exists()) {
    throw new Error('Pferd nicht gefunden');
  }

  const horse = horseDoc.data() as Horse;
  const currentCoRiders = horse.coRiders || {};

  await updateDoc(horseRef, {
    coRiders: {
      ...currentCoRiders,
      [coRiderId]: {
        ...currentCoRiders[coRiderId],
        status,
        updatedAt: new Date()
      }
    }
  });
}

export async function removeCoRider(horseId: string, coRiderId: string) {
  const horseRef = doc(db, 'horses', horseId);
  const horseDoc = await getDoc(horseRef);
  
  if (!horseDoc.exists()) {
    throw new Error('Pferd nicht gefunden');
  }

  const horse = horseDoc.data() as Horse;
  const { [coRiderId]: removed, ...remainingCoRiders } = horse.coRiders || {};

  await updateDoc(horseRef, {
    coRiders: remainingCoRiders
  });
}