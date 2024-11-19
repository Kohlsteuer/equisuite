import React, { useState, useEffect } from 'react';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { db } from '../../../lib/firebase';
import { useAuth } from '../../../contexts/AuthContext';
import { Bell, Clock, Calendar, Carrot, Building2 } from 'lucide-react';

interface NotificationPreferences {
  enabled: boolean;
  bookings: {
    newBookings: boolean;
    bookingConfirmations: boolean;
    bookingCancellations: boolean;
    bookingReminders: boolean;
    reminderHours: number;
  };
  horses: {
    coRiderRequests: boolean;
    coRiderUpdates: boolean;
    vetReminders: boolean;
    farrierReminders: boolean;
    reminderDays: number;
  };
  facilities: {
    maintenance: boolean;
    availability: boolean;
    blockedTimes: boolean;
  };
  system: {
    announcements: boolean;
    featureUpdates: boolean;
    maintenanceMode: boolean;
  };
}

const DEFAULT_PREFERENCES: NotificationPreferences = {
  enabled: true,
  bookings: {
    newBookings: true,
    bookingConfirmations: true,
    bookingCancellations: true,
    bookingReminders: true,
    reminderHours: 24
  },
  horses: {
    coRiderRequests: true,
    coRiderUpdates: true,
    vetReminders: true,
    farrierReminders: true,
    reminderDays: 3
  },
  facilities: {
    maintenance: true,
    availability: true,
    blockedTimes: true
  },
  system: {
    announcements: true,
    featureUpdates: true,
    maintenanceMode: true
  }
};

