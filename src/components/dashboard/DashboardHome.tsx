import React, { useState, useEffect } from 'react';
import { collection, query, orderBy, onSnapshot, doc, updateDoc, addDoc, deleteDoc, where } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { useAuth } from '../../contexts/AuthContext';
import { useUserRole } from '../../hooks/useUserRole';
import { PlusCircle, Pin, AlertCircle } from 'lucide-react';
import { NewsModal } from './NewsModal';
import { CreateNewsModal } from './CreateNewsModal';

interface News {
  id: string;
  title: string;
  content: string;
  createdAt: Date;
  updatedAt?: Date;
  author: {
    id: string;
    name: string;
  };
  important?: boolean;
  pinned?: boolean;
}

interface Spender {
  id: string;
  name: string;
  email: string;
  // Fügen Sie weitere relevante Felder hinzu, falls vorhanden
}

const stripHtml = (html: string, maxLength = 300) => {
  const tmp = document.createElement('div');
  tmp.innerHTML = html;
  const text = tmp.textContent || tmp.innerText || '';
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength).trim() + '...';
};

export const DashboardHome: React.FC = () => {
  const { user } = useAuth();
  const { isManager } = useUserRole();
  const [news, setNews] = useState<News[]>([]);
  const [selectedNews, setSelectedNews] = useState<News | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [editingNews, setEditingNews] = useState<News | null>(null);
  const [error, setError] = useState<string | null>(null);
  
  // Zustand für Spender
  const [spenders, setSpenders] = useState<Spender[]>([]);
  const [spenderError, setSpenderError] = useState<string | null>(null);
  
  // Ladezustände
  const [loadingNews, setLoadingNews] = useState<boolean>(true);
  const [loadingSpenders, setLoadingSpenders] = useState<boolean>(true);

  // Abrufen der Neuigkeiten
  useEffect(() => {
    const q = query(
      collection(db, 'news'),
      orderBy('pinned', 'desc'),
      orderBy('createdAt', 'desc')
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const newsData = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data(),
          createdAt: doc.data().createdAt?.toDate(),
          updatedAt: doc.data().updatedAt?.toDate()
        })) as News[];
        setNews(newsData);
        setError(null);
        setLoadingNews(false);
      },
      (err) => {
        console.error('Error loading news:', err);
        setError('Neuigkeiten konnten nicht geladen werden');
        setLoadingNews(false);
      }
    );

    return () => unsubscribe();
  }, []);

  // Abrufen der Spender
  useEffect(() => {
    const q = query(
      collection(db, 'users'),
      where('spender', '==', true),
      orderBy('name', 'asc') // Optional: Sortierung nach Namen
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const spenderData = snapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data(),
        })) as Spender[];
        setSpenders(spenderData);
        setSpenderError(null);
        setLoadingSpenders(false);
      },
      (err) => {
        console.error('Fehler beim Laden der Spender:', err);
        setSpenderError('Spender konnten nicht geladen werden');
        setLoadingSpenders(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const handleCreateNews = async (newsData: Omit<News, 'id' | 'createdAt' | 'author'>) => {
    try {
      if (!user) return;

      await addDoc(collection(db, 'news'), {
        ...newsData,
        createdAt: new Date(),
        author: {
          id: user.uid,
          name: user.displayName || user.email
        }
      });

      setIsCreateModalOpen(false);
    } catch (error) {
      console.error('Error creating news:', error);
      throw new Error('Neuigkeit konnte nicht erstellt werden');
    }
  };

  const handleUpdateNews = async (newsId: string, updates: Partial<News>) => {
    try {
      const newsRef = doc(db, 'news', newsId);
      await updateDoc(newsRef, {
        ...updates,
        updatedAt: new Date()
      });
      setEditingNews(null);
    } catch (error) {
      console.error('Error updating news:', error);
      throw new Error('Neuigkeit konnte nicht aktualisiert werden');
    }
  };

  const handleDeleteNews = async (newsId: string) => {
    try {
      await deleteDoc(doc(db, 'news', newsId));
    } catch (error) {
      console.error('Error deleting news:', error);
      throw new Error('Neuigkeit konnte nicht gelöscht werden');
    }
  };

  return (
    <div className="space-y-6">
      {/* Überschrift und Button für Neuigkeiten */}
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Neuigkeiten</h2>
        {isManager && (
          <button
            onClick={() => setIsCreateModalOpen(true)}
            className="inline-flex items-center px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600"
          >
            <PlusCircle className="h-5 w-5 mr-2" />
            Neue Meldung
          </button>
        )}
      </div>

      {/* Fehleranzeige für Neuigkeiten */}
      {error && (
        <div className="rounded-md bg-red-50 dark:bg-red-900/50 p-4">
          <div className="flex">
            <AlertCircle className="h-5 w-5 text-red-400 dark:text-red-300" />
            <div className="ml-3">
              <p className="text-sm text-red-700 dark:text-red-200">{error}</p>
            </div>
          </div>
        </div>
      )}

      {/* Hauptinhalt: Neuigkeiten und Spenderliste nebeneinander */}
      <div className="flex flex-col lg:flex-row lg:space-x-6 space-y-6 lg:space-y-0">
        {/* Neuigkeitenbereich */}
        <div className="flex-1 space-y-4">
          {loadingNews ? (
            <p className="text-sm text-gray-500 dark:text-gray-300">Lade Neuigkeiten...</p>
          ) : (
            news.map((item) => (
              <div
                key={item.id}
                className={`
                  bg-white dark:bg-gray-800 rounded-lg shadow-sm hover:shadow-md transition-shadow duration-200 cursor-pointer
                  ${item.important ? 'border-l-4 border-red-500 dark:border-red-400' : ''}
                  ${item.pinned ? 'border-l-4 border-indigo-500 dark:border-indigo-400' : ''}
                `}
                onClick={() => setSelectedNews(item)}
              >
                <div className="p-4">
                  <div className="flex items-start justify-between">
                    <div className="flex-1 min-w-0">
                      <h3 className="text-lg font-medium text-gray-900 dark:text-white">
                        {item.title}
                      </h3>
                      <div className="mt-1 flex items-center space-x-2">
                        {item.important && (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200">
                            Wichtig
                          </span>
                        )}
                        {item.pinned && (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-indigo-100 text-indigo-800 dark:bg-indigo-900 dark:text-indigo-200">
                            <Pin className="h-3 w-3 mr-1" />
                            Angepinnt
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <p className="mt-2 text-sm text-gray-600 dark:text-gray-300">
                    {stripHtml(item.content)}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Spenderbereich */}
        <div className="w-full lg:w-1/3">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Danke für eure Spende</h2>

          {/* Fehleranzeige für Spender */}
          {spenderError && (
            <div className="rounded-md bg-red-50 dark:bg-red-900/50 p-4 mt-4">
              <div className="flex">
                <AlertCircle className="h-5 w-5 text-red-400 dark:text-red-300" />
                <div className="ml-3">
                  <p className="text-sm text-red-700 dark:text-red-200">{spenderError}</p>
                </div>
              </div>
            </div>
          )}

          {/* Spenderliste */}
          <div className="mt-4 bg-white dark:bg-gray-800 rounded-lg shadow-sm p-4 space-y-3">
            {loadingSpenders ? (
              <p className="text-sm text-gray-500 dark:text-gray-300">Lade Spender...</p>
            ) : spenders.length === 0 && !spenderError ? (
              <p className="text-sm text-gray-500 dark:text-gray-300">Keine Spender gefunden.</p>
            ) : (
              spenders.map((spender) => (
                <div key={spender.id} className="flex items-center space-x-3">
                  {/* Optional: Avatar oder Icon */}
                  <div className="flex-shrink-0">
                    {/* Beispiel: Platzhalter-Avatar */}
                    <div className="h-10 w-10 rounded-full bg-indigo-500 flex items-center justify-center text-white">
                      {spender.name.charAt(0).toUpperCase()}
                    </div>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-gray-900 dark:text-white">{spender.name}</p>
                    <p className="text-sm text-gray-500 dark:text-gray-300">{spender.email}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Modale für Neuigkeiten */}
      <NewsModal
        isOpen={!!selectedNews}
        onClose={() => setSelectedNews(null)}
        news={selectedNews}
        onEdit={isManager ? setEditingNews : undefined}
      />

      <CreateNewsModal
        isOpen={isCreateModalOpen || !!editingNews}
        onClose={() => {
          setIsCreateModalOpen(false);
          setEditingNews(null);
        }}
        onSubmit={editingNews ? 
          (data) => handleUpdateNews(editingNews.id, data) : 
          handleCreateNews
        }
        initialData={editingNews}
        onDelete={editingNews ? () => handleDeleteNews(editingNews.id) : undefined}
      />
    </div>
  );
};
