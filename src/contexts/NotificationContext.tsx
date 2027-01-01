import React, { createContext, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { isPushOptedOut, registerPush, unregisterPush } from '../lib/push';

interface NotificationContextType {
  /** true, wenn dieses Gerät für Push angemeldet ist */
  notificationsEnabled: boolean;
  enableNotifications: () => Promise<void>;
  disableNotifications: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType>({
  notificationsEnabled: false,
  enableNotifications: async () => {},
  disableNotifications: async () => {}
});

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, needsTermsAcceptance } = useAuth();
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);

  // Ist Push schon erlaubt, das Gerät nach dem Login im Hintergrund anmelden.
  // Um Erlaubnis gefragt wird nur nach einem Tipp (PushPrompt oder Einstellungen).
  useEffect(() => {
    setNotificationsEnabled(false);
    if (!user || needsTermsAcceptance || isPushOptedOut()) return;
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    let active = true;
    registerPush(user.uid)
      .then(() => active && setNotificationsEnabled(true))
      .catch(error => console.warn('Push nicht aktiv:', error.message));
    return () => { active = false; };
  }, [user, needsTermsAcceptance]);

  const enableNotifications = async () => {
    if (!user) return;
    await registerPush(user.uid);
    setNotificationsEnabled(true);
  };

  const disableNotifications = async () => {
    if (!user) return;
    await unregisterPush(user.uid, true);
    setNotificationsEnabled(false);
  };

  return (
    <NotificationContext.Provider value={{ notificationsEnabled, enableNotifications, disableNotifications }}>
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotifications = () => useContext(NotificationContext);
