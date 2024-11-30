// src/components/auth/LoginForm.tsx

import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { Lock, Mail } from 'lucide-react';
import { ThemeToggle } from './ThemeToggle';
import { useAuth } from '../../contexts/AuthContext';
import { applyActionCode } from 'firebase/auth';
import { auth } from '../../lib/firebase';

export const LoginForm = () => {
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    rememberMe: true
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  
  const navigate = useNavigate();
  const location = useLocation();
  const { signIn } = useAuth();

  // Extrahieren des oobCode aus den Query-Parametern
  const urlParams = new URLSearchParams(location.search);
  const oobCode = urlParams.get('oobCode');

  useEffect(() => {
    if (oobCode) {
      // Optional: E-Mail aus den Query-Parametern extrahieren, falls vorhanden
      // const emailParam = urlParams.get('email');
      // if (emailParam) setFormData(prev => ({ ...prev, email: emailParam }));
    }
  }, [oobCode, urlParams]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;

    setLoading(true);
    setError('');
    setMessage('');

    try {
      console.log('Authentifizierungsversuch gestartet', formData);
      await signIn(formData.email, formData.password, formData.rememberMe);
      console.log('Authentifizierung erfolgreich');

      // Nach erfolgreicher Anmeldung prüfen, ob ein oobCode vorhanden ist
      if (oobCode) {
        try {
          // Wenden Sie den Verifizierungscode an
          await applyActionCode(auth, oobCode);
          
          // Benutzerobjekt neu laden, um den aktuellen Status zu erhalten
          const user = auth.currentUser;
          if (user) {
            await user.reload();

            if (user.emailVerified) {
              setMessage('Ihre E-Mail wurde erfolgreich verifiziert. Sie können sich jetzt anmelden.');
              // Optional: Weiterleitung zur Dashboard-Seite nach einigen Sekunden
              setTimeout(() => {
                const intendedPath = location.state?.from?.pathname || '/dashboard';
                navigate(intendedPath, { replace: true });
              }, 5000);
            } else {
              setError('E-Mail-Verifizierung fehlgeschlagen. Bitte versuchen Sie es erneut.');
            }
          } else {
            setError('Kein Benutzer angemeldet. Bitte melden Sie sich erneut an.');
          }
        } catch (err: any) {
          console.error('Fehler bei der E-Mail-Verifizierung:', err);
          setError('Es gab ein Problem bei der Verifizierung Ihrer E-Mail. Bitte versuchen Sie es erneut.');
        }
      } else {
        // Standardweiterleitung nach erfolgreicher Anmeldung
        const intendedPath = location.state?.from?.pathname || '/dashboard';
        navigate(intendedPath, { replace: true });
      }
    } catch (err: any) {
      console.error('Login fehlgeschlagen:', err);

      switch (err.code) {
        case 'auth/invalid-credential':
        case 'auth/wrong-password':
        case 'auth/user-not-found':
          setError('Ungültige E-Mail oder Passwort');
          break;
        case 'auth/too-many-requests':
          setError('Zu viele fehlgeschlagene Anmeldeversuche. Bitte versuchen Sie es später erneut.');
          break;
        case 'auth/user-disabled':
          setError('Ihr Konto wurde deaktiviert. Bitte kontaktieren Sie den Administrator.');
          break;
        default:
          if (err.message?.includes('must be approved')) {
            setError('Ihr Konto muss noch von einem Administrator freigeschaltet werden.');
          } else {
            setError(err.message || 'Ein Fehler ist aufgetreten. Bitte versuchen Sie es erneut.');
          }
      }
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target;
    console.log('Feld geändert:', name, type === 'checkbox' ? checked : value);

    setError('');
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
  };

  return (
    <div className="w-full max-w-md mx-auto px-4 sm:px-0">
      <ThemeToggle />
      <h2 className="text-xl sm:text-2xl font-bold text-center text-gray-900 dark:text-white mb-6 sm:mb-8">
        Willkommen zurück
      </h2>

      {message && (
        <div className="rounded-md bg-green-50 dark:bg-green-900/50 p-4 mb-4">
          <div className="flex">
            <div className="ml-3">
              <h3 className="text-sm font-medium text-green-800 dark:text-green-200">{message}</h3>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-md bg-red-50 dark:bg-red-900/50 p-4 mb-4">
          <div className="flex">
            <div className="ml-3">
              <h3 className="text-sm font-medium text-red-800 dark:text-red-200">{error}</h3>
            </div>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4 sm:space-y-6">
        <div>
          <label htmlFor="email" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
            E-Mail
          </label>
          <div className="mt-1 relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Mail className="h-5 w-5 text-gray-400 dark:text-gray-500" />
            </div>
            <input
              id="email"
              type="email"
              name="email"
              value={formData.email}
              onChange={handleChange}
              className="block w-full pl-10 pr-3 py-2 sm:py-3 border border-gray-300 dark:border-gray-600 rounded-md text-gray-900 dark:text-white bg-white dark:bg-gray-700 placeholder-gray-500 dark:placeholder-gray-400 focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 text-base sm:text-sm"
              placeholder="ihre@email.de"
              required
              disabled={loading}
              autoComplete="email"
            />
          </div>
        </div>

        <div>
          <label htmlFor="password" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
            Passwort
          </label>
          <div className="mt-1 relative">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Lock className="h-5 w-5 text-gray-400 dark:text-gray-500" />
            </div>
            <input
              id="password"
              type="password"
              name="password"
              value={formData.password}
              onChange={handleChange}
              className="block w-full pl-10 pr-3 py-2 sm:py-3 border border-gray-300 dark:border-gray-600 rounded-md text-gray-900 dark:text-white bg-white dark:bg-gray-700 placeholder-gray-500 dark:placeholder-gray-400 focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 text-base sm:text-sm"
              placeholder="••••••••"
              required
              disabled={loading}
              autoComplete="current-password"
            />
          </div>
        </div>

        <div className="flex items-center justify-between">
          <div className="flex items-center">
            <input
              id="rememberMe"
              name="rememberMe"
              type="checkbox"
              checked={formData.rememberMe}
              onChange={handleChange}
              className="h-4 w-4 rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500 dark:bg-gray-700"
              disabled={loading}
            />
            <label htmlFor="rememberMe" className="ml-2 block text-sm text-gray-900 dark:text-gray-300">
              Angemeldet bleiben
            </label>
          </div>
        </div>

        <div className="pt-2">
          <button
            type="submit"
            disabled={loading}
            className={`w-full flex justify-center py-3 px-4 border border-transparent rounded-md shadow-sm text-base sm:text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-offset-gray-800 ${
              loading ? 'opacity-75 cursor-not-allowed' : ''
            }`}
          >
            {loading ? 'Anmeldung...' : 'Anmelden'}
          </button>
        </div>

        <div className="text-sm text-center pt-4">
          <span className="text-gray-600 dark:text-gray-400">Noch kein Konto? </span>
          <Link 
            to="/register" 
            className="font-medium text-indigo-600 hover:text-indigo-500 dark:text-indigo-400 dark:hover:text-indigo-300"
          >
            Hier registrieren
          </Link>
        </div>
      </form>
    </div>
  );
};
