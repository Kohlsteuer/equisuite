import React from 'react';
import { openFeedback } from '../../lib/feedback';
import { X, AlertCircle, CheckCircle } from 'lucide-react';

interface ErrorModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  message: string;
  variant?: 'error' | 'success';
}

export const ErrorModal: React.FC<ErrorModalProps> = ({
  isOpen,
  onClose,
  title,
  message,
  variant = 'error'
}) => {
  if (!isOpen) return null;

  const success = variant === 'success';
  const Icon = success ? CheckCircle : AlertCircle;

  return (
    <div role="alertdialog" aria-label={title} className="fixed inset-0 !mt-0 bg-gray-950/60 flex items-center justify-center p-4 z-[100000]">
      <div className="bg-white dark:bg-gray-800 rounded-lg max-w-md w-full">
        <div className={`flex justify-between items-center p-4 border-b rounded-t-lg ${success
          ? 'border-green-100 dark:border-green-900 bg-green-50 dark:bg-green-900/50'
          : 'border-red-100 dark:border-red-900 bg-red-50 dark:bg-red-900/50'}`}>
          <div className="flex items-center space-x-2">
            <Icon className={`h-6 w-6 ${success ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}`} />
            <h3 className={`text-lg font-medium ${success ? 'text-green-900 dark:text-green-100' : 'text-red-900 dark:text-red-100'}`}>{title}</h3>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-500 dark:text-gray-500 dark:hover:text-gray-400">
            <X className="h-6 w-6" />
          </button>
        </div>

        <div className="p-6">
          <p className="text-gray-700 dark:text-gray-300">{message}</p>
          
          <div className="mt-6 flex items-center justify-end gap-2">
            {!success && (
              <button
                type="button"
                onClick={() => { onClose(); openFeedback(message); }}
                className="min-h-[44px] rounded-md px-4 text-sm font-semibold text-indigo-600 active:scale-95 active:bg-indigo-100 transition dark:text-indigo-300 dark:active:bg-indigo-900"
              >
                Problem melden
              </button>
            )}
            <button
              onClick={onClose}
              className="px-4 py-2 bg-gray-100 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-md hover:bg-gray-200 dark:hover:bg-gray-600 active:scale-95 transition"
            >
              Schließen
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