export const NotificationPreferences = () => {
  const { user } = useAuth();
  const [preferences, setPreferences] = useState<NotificationPreferences>(DEFAULT_PREFERENCES);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    const loadPreferences = async () => {
      if (!user) return;

      try {
        const prefsDoc = await getDoc(doc(db, 'users', user.uid));
        if (prefsDoc.exists() && prefsDoc.data().notificationPreferences) {
          setPreferences(prefsDoc.data().notificationPreferences);
        }
      } catch (error) {
        console.error('Error loading preferences:', error);
        setError('Einstellungen konnten nicht geladen werden');
      } finally {
        setLoading(false);
      }
    };

    loadPreferences();
  }, [user]);

  const handleSave = async () => {
    if (!user) return;

    setSaving(true);
    setError(null);
    setSuccess(null);

    try {
      await updateDoc(doc(db, 'users', user.uid), {
        notificationPreferences: preferences
      });
      setSuccess('Einstellungen wurden gespeichert');
    } catch (error) {
      console.error('Error saving preferences:', error);
      setError('Einstellungen konnten nicht gespeichert werden');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div>Lädt...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium text-gray-900 dark:text-white flex items-center">
          <Bell className="h-5 w-5 mr-2" />
          Benachrichtigungseinstellungen
        </h3>

        <div className="mt-6 space-y-6">
          {/* Global Toggle */}
          <div className="flex items-center justify-between">
            <div className="flex-grow flex flex-col">
              <span className="text-sm font-medium text-gray-900 dark:text-white">
                Push-Benachrichtigungen
              </span>
              <span className="text-sm text-gray-500 dark:text-gray-400">
                Alle Push-Benachrichtigungen aktivieren oder deaktivieren
              </span>
            </div>
            <button
              onClick={() => setPreferences(prev => ({ ...prev, enabled: !prev.enabled }))}
              className={`
                relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent 
                transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2
                ${preferences.enabled ? 'bg-indigo-600' : 'bg-gray-200'}
              `}
            >
              <span
                className={`
                  pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 
                  transition duration-200 ease-in-out
                  ${preferences.enabled ? 'translate-x-5' : 'translate-x-0'}
                `}
              />
            </button>
          </div>

          {preferences.enabled && (
            <>
              {/* Booking Notifications */}
              <div className="border-t border-gray-200 dark:border-gray-700 pt-6">
                <div className="flex items-center mb-4">
                  <Calendar className="h-5 w-5 text-gray-400 mr-2" />
                  <h4 className="text-sm font-medium text-gray-900 dark:text-white">Buchungen</h4>
                </div>
                <div className="space-y-4 ml-7">
                  <label className="flex items-center">
                    <input
                      type="checkbox"
                      checked={preferences.bookings.newBookings}
                      onChange={(e) => setPreferences(prev => ({
                        ...prev,
                        bookings: { ...prev.bookings, newBookings: e.target.checked }
                      }))}
                      className="rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="ml-2 text-sm text-gray-700 dark:text-gray-300">
                      Neue Buchungen
                    </span>
                  </label>

                  <label className="flex items-center">
                    <input
                      type="checkbox"
                      checked={preferences.bookings.bookingConfirmations}
                      onChange={(e) => setPreferences(prev => ({
                        ...prev,
                        bookings: { ...prev.bookings, bookingConfirmations: e.target.checked }
                      }))}
                      className="rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="ml-2 text-sm text-gray-700 dark:text-gray-300">
                      Buchungsbestätigungen
                    </span>
                  </label>

                  <label className="flex items-center">
                    <input
                      type="checkbox"
                      checked={preferences.bookings.bookingCancellations}
                      onChange={(e) => setPreferences(prev => ({
                        ...prev,
                        bookings: { ...prev.bookings, bookingCancellations: e.target.checked }
                      }))}
                      className="rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="ml-2 text-sm text-gray-700 dark:text-gray-300">
                      Stornierungen
                    </span>
                  </label>

                  <div className="flex items-center">
                    <input
                      type="checkbox"
                      checked={preferences.bookings.bookingReminders}
                      onChange={(e) => setPreferences(prev => ({
                        ...prev,
                        bookings: { ...prev.bookings, bookingReminders: e.target.checked }
                      }))}
                      className="rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="ml-2 text-sm text-gray-700 dark:text-gray-300">
                      Erinnerungen
                    </span>
                    {preferences.bookings.bookingReminders && (
                      <div className="ml-4">
                        <select
                          value={preferences.bookings.reminderHours}
                          onChange={(e) => setPreferences(prev => ({
                            ...prev,
                            bookings: { ...prev.bookings, reminderHours: parseInt(e.target.value) }
                          }))}
                          className="rounded-md border-gray-300 dark:border-gray-600 text-sm focus:ring-indigo-500 focus:border-indigo-500 dark:bg-gray-700 dark:text-white"
                        >
                          <option value={12}>12 Stunden vorher</option>
                          <option value={24}>24 Stunden vorher</option>
                          <option value={48}>2 Tage vorher</option>
                        </select>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Horse Notifications */}
              <div className="border-t border-gray-200 dark:border-gray-700 pt-6">
                <div className="flex items-center mb-4">
                  <Carrot className="h-5 w-5 text-gray-400 mr-2" />
                  <h4 className="text-sm font-medium text-gray-900 dark:text-white">Pferde</h4>
                </div>
                <div className="space-y-4 ml-7">
                  <label className="flex items-center">
                    <input
                      type="checkbox"
                      checked={preferences.horses.coRiderRequests}
                      onChange={(e) => setPreferences(prev => ({
                        ...prev,
                        horses: { ...prev.horses, coRiderRequests: e.target.checked }
                      }))}
                      className="rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="ml-2 text-sm text-gray-700 dark:text-gray-300">
                      Reitbeteiligungsanfragen
                    </span>
                  </label>

                  <label className="flex items-center">
                    <input
                      type="checkbox"
                      checked={preferences.horses.coRiderUpdates}
                      onChange={(e) => setPreferences(prev => ({
                        ...prev,
                        horses: { ...prev.horses, coRiderUpdates: e.target.checked }
                      }))}
                      className="rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="ml-2 text-sm text-gray-700 dark:text-gray-300">
                      Status-Updates für Reitbeteiligungen
                    </span>
                  </label>

                  <div className="flex items-center">
                    <input
                      type="checkbox"
                      checked={preferences.horses.vetReminders}
                      onChange={(e) => setPreferences(prev => ({
                        ...prev,
                        horses: { ...prev.horses, vetReminders: e.target.checked }
                      }))}
                      className="rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="ml-2 text-sm text-gray-700 dark:text-gray-300">
                      Tierarzttermine
                    </span>
                  </div>

                  <div className="flex items-center">
                    <input
                      type="checkbox"
                      checked={preferences.horses.farrierReminders}
                      onChange={(e) => setPreferences(prev => ({
                        ...prev,
                        horses: { ...prev.horses, farrierReminders: e.target.checked }
                      }))}
                      className="rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="ml-2 text-sm text-gray-700 dark:text-gray-300">
                      Hufschmiedtermine
                    </span>
                  </div>

                  {(preferences.horses.vetReminders || preferences.horses.farrierReminders) && (
                    <div className="flex items-center ml-6">
                      <Clock className="h-4 w-4 text-gray-400 mr-2" />
                      <select
                        value={preferences.horses.reminderDays}
                        onChange={(e) => setPreferences(prev => ({
                          ...prev,
                          horses: { ...prev.horses, reminderDays: parseInt(e.target.value) }
                        }))}
                        className="rounded-md border-gray-300 dark:border-gray-600 text-sm focus:ring-indigo-500 focus:border-indigo-500 dark:bg-gray-700 dark:text-white"
                      >
                        <option value={1}>1 Tag vorher</option>
                        <option value={3}>3 Tage vorher</option>
                        <option value={7}>1 Woche vorher</option>
                      </select>
                    </div>
                  )}
                </div>
              </div>

              {/* Facility Notifications */}
              <div className="border-t border-gray-200 dark:border-gray-700 pt-6">
                <div className="flex items-center mb-4">
                  <Building2 className="h-5 w-5 text-gray-400 mr-2" />
                  <h4 className="text-sm font-medium text-gray-900 dark:text-white">Anlagen</h4>
                </div>
                <div className="space-y-4 ml-7">
                  <label className="flex items-center">
                    <input
                      type="checkbox"
                      checked={preferences.facilities.maintenance}
                      onChange={(e) => setPreferences(prev => ({
                        ...prev,
                        facilities: { ...prev.facilities, maintenance: e.target.checked }
                      }))}
                      className="rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="ml-2 text-sm text-gray-700 dark:text-gray-300">
                      Wartungsarbeiten
                    </span>
                  </label>

                  <label className="flex items-center">
                    <input
                      type="checkbox"
                      checked={preferences.facilities.availability}
                      onChange={(e) => setPreferences(prev => ({
                        ...prev,
                        facilities: { ...prev.facilities, availability: e.target.checked }
                      }))}
                      className="rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="ml-2 text-sm text-gray-700 dark:text-gray-300">
                      Verfügbarkeitsänderungen
                    </span>
                  </label>

                  <label className="flex items-center">
                    <input
                      type="checkbox"
                      checked={preferences.facilities.blockedTimes}
                      onChange={(e) => setPreferences(prev => ({
                        ...prev,
                        facilities: { ...prev.facilities, blockedTimes: e.target.checked }
                      }))}
                      className="rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="ml-2 text-sm text-gray-700 dark:text-gray-300">
                      Neue Sperrzeiten
                    </span>
                  </label>
                </div>
              </div>

              {/* System Notifications */}
              <div className="border-t border-gray-200 dark:border-gray-700 pt-6">
                <div className="flex items-center mb-4">
                  <Bell className="h-5 w-5 text-gray-400 mr-2" />
                  <h4 className="text-sm font-medium text-gray-900 dark:text-white">System</h4>
                </div>
                <div className="space-y-4 ml-7">
                  <label className="flex items-center">
                    <input
                      type="checkbox"
                      checked={preferences.system.announcements}
                      onChange={(e) => setPreferences(prev => ({
                        ...prev,
                        system: { ...prev.system, announcements: e.target.checked }
                      }))}
                      className="rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="ml-2 text-sm text-gray-700 dark:text-gray-300">
                      Wichtige Ankündigungen
                    </span>
                  </label>

                  <label className="flex items-center">
                    <input
                      type="checkbox"
                      checked={preferences.system.featureUpdates}
                      onChange={(e) => setPreferences(prev => ({
                        ...prev,
                        system: { ...prev.system, featureUpdates: e.target.checked }
                      }))}
                      className="rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="ml-2 text-sm text-gray-700 dark:text-gray-300">
                      Neue Funktionen
                    </span>
                  </label>

                  <label className="flex items-center">
                    <input
                      type="checkbox"
                      checked={preferences.system.maintenanceMode}
                      onChange={(e) => setPreferences(prev => ({
                        ...prev,
                        system: { ...prev.system, maintenanceMode: e.target.checked }
                      }))}
                      className="rounded border-gray-300 dark:border-gray-600 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="ml-2 text-sm text-gray-700 dark:text-gray-300">
                      Wartungsmodus
                    </span>
                  </label>
                </div>
              </div>
            </>
          )}

          {error && (
            <div className="rounded-md bg-red-50 dark:bg-red-900/50 p-4">
              <p className="text-sm text-red-700 dark:text-red-200">{error}</p>
            </div>
          )}

          {success && (
            <div className="rounded-md bg-green-50 dark:bg-green-900/50 p-4">
              <p className="text-sm text-green-700 dark:text-green-200">{success}</p>
            </div>
          )}

          <div className="pt-6 border-t border-gray-200 dark:border-gray-700">
            <button
              onClick={handleSave}
              disabled={saving}
              className="inline-flex justify-center py-2 px-4 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50"
            >
              {saving ? 'Wird gespeichert...' : 'Einstellungen speichern'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};