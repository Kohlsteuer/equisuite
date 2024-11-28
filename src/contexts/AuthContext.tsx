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
      console.log('Auth state changed:', currentUser);
      setLoading(true);

      try {
        if (!currentUser) {
          console.log('No user is currently signed in upon initialization.');
          setUser(null);
          setNeedsTermsAcceptance(false);
          setLoading(false);
          return;
        }

        console.log('User is signed in upon initialization:', currentUser.uid);

        const userRef = doc(db, 'users', currentUser.uid);
        const userDoc = await getDoc(userRef);

        if (!userDoc.exists()) {
          console.warn('User document not found.');
          // Handle this case without signing out the user
          setUser(currentUser);
          setLoading(false);
          // Optionally, navigate to a profile setup page or show a message
          return;
        }

        const userData = userDoc.data();
        console.log('User data fetched:', userData);

        // Update last active timestamp
        await updateDoc(userRef, {
          lastActiveAt: serverTimestamp(),
          lastLoginAt: userData.lastLoginAt || serverTimestamp(),
        });
        console.log('User last active and login timestamps updated.');

        // Check approval status
        if (!userData.approved) {
          console.warn('User account not approved.');
          // Handle this case without signing out
          setUser(currentUser);
          setLoading(false);
          return;
        }

        // Check terms acceptance
        if (!userData.termsAccepted) {
          console.log('User needs to accept terms.');
          setNeedsTermsAcceptance(true);
        }

        // Initialize features for approved managers
        if (userData.role === 'manager' && userData.approved) {
          console.log('Initializing collections for manager.');
          await initializeCollections();
        }

        // Initialize notifications for approved users
        if (userData.approved && userData.termsAccepted) {
          console.log('Initializing notifications for user.');
          await initializeNotifications(currentUser.uid);
        }

        setUser(currentUser);
        setLoading(false);
        console.log('User state updated and loading set to false.');
      } catch (error) {
        console.error('Error in auth state change:', error);
        // Avoid signing out the user; handle the error appropriately
        setUser(currentUser);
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
      console.log('Persistence set to:', rememberMe ? 'Local' : 'Session');

      const { user: currentUser } = await signInWithEmailAndPassword(auth, email, password);
      console.log('User signed in successfully:', currentUser.uid);

      const userRef = doc(db, 'users', currentUser.uid);
      const userDoc = await getDoc(userRef);
      const userData = userDoc.data();

      if (!userData) {
        console.warn('User document not found after signIn.');
        await firebaseSignOut(auth);
        throw new Error('Benutzerkonto nicht gefunden.');
      }

      console.log('User data after signIn fetched:', userData);

      // Check approval status
      if (!userData.approved) {
        console.warn('User account not approved.');
        await firebaseSignOut(auth);
        throw new Error('Ihr Konto muss noch von einem Verwalter freigeschaltet werden.');
      }

      // Update login timestamp and remember me preference
      await updateDoc(userRef, {
        lastLoginAt: serverTimestamp(),
        rememberMe,
        lastActiveAt: serverTimestamp(),
      });
      console.log('User login timestamps and rememberMe updated.');

      if (!userData.termsAccepted) {
        console.log('User needs to accept terms after signIn.');
        setNeedsTermsAcceptance(true);
      }

      // Set the user state here to ensure immediate availability
      setUser(currentUser);
      console.log('User state set after signIn.');
    } catch (error) {
      console.error('Error during signIn:', error);
      throw error;
    }
  };

  const handleSignOut = async () => {
    console.log('Signing out user.');
    setLoading(true);
    try {
      if (user) {
        const userRef = doc(db, 'users', user.uid);
        await updateDoc(userRef, {
          lastActiveAt: serverTimestamp(),
        });
        console.log('User lastActiveAt timestamp updated during signOut.');
      }

      await firebaseSignOut(auth);
      setUser(null);
      setNeedsTermsAcceptance(false);
      console.log('User signed out successfully.');
    } catch (error) {
      console.error('Error signing out:', error);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  const acceptTerms = async () => {
    if (!user) {
      console.warn('No user to accept terms.');
      return;
    }

    try {
      const userRef = doc(db, 'users', user.uid);
      await updateDoc(userRef, {
        termsAccepted: true,
        termsAcceptedAt: serverTimestamp(),
      });
      console.log('User terms accepted.');

      setNeedsTermsAcceptance(false);
      await initializeNotifications(user.uid);
      console.log('Notifications initialized after terms acceptance.');
    } catch (error) {
      console.error('Error accepting terms:', error);
      throw error;
    }
  };

  const declineTerms = async () => {
    if (!user) {
      console.warn('No user to decline terms.');
      return;
    }

    try {
      const userRef = doc(db, 'users', user.uid);
      await updateDoc(userRef, {
        approved: false,
        termsDeclinedAt: serverTimestamp(),
      });
      console.log('User terms declined and account set to not approved.');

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
