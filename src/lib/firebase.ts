import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  setPersistence, 
  browserLocalPersistence,
  applyActionCode,
  verifyPasswordResetCode,
  confirmPasswordReset,
  checkActionCode
} from 'firebase/auth';
import { getFirestore, doc, getDoc, writeBatch } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: "AIzaSyAWagtsVI0M9foqwFVxt7hpUFkFDW_Tl9k",
  authDomain: "beckmann.equisuite.de",
  projectId: "ybis-6cb46",
  storageBucket: "ybis-6cb46.firebasestorage.app",
  messagingSenderId: "120784602870",
  appId: "1:120784602870:web:a4e1794043c28a4f90ced7",
  measurementId: "G-0FHVLTGCYM"
};

// Initialize Firebase
export const app = initializeApp(firebaseConfig);

// Initialize Auth with persistence
export const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch(console.error);

// Initialize Firestore
export const db = getFirestore(app);

// Export auth functions
export {
  applyActionCode,
  verifyPasswordResetCode,
  confirmPasswordReset,
  checkActionCode
};

// Initialize collections and default settings
export const initializeCollections = async () => {
  try {
    const batch = writeBatch(db);

    // Initialize user permissions settings if they don't exist
    const settingsRef = doc(db, 'settings', 'userPermissions');
    const settingsDoc = await getDoc(settingsRef);
    if (!settingsDoc.exists()) {
      batch.set(settingsRef, {
        autoApproveUsers: false,
        excludedRoles: ['manager'],
        updatedAt: new Date()
      });
    }

    // Initialize notifications collection if it doesn't exist
    const notificationsRef = doc(db, 'settings', 'notifications');
    const notificationsDoc = await getDoc(notificationsRef);
    if (!notificationsDoc.exists()) {
      batch.set(notificationsRef, {
        initialized: true,
        updatedAt: new Date()
      });
    }

    await batch.commit();
  } catch (error) {
    console.error('Error initializing collections:', error);
  }
};
