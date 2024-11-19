import React from 'react';
import { Shield, Key, Download } from 'lucide-react';

export const SecuritySettings = () => {
  const [twoFactorEnabled, setTwoFactorEnabled] = React.useState(false);
  const [activeSessions] = React.useState([
    {
      id: 1,
      device: 'Chrome auf Windows',
      location: 'Berlin, Deutschland',
      lastActive: '2024-03-14T10:30:00'
    },
    {
      id: 2,
      device: 'Safari auf iPhone',
      location: 'Hamburg, Deutschland',
      lastActive: '2024-03-14T09:15:00'
    }
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium text-gray-900 dark:text-white flex items-center">
          <Shield className="h-5 w-5 mr-2" />
          Sicherheit
        </h3>
        
        <div className="mt-6">
          <div className="flex items-center justify-between">
            <div className="flex-grow flex flex-col">
              <span className="text-sm font-medium text-gray-900 dark:text-white">
                Zwei-Faktor-Authentifizierung
              </span>
              <span className="text-sm text-gray-500 dark:text-gray-400">
                Zusätzliche Sicherheitsebene für Ihr Konto
              </span>
            </div>
            <button
              onClick={() => setTwoFactorEnabled(!twoFactorEnabled)}
              className={`
                relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent 
                transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2
                ${twoFactorEnabled ? 'bg-indigo-600' : 'bg-gray-200'}
              `}
            >
              <span
                className={`
                  pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 
                  transition duration-200 ease-in-out
                  ${twoFactorEnabled ? 'translate-x-5' : 'translate-x-0'}
                `}
              />
            </button>
          </div>
        </div>
      </div>

      <div className="pt-6 border-t border-gray-200 dark:border-gray-700">
        <h3 className="text-lg font-medium text-gray-900 dark:text-white flex items-center">
          <Key className="h-5 w-5 mr-2" />
          Aktive Sitzungen
        </h3>
        
        <div className="mt-6 space-y-4">
          {activeSessions.map((session) => (
            <div 
              key={session.id}
              className="bg-gray-50 dark:bg-gray-700/50 rounded-lg p-4 flex items-center justify-between"
            >
              <div>
                <p className="text-sm font-medium text-gray-900 dark:text-white">
                  {session.device}
                </p>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  {session.location} · Zuletzt aktiv: {new Date(session.lastActive).toLocaleString()}
                </p>
              </div>
              <button
                className="text-sm text-red-600 hover:text-red-500 dark:text-red-400 dark:hover:text-red-300"
              >
                Beenden
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="pt-6 border-t border-gray-200 dark:border-gray-700">
        <h3 className="text-lg font-medium text-gray-900 dark:text-white flex items-center">
          <Download className="h-5 w-5 mr-2" />
          Datenexport
        </h3>
        
        <div className="mt-6">
          <button
            className="inline-flex items-center px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
          >
            <Download className="h-4 w-4 mr-2" />
            Meine Daten herunterladen
          </button>
          <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
            Laden Sie eine Kopie Ihrer persönlichen Daten herunter, einschließlich Profil, Buchungen und Einstellungen
          </p>
        </div>
      </div>
    </div>
  );
};