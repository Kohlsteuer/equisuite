// src/components/horses/HorsesList.tsx

import React, { useEffect, useState } from 'react';
import {
  collection,
  query,
  onSnapshot,
  addDoc,
  updateDoc,
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  CheckCircle,
  XCircle,
  UserMinus,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { HorseAvatar } from './HorseAvatar';
import { HorseModal } from './HorseModal';
import { useUserRole } from '../../hooks/useUserRole';
import { ConfirmationModal } from '../common/ConfirmationModal';
import { createNotification } from '../../utils/notifications';
import { useAuth } from '../../contexts/AuthContext';
import { useHorsesStore, getCachedUser, prefetchUsers, peekUser } from '../../lib/dataCache';
import { useFeatureFlags } from '../../contexts/FeatureFlagsContext';
import { HorseProfileModal } from './profile/HorseProfileModal';

interface Horse {
  id: string;
  name: string;
  breed: string;
  color?: string;
  gender: 'mare' | 'stallion' | 'gelding';
  owner: {
    id: string;
    email: string;
    name?: string;
  };
  dateOfBirth?: string;
  notes?: string;
  coRiders?: {
    [key: string]: {
      id: string;
      email: string;
      name?: string;
      status: 'pending' | 'approved' | 'denied';
      requestedAt: Timestamp;
      updatedAt?: Timestamp;
    };
  };
}

interface OwnerData {
  name?: string;
  email?: string;
}

export const HorsesList = () => {
  const { user } = useAuth();
  const { isManager, isCoRider, loading: isLoading } = useUserRole();
  const { features } = useFeatureFlags();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingHorse, setEditingHorse] = useState<Horse | null>(null);
  const [selectedHorse, setSelectedHorse] = useState<Horse | null>(null);
  const [horseToDelete, setHorseToDelete] = useState<Horse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { horses: storeHorses, loading, error: storeError } = useHorsesStore(!!user);
  const [usersVersion, setUsersVersion] = useState(0);
  const [searchQuery, setSearchQuery] = useState<string>(''); // Suchzustand hinzufügen

  // Funktion zur Überprüfung, ob der aktuelle Benutzer der Eigentümer eines Pferdes ist
  const isOwner = (horse: Horse) => {
    return user?.uid === horse.owner.id;
  };

  // Benutzername aus dem zentralen Cache (jedes Dokument nur einmal geladen)
  const fetchUserName = async (userId: string): Promise<string> => {
    const data = await getCachedUser(userId);
    return data?.name || data?.displayName || 'Unbekannt';
  };

  const nameOf = (userId: string): string => {
    const data = peekUser(userId);
    return data?.name || data?.displayName || 'Unbekannt';
  };

  // Besitzer und Mitreiter vorab laden, jedes Dokument nur einmal
  useEffect(() => {
    const ids: string[] = [];
    storeHorses.forEach((h: any) => {
      if (h.owner?.id) ids.push(h.owner.id);
      Object.keys(h.coRiders || {}).forEach((k) => ids.push(k));
    });
    prefetchUsers(ids).then(() => setUsersVersion((v) => v + 1));
  }, [storeHorses]);

  const horses: Horse[] = React.useMemo(() => storeHorses.map((data: any) => {
    const ownerInfo = data.owner?.id
      ? { id: data.owner.id, email: data.owner.email, name: nameOf(data.owner.id) }
      : { id: '', email: data.owner?.email || 'Unbekannt', name: 'Unbekannt' };

    const coRiders = Object.fromEntries(
      Object.entries(data.coRiders || {}).map(([key, coRider]: [string, any]) => [
        key,
        { ...coRider, name: nameOf(key) },
      ])
    );

    return { ...data, owner: ownerInfo, coRiders } as Horse;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [storeHorses, usersVersion]);

  useEffect(() => {
    if (storeError) setError('Pferde konnten nicht geladen werden');
  }, [storeError]);

  const handleAddEdit = async (horseData: Omit<Horse, 'id' | 'owner'>) => {
    try {
      if (editingHorse) {
        // Bearbeiten eines bestehenden Pferdes
        const canEdit = isManager || isOwner(editingHorse);
        if (!canEdit) {
          setError('Nur Verwalter oder Besitzer können dieses Pferd bearbeiten.');
          return;
        }

        const updatedHorseData = {
          ...horseData,
          owner: editingHorse.owner, // Behalte den bestehenden Owner bei
        };

        await updateDoc(doc(db, 'horses', editingHorse.id), updatedHorseData);

        // Benachrichtigung an Besitzer bei Änderungen
        await createNotification({
          recipientId: editingHorse.owner.id,
          priority: 'medium',
          metadata: {
            type: 'HORSE_UPDATE',
            horseId: editingHorse.id,
            horseName: horseData.name,
          },
        });
      } else {
        // Hinzufügen eines neuen Pferdes
        if (!user) {
          setError('Benutzer nicht authentifiziert.');
          return;
        }

        const ownerId = user.uid;
        const ownerEmail = user.email || '';
        const ownerName = user.displayName || 'Unbekannt';

        const completeHorseData = {
          ...horseData,
          owner: {
            id: ownerId,
            email: ownerEmail,
            name: ownerName,
          },
          coRiders: {}, // Initialisieren als leeres Objekt
        };

        const docRef = await addDoc(collection(db, 'horses'), completeHorseData);

        // Benachrichtigung an Besitzer bei neuem Pferd
        await createNotification({
          recipientId: completeHorseData.owner.id,
          priority: 'high',
          metadata: {
            type: 'HORSE_CREATED',
            horseId: docRef.id,
            horseName: horseData.name,
          },
        });
      }

      setIsModalOpen(false);
      setEditingHorse(null);
      setError(null);
    } catch (error) {
      console.error('Fehler beim Speichern des Pferdes:', error);
      setError('Pferd konnte nicht gespeichert werden');
    }
  };

  const handleDelete = async () => {
    if (!horseToDelete) return;
    const canDelete = isManager || isOwner(horseToDelete);
    if (!canDelete) {
      setError('Nur Verwalter oder Besitzer können dieses Pferd löschen.');
      return;
    }

    try {
      await deleteDoc(doc(db, 'horses', horseToDelete.id));

      // Benachrichtigung an Besitzer bei Löschung
      await createNotification({
        recipientId: horseToDelete.owner.id,
        priority: 'high',
        metadata: {
          type: 'HORSE_DELETED',
          horseName: horseToDelete.name,
        },
      });

      // Benachrichtigungen an alle genehmigten Co-Rider
      if (horseToDelete.coRiders) {
        await Promise.all(
          Object.entries(horseToDelete.coRiders)
            .filter(([_, coRider]) => coRider.status === 'approved')
            .map(([coRiderId]) =>
              createNotification({
                recipientId: coRiderId,
                priority: 'high',
                metadata: {
                  type: 'HORSE_DELETED',
                  horseName: horseToDelete.name,
                },
              })
            )
        );
      }

      setHorseToDelete(null);
      setError(null);
    } catch (error) {
      console.error('Fehler beim Löschen des Pferdes:', error);
      setError('Pferd konnte nicht gelöscht werden');
    }
  };

  const handleCoRiderRequest = async (horseId: string) => {
    if (!user) return;

    if (!features.coRiderSystem) {
      setError('Das Reitbeteiligungssystem ist derzeit deaktiviert.');
      return;
    }

    try {
      const horseRef = doc(db, 'horses', horseId);
      const horseDoc = await getDoc(horseRef);

      if (!horseDoc.exists()) {
        throw new Error('Pferd nicht gefunden');
      }

      const horseData = horseDoc.data() as Horse;

      // Verhindere, dass Eigentümer sich selbst als Co-Rider hinzufügen
      if (isOwner(horseData)) {
        throw new Error('Eigentümer können sich nicht als Reitbeteiligung registrieren.');
      }

      // Prüfen, ob bereits eine Reitbeteiligung existiert
      if (horseData.coRiders?.[user.uid]) {
        throw new Error('Bereits als Reitbeteiligung registriert oder angefragt');
      }

      // Abrufen des Namens des aktuellen Benutzers aus Firestore
      const userName = await fetchUserName(user.uid);

      // Speichern der Anfrage mit dem Namen aus Firestore
      await updateDoc(horseRef, {
        [`coRiders.${user.uid}`]: {
          id: user.uid,
          email: user.email || '',
          name: userName,
          status: 'pending',
          requestedAt: serverTimestamp() as Timestamp,
        },
      });

      // Benachrichtigung an den Besitzer
      await createNotification({
        recipientId: horseData.owner.id,
        priority: 'high',
        metadata: {
          type: 'HORSE_CORIDER_REQUEST',
          horseId,
          horseName: horseData.name,
          details: {
            requesterId: user.uid,
            requesterName: userName,
          },
        },
      });

      setError(null);
    } catch (error: any) {
      console.error('Fehler bei der Anfrage für Reitbeteiligung:', error);
      setError(error.message || 'Anfrage konnte nicht gesendet werden');
    }
  };

  const handleCoRiderStatusChange = async (
    horse: Horse,
    coRiderId: string,
    newStatus: 'approved' | 'denied'
  ) => {
    try {
      const horseRef = doc(db, 'horses', horse.id);
      const coRider = horse.coRiders?.[coRiderId];

      if (!coRider) return;

      await updateDoc(horseRef, {
        [`coRiders.${coRiderId}.status`]: newStatus,
        [`coRiders.${coRiderId}.updatedAt`]: serverTimestamp() as Timestamp,
      });

      // Benachrichtigung an den Reitbeteiligenden
      await createNotification({
        recipientId: coRiderId,
        priority: 'high',
        metadata: {
          type: 'HORSE_CORIDER_UPDATE',
          horseId: horse.id,
          horseName: horse.name,
          details: {
            status: newStatus,
          },
        },
      });

      if (newStatus === 'denied') {
        // Nach 2 Sekunden den Eintrag komplett entfernen
        setTimeout(async () => {
          const updatedCoRiders = { ...horse.coRiders };
          delete updatedCoRiders[coRiderId];
          await updateDoc(horseRef, { coRiders: updatedCoRiders });
        }, 2000);
      }
    } catch (error) {
      console.error('Fehler beim Aktualisieren des Reitbeteiligungsstatus:', error);
      setError('Status konnte nicht aktualisiert werden');
    }
  };

  const handleRemoveCoRider = async (horse: Horse, coRiderId: string) => {
    try {
      const horseRef = doc(db, 'horses', horse.id);
      const updatedCoRiders = { ...horse.coRiders };
      delete updatedCoRiders[coRiderId];

      await updateDoc(horseRef, { coRiders: updatedCoRiders });

      // Benachrichtigung an den Reitbeteiligenden
      await createNotification({
        recipientId: coRiderId,
        priority: 'high',
        metadata: {
          type: 'HORSE_CORIDER_UPDATE',
          horseId: horse.id,
          horseName: horse.name,
          details: {
            status: 'denied',
          },
        },
      });
    } catch (error) {
      console.error('Fehler beim Entfernen der Reitbeteiligung:', error);
      setError('Reitbeteiligung konnte nicht entfernt werden');
    }
  };

  // Funktion zum Filtern der Pferde basierend auf dem Suchbegriff
  const filteredHorses = horses.filter((horse) => {
    const query = searchQuery.toLowerCase();
    const horseName = horse.name.toLowerCase();
    const ownerName = horse.owner.name?.toLowerCase() || '';
    return horseName.includes(query) || ownerName.includes(query);
  });

  // Eigene Pferde und Reitbeteiligungen zuerst
  const isMine = (horse: Horse) => isOwner(horse) || (!!user && horse.coRiders?.[user.uid]?.status === 'approved');
  const mine = filteredHorses.filter(isMine);
  const groups = [
    { title: mine.length === 1 ? 'Dein Pferd' : 'Deine Pferde', horses: mine },
    { title: 'Im Stall', horses: filteredHorses.filter((horse) => !isMine(horse)) }
  ].filter((group) => group.horses.length > 0);

  const action = 'inline-flex min-h-[44px] flex-1 items-center justify-center rounded-md px-4 text-sm font-semibold transition active:scale-95';
  const primaryAction = `${action} bg-indigo-600 text-white hover:bg-indigo-700 active:bg-indigo-800 dark:bg-indigo-500 dark:hover:bg-indigo-600`;
  const softAction = `${action} bg-indigo-100 text-indigo-700 hover:bg-indigo-200 dark:bg-indigo-900 dark:text-indigo-100 dark:hover:bg-indigo-800`;

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-gray-600 dark:text-gray-400">Lädt...</div>
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Pferde</h2>
        {(isManager || (!isLoading && !isCoRider)) && (
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="inline-flex min-h-[44px] items-center justify-center rounded-md bg-indigo-600 px-4 text-sm font-semibold text-white transition hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600 sm:order-last"
          >
            <Plus className="mr-1.5 h-5 w-5" />
            Pferd hinzufügen
          </button>
        )}
        <div className="relative w-full sm:ml-auto sm:w-72">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-gray-500 dark:text-gray-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Pferd oder Besitzer"
            aria-label="Pferd oder Besitzer suchen"
            className="h-12 w-full rounded-md border border-gray-200 bg-white pl-11 pr-4 text-gray-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:border-gray-600 dark:bg-gray-800 dark:text-white"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-md bg-red-50 dark:bg-red-900/50 p-4">
          <p className="text-sm text-red-700 dark:text-red-200">{error}</p>
        </div>
      )}

      {groups.map((group) => (
      <section key={group.title} aria-label={group.title} className="space-y-3">
        <h3 className="font-sans text-sm font-semibold text-gray-600 dark:text-gray-400">{group.title}</h3>
        <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {group.horses.map((horse) => (
            <div
              key={horse.id}
              className="bg-white dark:bg-gray-800 rounded-lg shadow-sm hover:shadow-md transition-shadow duration-200"
            >
              <div className="p-4">
                <div className="flex flex-col space-y-4">
                  <div className="flex items-center gap-3.5">
                    <HorseAvatar color={horse.color} className="h-[72px] w-[72px]" />
                    <div className="min-w-0 flex-1">
                      <h4 className="truncate font-heading text-xl font-bold leading-tight tracking-tight text-gray-900 dark:text-white">{horse.name}</h4>
                      {(horse.color || horse.breed) && (
                        <p className="mt-0.5 truncate text-sm text-gray-600 dark:text-gray-400">{[horse.color, horse.breed].filter(Boolean).join(', ')}</p>
                      )}
                      {!isOwner(horse) && (
                        <p className="truncate text-sm text-gray-600 dark:text-gray-400">gehört {horse.owner.name}</p>
                      )}
                    </div>

                    {/* Anzeige der Bearbeiten- und Löschen-Schaltflächen für Manager und Eigentümer */}
                    {(isManager || isOwner(horse)) && (
                      <div className="-mr-2 flex shrink-0 self-start">
                        <button
                          onClick={() => {
                            setEditingHorse(horse);
                            setIsModalOpen(true);
                          }}
                          className="inline-flex h-11 w-11 items-center justify-center rounded-md transition text-indigo-600 hover:text-indigo-900 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:text-indigo-300 dark:hover:bg-indigo-900/50"
                          title="Pferd bearbeiten"
                        >
                          <Edit2 className="h-5 w-5" />
                        </button>
                        <button
                          onClick={() => setHorseToDelete(horse)}
                          className="inline-flex h-11 w-11 items-center justify-center rounded-md transition text-red-600 hover:text-red-900 hover:bg-red-50 dark:text-red-400 dark:hover:text-red-300 dark:hover:bg-red-900/50"
                          title="Pferd löschen"
                        >
                          <Trash2 className="h-5 w-5" />
                        </button>
                      </div>
                    )}
                  </div>

{/* Co-Riders Section */}
{features.coRiderSystem &&
  Object.values(horse.coRiders || {}).some((coRider) => coRider.status !== 'denied') && (
    <div className="space-y-2">
      <h4 className="text-sm font-medium text-gray-700 dark:text-gray-300">
        Reitbeteiligungen
      </h4>
      <div className="space-y-2">
        {Object.entries(horse.coRiders || {})
          .filter(
            ([_, coRider]) => coRider.status !== 'denied'
          )
          .map(([id, coRider]) => (
            <div
              key={id}
              className="flex flex-col bg-gray-50 dark:bg-gray-700/50 rounded-lg p-3"
            >
              {/* Co-Rider Name und Status */}
              <div className="flex items-center justify-between mb-2">
                <span className="font-medium text-sm truncate dark:text-gray-200">
                  {coRider.name || 'Unbekannt'}
                </span>
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                    coRider.status === 'approved'
                      ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200'
                      : 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200'
                  }`}
                >
                  {coRider.status === 'approved'
                    ? 'Bestätigt'
                    : 'Ausstehend'}
                </span>
              </div>

              {/* Aktionsbuttons */}
              {(horse.owner.id === user?.uid || isManager) && (
                <div className="flex flex-wrap gap-2">
                  {coRider.status === 'pending' ? (
                    <>
                      <button
                        onClick={() =>
                          handleCoRiderStatusChange(
                            horse,
                            id,
                            'approved'
                          )
                        }
                        className="inline-flex items-center justify-center min-h-[44px] px-4 rounded-md text-sm font-semibold text-green-700 bg-green-100 hover:bg-green-200 dark:text-green-200 dark:bg-green-900 dark:hover:bg-green-800"
                      >
                        <CheckCircle className="h-4 w-4 mr-1" />
                        Annehmen
                      </button>
                      <button
                        onClick={() =>
                          handleCoRiderStatusChange(
                            horse,
                            id,
                            'denied'
                          )
                        }
                        className="inline-flex items-center justify-center min-h-[44px] px-4 rounded-md text-sm font-semibold text-red-700 bg-red-100 hover:bg-red-200 dark:text-red-200 dark:bg-red-900 dark:hover:bg-red-800"
                      >
                        <XCircle className="h-4 w-4 mr-1" />
                        Ablehnen
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() =>
                        handleRemoveCoRider(horse, id)
                      }
                      className="inline-flex items-center justify-center min-h-[44px] px-4 rounded-md text-sm font-semibold text-red-700 bg-red-100 hover:bg-red-200 dark:text-red-200 dark:bg-red-900 dark:hover:bg-red-800"
                    >
                      <UserMinus className="h-4 w-4 mr-1" />
                      Entfernen
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
      </div>
    </div>
)}


                  <div className="flex flex-wrap items-center gap-2">
                    {features.bookingSystem && isMine(horse) && (
                      <Link to="/dashboard/bookings" className={primaryAction}>Buchen</Link>
                    )}
                    {features.publicProfiles && (
                      <button type="button" onClick={() => setSelectedHorse(horse)} className={softAction}>Details</button>
                    )}
                    {features.coRiderSystem && user && !isOwner(horse) && !horse.coRiders?.[user.uid] && (
                      <button type="button" onClick={() => handleCoRiderRequest(horse.id)} className={softAction}>
                        Reitbeteiligung anfragen
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
      ))}

      {filteredHorses.length === 0 && (
        <p className="rounded-lg bg-white p-6 text-center text-gray-600 dark:bg-gray-800 dark:text-gray-400">
          {searchQuery ? 'Kein Pferd passt zu deiner Suche.' : 'Noch keine Pferde angelegt.'}
        </p>
      )}

      {/* Modal zum Hinzufügen/Bearbeiten von Pferden */}
      <HorseModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setEditingHorse(null);
        }}
        onSave={handleAddEdit}
        horse={editingHorse}
      />

      {/* Modal für Pferde-Profile */}
      {features.publicProfiles && (
        <HorseProfileModal
          isOpen={!!selectedHorse}
          onClose={() => setSelectedHorse(null)}
          horse={selectedHorse}
          canEdit={
            selectedHorse
              ? isManager || selectedHorse.owner.id === user?.uid
              : false
          }
        />
      )}

      {/* Bestätigungsmodal zum Löschen von Pferden */}
      <ConfirmationModal
        isOpen={!!horseToDelete}
        onClose={() => setHorseToDelete(null)}
        onConfirm={handleDelete}
        title="Pferd löschen"
        message={`Möchten Sie das Pferd "${horseToDelete?.name}" wirklich löschen? Diese Aktion kann nicht rückgängig gemacht werden.`}
        confirmLabel="Löschen"
        confirmStyle="danger"
      />
    </div>
  );
};
