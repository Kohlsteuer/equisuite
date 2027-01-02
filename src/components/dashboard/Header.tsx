import { LogOut, Moon, Sun, User } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { useSignOut } from '../../hooks/useSignOut';
import { useUserData } from '../../hooks/useUserData';
import { TIP_URL } from './navigation';

const item = 'inline-flex h-10 items-center rounded-md px-3 text-sm font-medium text-gray-700 transition hover:bg-gray-100 active:scale-95 active:bg-gray-200 dark:text-gray-300 dark:hover:bg-gray-700 dark:active:bg-gray-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500';

/** Kopfzeile am Rechner. Auf Handy und Tablet übernimmt die untere Navigation (BottomNav). */
export const Header = () => {
  const { user } = useAuth();
  const { userData } = useUserData();
  const { isDarkMode, toggleDarkMode } = useTheme();
  const signOut = useSignOut();
  const themeLabel = isDarkMode ? 'Zum hellen Design wechseln' : 'Zum dunklen Design wechseln';

  return (
    <header className="sticky top-0 z-20 hidden h-16 items-center justify-end gap-1 border-b border-gray-200 bg-white px-8 dark:border-gray-700 dark:bg-gray-800 lg:flex">
      <a href={TIP_URL} target="_blank" rel="noopener noreferrer" className={item}>Trinkgeld geben</a>
      <button type="button" onClick={toggleDarkMode} className={item} title={themeLabel} aria-label={themeLabel}>
        {isDarkMode ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
      </button>
      <span className="inline-flex items-center px-3 text-sm font-medium text-gray-700 dark:text-gray-300">
        <User className="mr-2 h-5 w-5 text-gray-500 dark:text-gray-400" />
        <span className="max-w-[200px] truncate">{userData?.name || user?.email}</span>
      </span>
      <button type="button" onClick={signOut} className={item}>
        <LogOut className="mr-2 h-5 w-5" />
        Abmelden
      </button>
    </header>
  );
};
