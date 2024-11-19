import React, { useState, useEffect } from 'react';
import { Download } from 'lucide-react';
import { usePWA } from '../../contexts/PWAContext';

export const InstallPrompt: React.FC = () => {
  const { canInstall, isStandalone, installApp } = usePWA();
  const [dismissed, setDismissed] = useState(false);
  const [showPrompt, setShowPrompt] = useState(false);

  useEffect(() => {
    // Check if we should show the prompt
    const shouldShow = () => {
      // Don't show if:
      // 1. Already installed/standalone
      // 2. Previously dismissed
      // 3. Installation not possible
      // 4. Running in PWA mode
      // 5. Already marked as installed
      const isPWA = window.location.href.includes('mode=pwa');
      const isInstalled = localStorage.getItem('pwaInstalled') === 'true';
      
      return canInstall && !isStandalone && !dismissed && !isPWA && !isInstalled;
    };

    setShowPrompt(shouldShow());
  }, [canInstall, isStandalone, dismissed]);

  if (!showPrompt) return null;

  return (
    <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-4 sm:w-96 bg-white dark:bg-gray-800 rounded-lg shadow-lg p-4 z-50">
      <div className="flex items-start">
        <div className="flex-shrink-0">
          <Download className="h-6 w-6 text-indigo-600 dark:text-indigo-400" />
        </div>
        <div className="ml-3 flex-1">
          <p className="text-sm font-medium text-gray-900 dark:text-white">
            App installieren
          </p>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Installieren Sie die App für ein besseres Nutzungserlebnis und schnelleren Zugriff.
          </p>
          <div className="mt-4 flex space-x-3">
            <button
              onClick={() => installApp()}
              className="inline-flex justify-center px-4 py-2 border border-transparent text-sm font-medium rounded-md shadow-sm text-white bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600"
            >
              Installieren
            </button>
            <button
              onClick={() => setDismissed(true)}
              className="inline-flex justify-center px-4 py-2 border border-gray-300 dark:border-gray-600 text-sm font-medium rounded-md text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700"
            >
              Später
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};