import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showClose?: boolean;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  footer,
  size = 'md',
  showClose = true
}) => {
  const [isMobile, setIsMobile] = useState(window.innerWidth < 640);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth < 640);
    };

    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const sizeClasses = {
    sm: 'sm:max-w-md',
    md: 'sm:max-w-2xl',
    lg: 'sm:max-w-4xl',
    xl: 'sm:max-w-7xl'
  };

  return (
    <div className="fixed inset-0 !mt-0 bg-gray-950/60 z-50">
      <div className="h-full sm:h-auto sm:min-h-full sm:p-6 flex items-stretch sm:items-center justify-center">
        <div className={`
          w-full h-full sm:h-auto
          ${isMobile ? '' : sizeClasses[size]}
          bg-white dark:bg-gray-800
          ${isMobile ? '' : 'rounded-lg shadow-xl'}
          flex flex-col
          max-h-full sm:max-h-[calc(100vh-3rem)]
          relative
        `}>
          {/* Header - Fixed at top */}
          <div className="flex-shrink-0 flex justify-between items-center p-4 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 sticky top-0 z-10">
            <h3 className="text-lg font-bold text-gray-900 dark:text-white truncate pr-8">
              {title}
            </h3>
            {showClose && (
              <button 
                onClick={onClose}
                aria-label="Fenster schließen"
                className="absolute right-2 inline-flex h-11 w-11 items-center justify-center rounded-md text-gray-500 transition active:bg-gray-100 dark:text-gray-400 dark:active:bg-gray-700"
              >
                <X className="h-6 w-6" />
              </button>
            )}
          </div>

          {/* Content - Scrollable */}
          <div className="flex-1 overflow-y-auto overscroll-contain p-4">
            {children}
          </div>

          {/* Footer - Fixed at bottom */}
          {footer && (
            <div className="flex-shrink-0 p-4 bg-gray-50 dark:bg-gray-700 border-t border-gray-200 dark:border-gray-600 sticky bottom-0">
              {footer}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};