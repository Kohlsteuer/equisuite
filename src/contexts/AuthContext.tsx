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
          setUser(null);
          setNeedsTermsAcceptance(false);
          setLoading(false);
          return;
        }

        const userRef = doc(db, 'users', currentUser.uid);
        const userDoc = await getDoc(userRef);

        if (!userDoc.exists()) {
          console.warn('User document not found.');
          // Handle this case without signing out the user
          // You can set a state to indicate that user data is missing
          setUser(currentUser);
          setLoading(false);
          // Optionally, navigate to a profile setup page or show a message
          return;
        }

        const userData = userDoc.data();

        // Update last active timestamp
        await updateDoc(userRef, {
          lastActiveAt: serverTimestamp(),
          lastLoginAt: userData.lastLoginAt || serverTimestamp(),
        });

        // Check approval status
        if (!userData.approved) {
          console.warn('User account not approved.');
          // Handle this case without signing out
          // You can show a message indicating that approval is pending
          setUser(currentUser);
          setLoading(false);
          return;
        }

        // Check terms acceptance
        if (!userData.termsAccepted) {
          setNeedsTermsAcceptance(true);
        }

        // Initialize features for approved managers
        if (userData.role === 'manager' && userData.approved) {
          await initializeCollections();
        }

        // Initialize notifications for approved users
        if (userData.approved && userData.termsAccepted) {
          await initializeNotifications(currentUser.uid);
        }

        setUser(currentUser);
        setLoading(false);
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

      const { user: currentUser } = await signInWithEmailAndPassword(auth, email, password);

      const userRef = doc(db, 'users', currentUser.uid);
      const userDoc = await getDoc(userRef);
      const userData = userDoc.data();

      if (!userData) {
        console.warn('User document not found after signIn.');
        await firebaseSignOut(auth);
        throw new Error('Benutzerkonto nicht gefunden.');
      }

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

      if (!userData.termsAccepted) {
        setNeedsTermsAcceptance(true);
      }

      // Set the user state here to ensure immediate availability
      setUser(currentUser);
    } catch (error) {
      console.error('Error during signIn:', error);
      throw error;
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
