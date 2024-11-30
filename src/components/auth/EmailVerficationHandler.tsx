// src/components/EmailVerificationHandler.tsx

import React, { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { auth, db } from '../lib/firebase'; // Stellen Sie sicher, dass diese korrekt importiert sind
import { applyActionCode } from 'firebase/auth';
import { doc, updateDoc } from 'firebase/firestore';

const EmailVerificationHandler: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [message, setMessage] = useState('Verifiziere Ihre E-Mail...');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    const verifyEmail = async () => {
      try {
        const url = new URL(window.location.href);
        const oobCode = url.searchParams.get('oobCode');

        if (!oobCode) {
          setError('Ungültiger Verifizierungslink.');
          setLoading(false);
          return;
        }

        // Wenden Sie den Verifizierungscode an
        await applyActionCode(auth, oobCode);

        // Benutzerobjekt neu laden, um den aktuellen Status zu erhalten
        const user = auth.currentUser;
        if (user) {
          await user.reload();

          if (user.emailVerified) {
            setMessage('Ihre E-Mail wurde erfolgreich verifiziert. Sie können sich jetzt anmelden.');

            // Optional: Aktualisieren Sie das Benutzerprofil in Firestore
            const userRef = doc(db, 'users', user.uid);
            await updateDoc(userRef, { emailVerified: true });

            // Optional: Weiterleitung nach einigen Sekunden
            setTimeout(() => navigate('/login'), 5000);
          } else {
            setError('E-Mail-Verifizierung fehlgeschlagen. Bitte versuchen Sie es erneut.');
          }
        } else {
          setError('Kein Benutzer angemeldet. Bitte melden Sie sich an.');
        }
      } catch (err: any) {
        console.error('Fehler bei der E-Mail-Verifizierung:', err);
        setError('Es gab ein Problem bei der Verifizierung Ihrer E-Mail. Bitte versuchen Sie es erneut.');
      } finally {
        setLoading(false);
      }
    };

    verifyEmail();
  }, [navigate, location]);

  return (
    <div className="flex items-center justify-center min-h-screen bg-gray-100 dark:bg-gray-900">
      <div className="p-6 bg-white dark:bg-gray-800 rounded shadow-md w-full max-w-md mx-auto">
        <h2 className="text-2xl font-bold mb-4 text-gray-900 dark:text-white">E-Mail-Verifizierung</h2>
        {loading ? (
          <p className="text-gray-700 dark:text-gray-300">Verifiziere Ihre E-Mail...</p>
        ) : error ? (
          <p className="text-red-600 dark:text-red-400">{error}</p>
        ) : (
          <p className="text-green-600 dark:text-green-400">{message}</p>
        )}
        {!loading && error && (
          <div className="mt-4">
            <button
              onClick={() => window.location.reload()}
              className="text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
            >
              Versuchen Sie es erneut
            </button>
          </div>
        )}
        {!loading && !error && (
          <div className="mt-4">
            <button
              onClick={() => navigate('/login')}
              className="mt-2 w-full flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
            >
              Zur Anmeldung
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default EmailVerificationHandler;
