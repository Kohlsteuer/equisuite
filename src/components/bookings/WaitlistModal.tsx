// src/components/bookings/WaitlistModal.tsx

import React from 'react';
import { X } from 'lucide-react';

interface WaitlistModalProps {
  isOpen: boolean;
  onClose: () => void;
  horse: any;
  onAddToWaitlist: () => void;
}

export const WaitlistModal: React.FC<WaitlistModalProps> = ({
  isOpen,
  onClose,
  horse,
  onAddToWaitlist
}) => {
  if (!isOpen || !horse) return null;

  return (
    <div className="fixed inset-0 bg-gray-500 bg-opacity-75 z-60 flex items-center justify-center">
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl w-full max-w-md p-6">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-medium text-gray-900 dark:text-white">Auf Warteliste setzen</h3>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-gray-500 dark:hover:text-gray-300 transition-colors"
          >
            <X className="h-6 w-6" />
          </button>
        </div>
        <p className="text-sm text-gray-700 dark:text-gray-300 mb-4">
          Möchten Sie sich auf die Warteliste für <strong>{horse.name}</strong> setzen lassen?
        </p>
        <div className="flex justify-end space-x-2">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-gray-300 dark:bg-gray-600 text-gray-700 dark:text-gray-200 rounded-md hover:bg-gray-400 dark:hover:bg-gray-500 transition-colors"
          >
            Abbrechen
          </button>
          <button
            onClick={onAddToWaitlist}
            className="px-4 py-2 bg-yellow-600 dark:bg-yellow-500 text-white rounded-md hover:bg-yellow-700 dark:hover:bg-yellow-600 transition-colors"
          >
            Auf Warteliste setzen
          </button>
        </div>
      </div>
    </div>
  );
};
