// src/components/bookings/WaitlistModal.tsx
import React from 'react';
import { X } from 'lucide-react';

interface WaitlistModalProps {
  isOpen: boolean;
  onClose: () => void;
  horse: {
    id: string;
    name: string;
    owner: {
      email: string;
    };
  } | null;
  onAddToWaitlist: () => Promise<void>;
}

export const WaitlistModal: React.FC<WaitlistModalProps> = ({
  isOpen,
  onClose,
  horse,
  onAddToWaitlist,
}) => {
  if (!isOpen || !horse) return null;

  return (
    <div className="fixed inset-0 bg-gray-500 bg-opacity-75 z-50 flex items-center justify-center">
      <div className="w-full max-w-md bg-white dark:bg-gray-800 rounded-lg shadow-xl p-6">
        {/* Header */}
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-medium text-gray-900 dark:text-white">Auf Warteliste setzen</h3>
          <button 
            onClick={onClose}
            className="text-gray-400 hover:text-gray-500 dark:hover:text-gray-300 transition-colors"
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        {/* Content */}
        <div className="mb-4">
          <p className="text-sm text-gray-700 dark:text-gray-300">
            Möchten Sie das Pferd <strong>{horse.name}</strong> auf die Warteliste setzen?
          </p>
          <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
            Besitzer: {horse.owner.email}
          </p>
        </div>

        {/* Buttons */}
        <div className="flex justify-end space-x-2">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-gray-300 dark:bg-gray-600 text-gray-700 dark:text-gray-200 rounded-md hover:bg-gray-400 dark:hover:bg-gray-500 transition-colors"
          >
            Abbrechen
          </button>
          <button
            onClick={onAddToWaitlist}
            className="px-4 py-2 bg-indigo-600 dark:bg-indigo-500 text-white rounded-md hover:bg-indigo-700 dark:hover:bg-indigo-600 transition-colors"
          >
            Auf Warteliste setzen
          </button>
        </div>
      </div>
    </div>
  );
};
