import { useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import { Download, Heart, LogOut, MessageSquarePlus, Moon, Sun, X } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { usePWA } from '../../contexts/PWAContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useSignOut } from '../../hooks/useSignOut';
import { useUserData } from '../../hooks/useUserData';
import { openFeedback } from '../../lib/feedback';
import { NAV, TIP_URL } from './navigation';

interface Props {
  items: (typeof NAV)[keyof typeof NAV][];
  onClose: () => void;
}

const row = 'flex min-h-[52px] w-full items-center rounded-md px-3 text-left text-base font-medium transition active:scale-[0.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500';
const plain = `${row} text-gray-800 active:bg-gray-100 dark:text-gray-200 dark:active:bg-gray-700`;
const icon = 'mr-4 h-6 w-6 shrink-0 text-gray-500 dark:text-gray-400';

/** Alles, was nicht in die untere Navigation passt */
export const MoreSheet = ({ items, onClose }: Props) => {
  const { user } = useAuth();
  const { userData } = useUserData();
  const { isDarkMode, toggleDarkMode } = useTheme();
  const { canInstall, isStandalone, installApp } = usePWA();
  const signOut = useSignOut();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-gray-950/60 lg:hidden" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Mehr"
        onClick={(event) => event.stopPropagation()}
        className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-t-2xl bg-white px-4 pb-8 pt-4 dark:bg-gray-800"
      >
        <div className="mb-2 flex items-center justify-between pl-3">
          <span className="min-w-0 truncate font-heading text-lg font-bold text-gray-900 dark:text-white">{userData?.name || user?.email}</span>
          <button type="button" autoFocus onClick={onClose} aria-label="Schließen" className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-gray-500 active:bg-gray-100 dark:text-gray-400 dark:active:bg-gray-700">
            <X className="h-6 w-6" />
          </button>
        </div>

        {items.map(({ icon: Icon, label, to }) => (
          <NavLink key={to} to={to} onClick={onClose} className={({ isActive }) => (isActive ? `${row} bg-indigo-100 text-indigo-600 dark:bg-indigo-900 dark:text-indigo-200` : plain)}>
            <Icon className={icon} />
            {label}
          </NavLink>
        ))}

        <div className="my-2 border-t border-gray-200 dark:border-gray-700" />

        <button type="button" onClick={toggleDarkMode} className={plain}>
          {isDarkMode ? <Sun className={icon} /> : <Moon className={icon} />}
          {isDarkMode ? 'Helles Design' : 'Dunkles Design'}
        </button>
        {canInstall && !isStandalone && (
          <button type="button" onClick={installApp} className={plain}>
            <Download className={icon} />
            App installieren
          </button>
        )}
        <button type="button" onClick={() => { onClose(); openFeedback(); }} className={plain}>
          <MessageSquarePlus className={icon} />
          Feedback geben
        </button>
        <a href={TIP_URL} target="_blank" rel="noopener noreferrer" className={plain}>
          <Heart className={icon} />
          Trinkgeld geben
        </a>
        <button type="button" onClick={signOut} className={plain}>
          <LogOut className={icon} />
          Abmelden
        </button>
      </div>
    </div>
  );
};
