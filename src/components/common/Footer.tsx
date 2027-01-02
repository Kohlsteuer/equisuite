import React from 'react';
import { Link, useLocation } from 'react-router-dom';

export const Footer = () => {
  // Platz für die untere Navigation auf Handy und Tablet
  const withNav = useLocation().pathname.startsWith('/dashboard');

  return (
    <footer className={`bg-white dark:bg-gray-800 border-t border-gray-200 dark:border-gray-700 ${withNav ? 'pb-nav lg:pb-0 lg:pl-64' : ''}`}>
      <div className="max-w-7xl mx-auto py-4 px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row justify-between items-center">
          <div className="text-sm text-gray-500 dark:text-gray-400">
            © {new Date().getFullYear()} Equisuite Keultjes. Alle Rechte vorbehalten.
          </div>
          <div className="flex space-x-6 mt-4 sm:mt-0">
            <Link
              to="/impressum"
              className="text-sm text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
            >
              Impressum
            </Link>
            <Link
              to="/datenschutz"
              className="text-sm text-gray-500 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
            >
              Datenschutz
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
};
