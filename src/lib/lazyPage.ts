import { lazy, type ComponentType } from 'react';
import { LoadError } from '../components/common/LoadError';

const pages: Array<() => Promise<unknown>> = [];

/**
 * Nach einem Update gibt es die Programmteile der alten Version auf dem Server nicht mehr:
 * einmal neu laden holt die neue Version. Die Zeitsperre verhindert eine Schleife.
 */
const reloadOnce = () => {
  const last = Number(sessionStorage.getItem('reloadedAt') || 0);
  if (!navigator.onLine || Date.now() - last < 30_000) return false;
  sessionStorage.setItem('reloadedAt', String(Date.now()));
  window.location.reload();
  return true;
};

/** Programmteil erst bei Bedarf laden. */
export const lazyComponent = <P extends object>(load: () => Promise<ComponentType<P>>) =>
  lazy(async (): Promise<{ default: ComponentType<P> }> => {
    try {
      return { default: await load() };
    } catch (error) {
      console.error('Programmteil konnte nicht geladen werden:', error);
      if (reloadOnce()) return new Promise<never>(() => undefined); // Ladeanzeige bis zum Neuladen
      return { default: LoadError };
    }
  });

/** Wie lazyComponent, wird zusätzlich von preloadPages vorgeladen. */
export const lazyPage = (load: () => Promise<ComponentType>) => {
  pages.push(load);
  return lazyComponent(load);
};

/** Übrige Seiten kurz nach dem Start vorladen, damit der Wechsel sofort geht. */
export const preloadPages = () => {
  const run = () => pages.forEach((load) => load().catch(() => undefined));
  const timer = setTimeout(() => ('requestIdleCallback' in window ? requestIdleCallback(run) : run()), 2000);
  return () => clearTimeout(timer);
};
