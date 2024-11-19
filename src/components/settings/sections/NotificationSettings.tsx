import React, { useState } from 'react';
import { useNotifications } from '../../../contexts/NotificationContext';
import { useAuth } from '../../../contexts/AuthContext';
import { Bell, AlertCircle, CheckCircle } from 'lucide-react';
import { debugFCM } from '../../../utils/fcmDebug';

export const NotificationSettings = () => {
  const { notificationsEnabled, enableNotifications } = useNotifications();
  const { user } = useAuth();
  const [debugInfo, setDebugInfo] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleDebugCheck = async () => {
    if (!user) return;
    
    setLoading(true);
    try {
      const result = await debugFCM(user.uid);
      setDebugInfo(result);
      
      // Log detailed debug information
      if (result.success) {
        console.log('Debug Details:', {
          currentToken: result.details.currentToken,
          storedToken: result.details.storedToken
        });
      }
    } catch (error) {
      console.error('Debug check failed:', error);
      setDebugInfo({ success: false, error: error.message });
    } finally {
      setLoading(false);
    }
  };

  const handleResetNotifications = async () => {
    if (!user) return;
    
    setLoading(true);
    try {
      // Unregister existing service worker
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map(registration => registration.unregister()));
      
      // Clear browser cache
      if ('caches' in window) {
        const cacheNames = await caches.keys();
        await Promise.all(cacheNames.map(name => caches.delete(name)));
      }
      
      // Re-enable notifications
      await enableNotifications();
      
      // Run debug check
      await handleDebugCheck();
      
      alert('Benachrichtigungen wurden zurückgesetzt. Bitte laden Sie die Seite neu.');
    } catch (error) {
      console.error('Reset failed:', error);
      setDebugInfo({ success: false, error: error.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium text-gray-900 dark:text-white flex items-center">
          <Bell className="h-5 w-5 mr-2" />
          Benachrichtigungen
        </h3>
        
        <div className="mt-6">
          <div className="flex items-center justify-between">
            <div className="flex-grow flex flex-col">
              <span className="text-sm font-medium text-gray-900 dark:text-white">
                Push-Benachrichtigungen
              </span>
              <span className="text-sm text-gray-500 dark:text-gray-400">
                Erhalten Sie Push-Benachrichtigungen für wichtige Ereignisse
              </span>
            </div>
            <button
              onClick={() => enableNotifications()}
              disabled={notificationsEnabled}
              className={`
                relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent 
                transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2
                ${notificationsEnabled ? 'bg-indigo-600' : 'bg-gray-200'}
                ${notificationsEnabled ? 'cursor-not-allowed' : ''}
              `}
            >
              <span
                className={`
                  pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 
                  transition duration-200 ease-in-out
                  ${notificationsEnabled ? 'translate-x-5' : 'translate-x-0'}
                `}
              />
            </button>
          </div>

          <div className="mt-6 flex flex-wrap gap-4">
            <button
              onClick={handleDebugCheck}
              disabled={loading}
              className="inline-flex items-center px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-md shadow-sm text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700"
            >
              {loading ? 'Prüfe...' : 'Benachrichtigungen prüfen'}
            </button>

            <button
              onClick={handleResetNotifications}
              disabled={loading}
              className="inline-flex items-center px-4 py-2 border border-red-300 dark:border-red-600 rounded-md shadow-sm text-sm font-medium text-red-700 dark:text-red-300 bg-white dark:bg-gray-800 hover:bg-red-50 dark:hover:bg-red-900/50"
            >
              Benachrichtigungen zurücksetzen
            </button>
          </div>

          {debugInfo && (
            <div className="mt-4 p-4 bg-gray-50 dark:bg-gray-800 rounded-lg">
              <h4 className="text-sm font-medium text-gray-900 dark:text-white mb-2">
                Diagnose-Ergebnis
              </h4>
              
              {debugInfo.success ? (
                <div className="space-y-2">
                  <div className="flex items-center">
                    <CheckCircle className={`h-5 w-5 mr-2 ${
                      debugInfo.details.fcmSupported ? 'text-green-500' : 'text-red-500'
                    }`} />
                    <span className="text-sm text-gray-600 dark:text-gray-400">
                      FCM unterstützt: {debugInfo.details.fcmSupported ? 'Ja' : 'Nein'}
                    </span>
                  </div>

                  <div className="flex items-center">
                    <CheckCircle className={`h-5 w-5 mr-2 ${
                      debugInfo.details.notificationPermission === 'granted' ? 'text-green-500' : 'text-red-500'
                    }`} />
                    <span className="text-sm text-gray-600 dark:text-gray-400">
                      Benachrichtigungen erlaubt: {debugInfo.details.notificationPermission === 'granted' ? 'Ja' : 'Nein'}
                    </span>
                  </div>

                  <div className="flex items-center">
                    <CheckCircle className={`h-5 w-5 mr-2 ${
                      debugInfo.details.serviceWorkerRegistered ? 'text-green-500' : 'text-red-500'
                    }`} />
                    <span className="text-sm text-gray-600 dark:text-gray-400">
                      Service Worker registriert: {debugInfo.details.serviceWorkerRegistered ? 'Ja' : 'Nein'}
                    </span>
                  </div>

                  <div className="flex items-center">
                    <CheckCircle className={`h-5 w-5 mr-2 ${
                      debugInfo.details.tokenGenerated ? 'text-green-500' : 'text-red-500'
                    }`} />
                    <span className="text-sm text-gray-600 dark:text-gray-400">
                      FCM Token generiert: {debugInfo.details.tokenGenerated ? 'Ja' : 'Nein'}
                    </span>
                  </div>

                  <div className="flex items-center">
                    <CheckCircle className={`h-5 w-5 mr-2 ${
                      debugInfo.details.tokensMatch ? 'text-green-500' : 'text-red-500'
                    }`} />
                    <span className="text-sm text-gray-600 dark:text-gray-400">
                      Token korrekt gespeichert: {debugInfo.details.tokensMatch ? 'Ja' : 'Nein'}
                    </span>
                  </div>

                  {/* Detaillierte Token-Informationen für Debugging */}
                  <div className="mt-4 p-4 bg-gray-100 dark:bg-gray-700 rounded-lg text-xs font-mono overflow-x-auto">
                    <p className="text-gray-700 dark:text-gray-300">Current Token:</p>
                    <p className="text-gray-600 dark:text-gray-400 break-all">{debugInfo.details.currentToken}</p>
                    <p className="mt-2 text-gray-700 dark:text-gray-300">Stored Token:</p>
                    <p className="text-gray-600 dark:text-gray-400 break-all">{debugInfo.details.storedToken}</p>
                  </div>
                </div>
              ) : (
                <div className="flex items-center text-red-600 dark:text-red-400">
                  <AlertCircle className="h-5 w-5 mr-2" />
                  <span className="text-sm">
                    Fehler bei der Prüfung: {debugInfo.error}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};