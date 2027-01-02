import { NavLink } from 'react-router-dom';
import { MessageSquarePlus } from 'lucide-react';
import { openFeedback } from '../../lib/feedback';
import { Logo } from '../common/Logo';
import { NAV } from './navigation';

/** Seitenleiste am Rechner. Auf Handy und Tablet gibt es die untere Navigation (BottomNav). */
export const Sidebar = () => (
  <div className="flex h-full flex-col border-r border-gray-200 bg-white dark:border-gray-700 dark:bg-gray-800">
    <div className="flex h-16 shrink-0 items-center px-5">
      <Logo className="h-8 w-8 text-indigo-600 dark:text-indigo-400" />
      <span className="ml-2 font-heading text-xl font-bold tracking-tight text-gray-900 dark:text-white">Equisuite</span>
    </div>
    <nav aria-label="Hauptmenü" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
      {Object.values(NAV).map(({ icon: Icon, label, to, ...rest }) => (
        <NavLink
          key={to}
          to={to}
          end={'exact' in rest}
          className={({ isActive }) => `flex items-center rounded-md px-3 py-3 text-sm transition active:scale-[0.98] ${isActive
            ? 'bg-indigo-100 font-semibold text-indigo-600 dark:bg-indigo-900 dark:text-indigo-200'
            : 'font-medium text-gray-700 hover:bg-gray-100 active:bg-gray-200 dark:text-gray-300 dark:hover:bg-gray-700 dark:active:bg-gray-600'}`}
        >
          <Icon className="mr-3 h-5 w-5 shrink-0" />
          {label}
        </NavLink>
      ))}
    </nav>
    <div className="px-3 pb-4">
      <button
        type="button"
        onClick={() => openFeedback()}
        className="flex w-full items-center rounded-md px-3 py-3 text-sm font-medium text-gray-600 transition hover:bg-gray-100 active:scale-[0.98] active:bg-gray-200 dark:text-gray-400 dark:hover:bg-gray-700 dark:active:bg-gray-600"
      >
        <MessageSquarePlus className="mr-3 h-5 w-5 shrink-0" />
        Feedback geben
      </button>
    </div>
  </div>
);
