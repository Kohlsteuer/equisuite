// src/components/bookings/WaitlistModal.tsx
import React, { useState, useEffect } from 'react';
import { collection, query, getDocs, where } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { X, CheckCircle } from 'lucide-react';

interface WaitlistModalProps {
  isOpen: boolean;
  onClose: () => void;
  onAddToWaitlist: (horseId: string, horseName: string) => Promise<void>;
}

export const WaitlistModal: React.FC<WaitlistModalProps> = ({
  isOpen,
  onClose,
  onAddToWaitlist,
}) => {
  const { user } = useAuth();
  const [horses, setHorses] = useState<any[]>([]);
  const [filteredHorses, setFilteredHorses] = useState<any[]>([]);
  const [selectedHorse, setSelectedHorse] = useState<any | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Reset state when modal opens
  useEffect(() => {
    if (isOpen) {
      setSelectedHorse(null);
      setSearchTerm('');
      setError(null);
      setSuccess(null);
    }
  }, [isOpen]);

  // Load available horses
  useEffect(() => {
    const loadHorses = async () => {
      if (!user || !isOpen) return;

      try {
        setLoading(true);
        setError(null);

        const horsesRef = collection(db, 'horses');
        const horsesQuery = query(horsesRef, where('owner.id', '==', user.uid));
        const horsesSnap = await getDocs(horsesQuery);
        const horsesData = horsesSnap.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        }));

        setHorses(horsesData);
        setFilteredHorses(horsesData);
        setLoading(false);
      } catch (error) {
        console.error('Fehler beim Laden der Pferde:', error);
        setError('Pferde konnten nicht geladen werden');
        setLoading(false);
      }
    };

    loadHorses();
  }, [user, isOpen]);

  // Filter horses based on search term
  useEffect(() => {
    if (searchTerm) {
      const filtered = horses.filter(horse =>
        horse.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        horse.owner.email.toLowerCase().includes(searchTerm.toLowerCase())
      );
      setFilteredHorses(filtered);
    } else {
      setFilteredHorses(horses);
    }
  }, [searchTerm, horses]);

  // Handle form submission
  const handleSubmit = async () => {
    if (!selectedHorse) return;

    try {
      await onAddToWaitlist(selectedHorse.id, selectedHorse.name);
      setSuccess(`${selectedHorse.name} wurde erfolgreich auf die Warteliste gesetzt.`);
      setSelectedHorse(null);
      setSearchTerm('');
    } catch (error: any) {
      console.error('Fehler beim Hinzufügen zur Warteliste:', error);
      setError('Das Hinzufügen zur Warteliste ist fehlgeschlagen.');
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-gray-500 bg-opacity-75 z-50 overflow-hidden">
      <div className={`
        min-h-full
        ${window.innerWidth < 640 ? '' : 'py-6'}
        flex items-center justify-center
      `}>
        <div className={`
          w-full
          ${window.innerWidth < 640 ? 'min-h-screen' : 'max-h-[calc(100vh-3rem)]'}
          ${window.innerWidth < 640 ? '' : 'max-w-lg'}
          bg-white dark:bg-gray-800
          ${window.innerWidth < 640 ? '' : 'rounded-lg shadow-xl'}
          flex flex-col
        `}>
          {/* Header */}
          <div className="flex-shrink-0 flex justify-between items-center p-4 border-b border-gray-200 dark:border-gray-700">
            <h3 className="text-lg font-medium text-gray-900 dark:text-white">Warteliste</h3>
            <button 
              onClick={onClose}
              className="text-gray-400 hover:text-gray-500 dark:hover:text-gray-300 transition-colors"
            >
              <X className="h-6 w-6" />
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {/* Suchfeld */}
            <div className="relative">
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="block w-full pl-3 pr-3 py-2 border border-gray-300 dark:border-gray-600 rounded-md text-gray-900 dark:text-white bg-white dark:bg-gray-700 placeholder-gray-500 dark:placeholder-gray-400 focus:outline-none focus:ring-indigo-500 focus:border-indigo-500"
                placeholder="Pferd oder Besitzer suchen..."
              />
            </div>

            {/* Pferdeliste */}
            <div className="mt-4 space-y-2">
              {loading ? (
                <div className="text-center py-4">
                  <div className="text-gray-500 dark:text-gray-400">Lädt...</div>
                </div>
              ) : filteredHorses.length === 0 ? (
                <p className="text-sm text-gray-500 dark:text-gray-400 text-center py-4">
                  Keine Pferde verfügbar
                </p>
              ) : (
                filteredHorses.map(horse => (
                  <button
                    key={horse.id}
                    onClick={() => setSelectedHorse(horse)}
                    className={`w-full text-left px-4 py-3 rounded-md transition-colors ${
                      selectedHorse?.id === horse.id
                        ? 'bg-indigo-50 dark:bg-indigo-900 border-2 border-indigo-500 dark:border-indigo-400'
                        : 'border border-gray-300 dark:border-gray-600 hover:bg-gray-50 dark:hover:bg-gray-700'
                    }`}
                  >
                    <div className="flex justify-between items-center">
                      <span className="font-medium text-gray-900 dark:text-white">
                        {horse.name}
                      </span>
                      {horse.booking && (
                        <span className="ml-2 text-sm text-gray-500 dark:text-gray-400">
                          (Gebucht von {horse.booking.userDisplayName})
                        </span>
                      )}
                    </div>
                    <span className="text-sm text-gray-500 dark:text-gray-400">
                      {horse.owner.email}
                    </span>
                  </button>
                ))
              )}
            </div>

            {/* Fehlermeldungen */}
            {error && (
              <div className="mt-4 p-4 bg-red-50 dark:bg-red-900/50 rounded-md">
                <p className="text-sm text-red-700 dark:text-red-200">{error}</p>
              </div>
            )}

            {/* Erfolgsmeldungen */}
            {success && (
              <div className="mt-4 p-4 bg-green-50 dark:bg-green-900/50 rounded-md">
                <p className="text-sm text-green-700 dark:text-green-200">{success}</p>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="flex-shrink-0 p-4 bg-gray-50 dark:bg-gray-700 border-t border-gray-200 dark:border-gray-600">
            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-md shadow-sm text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
              >
                Abbrechen
              </button>
              <button
                onClick={handleSubmit}
                disabled={!selectedHorse}
                className={`w-full sm:w-auto px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white 
                  ${selectedHorse
                    ? 'bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600'
                    : 'bg-gray-300 dark:bg-gray-600 cursor-not-allowed'
                  }`}
              >
                Auf Warteliste setzen
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
