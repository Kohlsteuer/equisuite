import { useEffect, useState } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Menu } from 'lucide-react';
import { MoreSheet } from './MoreSheet';
import { NAV } from './navigation';

const TABS = [NAV.home, NAV.bookings, NAV.horses, NAV.notifications];
const MORE = [NAV.facilities, NAV.members, NAV.settings];

const tab = (active: boolean) => `flex min-w-0 flex-1 flex-col items-center gap-1 rounded-md py-2 text-xs transition active:scale-95 active:bg-gray-100 dark:active:bg-gray-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${active
  ? 'font-semibold text-indigo-600 dark:text-indigo-300'
  : 'font-medium text-gray-600 dark:text-gray-400'}`;

/** Navigation am unteren Rand auf Handy und Tablet */
export const BottomNav = () => {
  const { pathname } = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);

  // Nur beim Zurückgehen. Links im Menü schließen es selbst. An pathname gekoppelt würde ein schon wieder
  // geöffnetes Menü zuklappen, sobald eine langsam ladende Seite fertig ist.
  useEffect(() => {
    const close = () => setMoreOpen(false);
    window.addEventListener('popstate', close);
    return () => window.removeEventListener('popstate', close);
  }, []);

  return (
    <>
      <nav aria-label="Hauptmenü" className="fixed inset-x-0 bottom-0 z-20 border-t border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800 lg:hidden">
        <div className="mx-auto flex h-nav max-w-xl items-start px-2 pt-1.5">
          {TABS.map(({ icon: Icon, label, to, ...rest }) => (
            <NavLink key={to} to={to} end={'exact' in rest} className={({ isActive }) => tab(isActive)}>
              <Icon className="h-6 w-6" />
              {label}
            </NavLink>
          ))}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={moreOpen}
            className={tab(MORE.some(({ to }) => pathname.startsWith(to)))}
          >
            <Menu className="h-6 w-6" />
            Mehr
          </button>
        </div>
      </nav>
      {moreOpen && <MoreSheet items={MORE} onClose={() => setMoreOpen(false)} />}
    </>
  );
};
