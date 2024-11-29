// AuthContext.tsx

import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  setPersistence,
  browserLocalPersistence,
  browserSessionPersistence,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { doc, getDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db, initializeCollections, initializeNotifications } from '../lib/firebase';

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signIn: (email: string, password: string, rememberMe: boolean) => Promise<void>;
  needsTermsAcceptance: boolean;
  acceptTerms: () => Promise<void>;
  declineTerms: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  signIn: async () => {},
  needsTermsAcceptance: false,
  acceptTerms: async () => {},
  declineTerms: async () => {},
  signOut: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [needsTermsAcceptance, setNeedsTermsAcceptance] = useState(false);

  useEffect(() => {
    console.log('AuthProvider mounted');

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      console.log('Auth state changed:', currentUser ? currentUser.email : 'No user');
      setLoading(true);

      try {
        if (!currentUser) {
          console.log('No user is signed in.');
          setUser(null);
          setNeedsTermsAcceptance(false);
          setLoading(false);
          return;
        }

        // **WICHTIG:** Benutzerobjekt neu laden, um den aktuellen E-Mail-Verifizierungsstatus zu erhalten
        await currentUser.reload();
        await currentUser.getIdToken(true); // Token aktualisieren
        const refreshedUser = auth.currentUser;

        if (!refreshedUser) {
          console.warn('Failed to reload user.');
          await firebaseSignOut(auth);
          setUser(null);
          setNeedsTermsAcceptance(false);
          setLoading(false);
          return;
        }

        console.log('Refreshed user emailVerified:', refreshedUser.emailVerified);

        // Überprüfen, ob die E-Mail bestätigt ist
        if (!refreshedUser.emailVerified) {
          console.warn('Email not verified.');
          await firebaseSignOut(auth);
          setUser(null);
          setNeedsTermsAcceptance(false);
          setLoading(false);
          return;
        }

        // Zugriff auf das Benutzerprofil in Firestore erst nach Verifizierung
        const userRef = doc(db, 'users', refreshedUser.uid);
        const userDoc = await getDoc(userRef);
        const userData = userDoc.data();

        if (!userData) {
          console.warn('User document not found.');
          await firebaseSignOut(auth);
          setUser(null);
          setNeedsTermsAcceptance(false);
          setLoading(false);
          return;
        }

        // Aktualisieren des letzten Aktivitätszeitstempels
        await updateDoc(userRef, {
          lastActiveAt: serverTimestamp(),
          lastLoginAt: userData.lastLoginAt || serverTimestamp(),
        });

        // Überprüfen der Genehmigung für Manager
        if (userData.role === 'manager' && !userData.approved) {
          console.warn('Manager account not approved.');
          await firebaseSignOut(auth);
          setUser(null);
          setNeedsTermsAcceptance(false);
          setLoading(false);
          return;
        }

        // Überprüfen der Zustimmung zu den Nutzungsbedingungen
        if (userData.approved && !userData.termsAccepted) {
          setNeedsTermsAcceptance(true);
        }

        // Initialisieren von Funktionen für genehmigte Manager
        if (userData.role === 'manager' && userData.approved) {
          await initializeCollections();
        }

        // Initialisieren von Benachrichtigungen für genehmigte Benutzer
        if (userData.approved && userData.termsAccepted) {
          await initializeNotifications(refreshedUser.uid);
        }

        setUser(refreshedUser);
        setLoading(false);
      } catch (error) {
        console.error('Error in auth state change:', error);
        await firebaseSignOut(auth);
        setUser(null);
        setNeedsTermsAcceptance(false);
        setLoading(false);
      }
    });

    return () => {
      console.log('AuthProvider unmounted');
      unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string, rememberMe: boolean) => {
    console.log('Signing in with:', email, 'Remember me:', rememberMe);
    try {
      const persistence = rememberMe ? browserLocalPersistence : browserSessionPersistence;
      await setPersistence(auth, persistence);

      const { user: currentUser } = await signInWithEmailAndPassword(auth, email, password);

      // **WICHTIG:** Benutzerobjekt neu laden, um den aktuellen E-Mail-Verifizierungsstatus zu erhalten
      await currentUser.reload();
      await currentUser.getIdToken(true); // Token aktualisieren
      const refreshedUser = auth.currentUser;

      if (!refreshedUser) {
        console.warn('Failed to reload user after sign in.');
        await firebaseSignOut(auth);
        throw new Error('Fehler beim Laden des Benutzerprofils.');
      }

      console.log('Refreshed user emailVerified:', refreshedUser.emailVerified);

      // Überprüfen, ob die E-Mail bestätigt ist, bevor auf Firestore zugegriffen wird
      if (!refreshedUser.emailVerified) {
        console.warn('Email not verified.');
        await firebaseSignOut(auth);
        throw new Error('Bitte bestätigen Sie Ihre E-Mail-Adresse, um sich anzumelden.');
      }

      // Zugriff auf das Benutzerprofil in Firestore
      const userRef = doc(db, 'users', refreshedUser.uid);
      const userDoc = await getDoc(userRef);
      const userData = userDoc.data();

      if (!userData) {
        console.warn('User document not found after signIn.');
        await firebaseSignOut(auth);
        throw new Error('Benutzerkonto nicht gefunden.');
      }

      // Aktualisieren des Login-Zeitstempels und der "Remember Me"-Präferenz
      await updateDoc(userRef, {
        lastLoginAt: serverTimestamp(),
        rememberMe,
        lastActiveAt: serverTimestamp(),
      });

      if (!userData.termsAccepted) {
        setNeedsTermsAcceptance(true);
      }

      // Setzen des Benutzers
      setUser(refreshedUser);
    } catch (error: any) {
      console.error('Error during signIn:', error);
      throw new Error(error.message || 'Anmeldung fehlgeschlagen.');
    }
  };

  const handleSignOut = async () => {
    setLoading(true);
    try {
      if (user) {
        const userRef = doc(db, 'users', user.uid);
        await updateDoc(userRef, {
          lastActiveAt: serverTimestamp(),
        });
      }

      await firebaseSignOut(auth);
      setUser(null);
      setNeedsTermsAcceptance(false);
    } catch (error) {
      console.error('Error signing out:', error);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const acceptTerms = async () => {
    if (!user) return;

    try {
      const userRef = doc(db, 'users', user.uid);
      await updateDoc(userRef, {
        termsAccepted: true,
        termsAcceptedAt: serverTimestamp(),
      });
      setNeedsTermsAcceptance(false);
      await initializeNotifications(user.uid);
    } catch (error) {
      console.error('Error accepting terms:', error);
      throw error;
    }
  };

  const declineTerms = async () => {
    if (!user) return;

    try {
      const userRef = doc(db, 'users', user.uid);
      await updateDoc(userRef, {
        approved: false,
        termsDeclinedAt: serverTimestamp(),
      });
      await handleSignOut();
    } catch (error) {
      console.error('Error declining terms:', error);
      throw error;
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        signIn,
        needsTermsAcceptance,
        acceptTerms,
        declineTerms,
        signOut: handleSignOut,
      }}
    >
      {!loading && children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
