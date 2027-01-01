import { useMemo } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useUserRole } from './useUserRole';
import { useHorsesStore } from '../lib/dataCache';
import type { Horse } from '../types/horse';

export const useHorseAccess = () => {
  const { user } = useAuth();
  const { isManager } = useUserRole();
  // Geteilter Listener: alle Komponenten nutzen dieselben Pferde-Daten
  const { horses: storeHorses, loading, error } = useHorsesStore(!!user);
  const horses = useMemo(
    () => storeHorses.map((h: any) => ({ ...h, coRiders: h.coRiders || {} })) as Horse[],
    [storeHorses]
  );

  const canManageHorse = (horse: Horse) => {
    if (!user || !horse) return false;
    if (isManager) return true;
    if (horse.owner.id === user.uid) return true;
    return horse.coRiders?.[user.uid]?.status === 'approved';
  };

  const getAccessibleHorses = () => {
    if (!user) return [];
    if (isManager) return horses;
    return horses.filter(horse => 
      horse.owner.id === user.uid || 
      horse.coRiders?.[user.uid]?.status === 'approved'
    );
  };

  const getOwnedHorses = () => {
    if (!user) return [];
    return horses.filter(horse => horse.owner.id === user.uid);
  };

  const getCoRiderHorses = () => {
    if (!user) return [];
    return horses.filter(horse => 
      horse.coRiders?.[user.uid]?.status === 'approved'
    );
  };

  return {
    horses,
    loading,
    error,
    canManageHorse,
    getAccessibleHorses,
    getOwnedHorses,
    getCoRiderHorses
  };
};