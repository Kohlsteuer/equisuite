import { useEffect } from 'react';

/**
 * Blendet den Ladebildschirm aus index.html aus. Steht neben den Seiten in Suspense und wird
 * deshalb erst aktiv, wenn die Anmeldung geprüft und die erste Seite geladen ist.
 */
export const SplashEnd = () => {
  useEffect(() => {
    const splash = document.getElementById('splash');
    if (!splash) return;
    splash.classList.add('done');
    setTimeout(() => splash.remove(), 300);
  }, []);
  return null;
};
