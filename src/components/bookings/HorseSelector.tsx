import React, { useState, useEffect } from 'react';
import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { useUserRole } from '../../hooks/useUserRole';
import { Search } from 'lucide-react';

interface Horse {
  id: string;
  name: string;
  owner: {
    id: string;
    email: string;
  };
}

interface HorseSelectorProps {
  selectedHorse: Horse | null;
  onHorseSelect: (horse: Horse | null) => void;
}

export const HorseSelector: React.FC<HorseSelectorProps> = ({
  selectedHorse,
  onHorseSelect
}) => {
  const { user } = useAuth();
  const { isStableOwner } = useUserRole();
  const [horses, setHorses] = useState<Horse[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchHorses = async () => {
      if (!user) return;

      try {
        const horsesQuery = isStableOwner
          ? query(collection(db, 'horses'))
          : query(collection(db, 'horses'), where('owner.id', '==', user.uid));

        const horsesSnap = await getDocs(horsesQuery);
        const horsesData = horsesSnap.docs.map(doc => ({
          id: doc.id,
          ...doc.data()
        })) as Horse[];

        setHorses(horsesData);
        setLoading(false);
      } catch (error) {
        console.error('Error fetching horses:', error);
        setError('Pferde konnten nicht geladen werden');
        setLoading(false);
      }
    };

    fetchHorses();
  }, [user, isStableOwner]);

  const filteredHorses = horses.filter(horse =>
    horse.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    horse.owner.email.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (loading) return <div>Lädt...</div>;
  if (error) return <div className="text-red-600">{error}</div>;

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-medium text-gray-700">
          {isStableOwner ? 'Pferd auswählen' : 'Meine Pferde'}
        </label>
        
        {isStableOwner && (
          <div className="mt-1 relative rounded-md shadow-sm">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <Search className="h-5 w-5 text-gray-400" />
            </div>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="block w-full pl-10 pr-3 py-2 border border-gray-300 rounded-md leading-5 bg-white placeholder-gray-500 focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm"
              placeholder="Pferd oder Besitzer suchen..."
            />
          </div>
        )}
      </div>

      <div className="space-y-2">
        {filteredHorses.length === 0 ? (
          <p className="text-sm text-gray-500">Keine Pferde gefunden</p>
        ) : (
          filteredHorses.map((horse) => (
            <button
              key={horse.id}
              onClick={() => onHorseSelect(horse)}
              className={`w-full text-left px-4 py-2 rounded-md ${
                selectedHorse?.id === horse.id
                  ? 'bg-indigo-50 border-2 border-indigo-500'
                  : 'border border-gray-300 hover:bg-gray-50'
              }`}
            >
              <div className="flex justify-between items-center">
                <span className="font-medium">{horse.name}</span>
                {isStableOwner && (
                  <span className="text-sm text-gray-500">{horse.owner.email}</span>
                )}
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
};