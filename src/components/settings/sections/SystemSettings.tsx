import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { useUserRole } from '../../../hooks/useUserRole';

export const SystemSettings = () => {
  const { isManager } = useUserRole();
  const [bookingRules, setBookingRules] = React.useState({
    maxBookingsPerDay: 3,
    maxBookingDuration: 120,
    minBookingNotice: 60,
    maxAdvanceBooking: 14
  });

  if (!isManager) {
    return (
      <div className="rounded-md bg-yellow-50 dark:bg-yellow-900/50 p-4">
        <div className="flex">
          <div className="flex-shrink-0">
            <AlertTriangle className="h-5 w-5 text-yellow-400" />
          </div>
          <div className="ml-3">
            <h3 className="text-sm font-medium text-yellow-800 dark:text-yellow-300">
              Zugriff verweigert
            </h3>
            <p className="mt-2 text-sm text-yellow-700 dark:text-yellow-200">
              Sie haben keine Berechtigung, diese Einstellungen zu ändern.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium text-gray-900 dark:text-white">
          Buchungsregeln
        </h3>
        <div className="mt-6 grid grid-cols-1 gap-y-6 gap-x-4 sm:grid-cols-2">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              Maximale Buchungen pro Tag
            </label>
            <input
              type="number"
              min="1"
              value={bookingRules.maxBookingsPerDay}
              onChange={(e) => setBookingRules(prev => ({ ...prev, maxBookingsPerDay: parseInt(e.target.value) }))}
              className="mt-1 block w-full rounded-md border-gray-300 dark:border-gray-600 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              Maximale Buchungsdauer (Minuten)
            </label>
            <input
              type="number"
              min="30"
              step="30"
              value={bookingRules.maxBookingDuration}
              onChange={(e) => setBookingRules(prev => ({ ...prev, maxBookingDuration: parseInt(e.target.value) }))}
              className="mt-1 block w-full rounded-md border-gray-300 dark:border-gray-600 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              Mindestvorlaufzeit (Minuten)
            </label>
            <input
              type="number"
              min="0"
              value={bookingRules.minBookingNotice}
              onChange={(e) => setBookingRules(prev => ({ ...prev, minBookingNotice: parseInt(e.target.value) }))}
              className="mt-1 block w-full rounded-md border-gray-300 dark:border-gray-600 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              Maximaler Buchungsvorlauf (Tage)
            </label>
            <input
              type="number"
              min="1"
              value={bookingRules.maxAdvanceBooking}
              onChange={(e) => setBookingRules(prev => ({ ...prev, maxAdvanceBooking: parseInt(e.target.value) }))}
              className="mt-1 block w-full rounded-md border-gray-300 dark:border-gray-600 shadow-sm focus:border-indigo-500 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white"
            />
          </div>
        </div>
      </div>

      <div className="pt-6 border-t border-gray-200 dark:border-gray-700">
        <h3 className="text-lg font-medium text-gray-900 dark:text-white">
          Systemwartung
        </h3>
        <div className="mt-6 space-y-4">
          <button
            type="button"
            className="inline-flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
          >
            Buchungscache leeren
          </button>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Löscht den temporären Buchungscache und erzwingt eine Neusynchronisierung
          </p>

          <button
            type="button"
            className="inline-flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-red-600 hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500"
          >
            Systemwartungsmodus aktivieren
          </button>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Aktiviert den Wartungsmodus. Nur Administratoren können sich während der Wartung anmelden.
          </p>
        </div>
      </div>

      <div className="pt-6 border-t border-gray-200 dark:border-gray-700">
        <button
          type="button"
          className="inline-flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500"
        >
          Einstellungen speichern
        </button>
      </div>
    </div>
  );
};