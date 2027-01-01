import React, { createContext, useContext, useEffect, useState } from 'react';
import { useAuth } from './AuthContext';
import { registerPush, restorePush, unregisterPush } from '../lib/push';

interface NotificationContextType {
  /** true, wenn dieses Gerät für Push angemeldet ist */
  notificationsEnabled: boolean;
  /** true, sobald nach dem Start feststeht, ob Push auf diesem Gerät läuft */
  notificationsChecked: boolean;
  enableNotifications: () => Promise<void>;
  disableNotifications: () => Promise<void>;
}

const NotificationContext = createContext<NotificationContextType>({
  notificationsEnabled: false,
  notificationsChecked: false,
  enableNotifications: async () => {},
  disableNotifications: async () => {}
});

export const NotificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, needsTermsAcceptance } = useAuth();
  const [notificationsEnabled, setNotificationsEnabled] = useState(false);
  const [notificationsChecked, setNotificationsChecked] = useState(false);

  // Push nach dem Start im Hintergrund wiederherstellen.
  // Um Erlaubnis gefragt wird nur nach einem Tipp (PushPrompt oder Einstellungen).
  useEffect(() => {
    setNotificationsEnabled(false);
    setNotificationsChecked(false);
    if (!user || needsTermsAcceptance) return;
    let active = true;
    restorePush(user.uid)
      .catch(() => false)
      .then(enabled => {
        if (!active) return;
        setNotificationsEnabled(enabled);
        setNotificationsChecked(true);
      });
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
    <NotificationContext.Provider value={{ notificationsEnabled, notificationsChecked, enableNotifications, disableNotifications }}>
      {children}
    </NotificationContext.Provider>
  );
};

export const useNotifications = () => useContext(NotificationContext);
