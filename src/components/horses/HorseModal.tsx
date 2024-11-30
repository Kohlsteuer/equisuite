import React, { useState, useEffect } from 'react';
import { Modal } from '../common/Modal';
import { useAuth } from '../../contexts/AuthContext';
import { CheckCircle, XCircle, UserMinus } from 'lucide-react';
import { useForm, SubmitHandler } from 'react-hook-form';
import { yupResolver } from '@hookform/resolvers/yup';
import * as yup from 'yup';

interface Horse {
  id: string;
  name: string;
  breed: string;
  gender: 'mare' | 'stallion' | 'gelding';
  owner: {
    id: string;
    email: string;
  };
  dateOfBirth?: string;
  notes?: string;
  coRiders?: {
    [key: string]: {
      id: string;
      email: string;
      name?: string;
      status: 'pending' | 'approved' | 'denied';
    }
  };
}

interface HorseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (horse: Omit<Horse, 'id'>) => void;
  horse?: Horse | null;
}

// Definiere das Validierungsschema mit Yup
const schema = yup.object().shape({
  name: yup.string().required('Name ist erforderlich'),
  breed: yup.string().required('Rasse ist erforderlich'),
  gender: yup
    .mixed<'mare' | 'stallion' | 'gelding'>()
    .oneOf(['mare', 'stallion', 'gelding'])
    .required('Geschlecht ist erforderlich'),
  dateOfBirth: yup.date().nullable(),
  notes: yup.string().nullable(),
  // Weitere Validierungen können hinzugefügt werden
});

type FormData = {
  name: string;
  breed: string;
  gender: 'mare' | 'stallion' | 'gelding';
  dateOfBirth?: string;
  notes?: string;
  owner: { id: string; email: string };
  coRiders: Record<
    string,
    { id: string; email: string; name?: string; status: 'pending' | 'approved' | 'denied' }
  >;
};

export const HorseModal: React.FC<HorseModalProps> = ({
  isOpen,
  onClose,
  onSave,
  horse,
}) => {
  const { user } = useAuth();
  const [error, setError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    reset,
    formState: { errors },
  } = useForm<FormData>({
    resolver: yupResolver(schema),
    defaultValues: {
      name: '',
      breed: '',
      gender: 'gelding',
      dateOfBirth: '',
      notes: '',
      owner: { id: user?.uid || '', email: user?.email || '' },
      coRiders: {},
    },
  });

  useEffect(() => {
    if (horse) {
      reset({
        name: horse.name,
        breed: horse.breed,
        gender: horse.gender,
        dateOfBirth: horse.dateOfBirth || '',
        notes: horse.notes || '',
        owner: horse.owner,
        coRiders: horse.coRiders || {},
      });
    } else {
      reset({
        name: '',
        breed: '',
        gender: 'gelding',
        dateOfBirth: '',
        notes: '',
        owner: { id: user?.uid || '', email: user?.email || '' },
        coRiders: {},
      });
    }
  }, [horse, reset, user]);

  const onSubmit: SubmitHandler<FormData> = (data) => {
    onSave(data);
  };

  const handleCoRiderAction = async (
    coRiderId: string,
    action: 'approve' | 'deny' | 'remove'
  ) => {
    try {
      // Beispiel: await api.manageCoRider(horse.id, coRiderId, action);
      // Simuliere Aktion

      if (action === 'approve') {
        setValue(`coRiders.${coRiderId}.status`, 'approved');
      } else if (action === 'deny') {
        setValue(`coRiders.${coRiderId}.status`, 'denied');
        setTimeout(() => {
          const currentCoRiders = { ...(horse?.coRiders || {}) };
          delete currentCoRiders[coRiderId];
          setValue('coRiders', currentCoRiders);
        }, 2000);
      } else if (action === 'remove') {
        const currentCoRiders = { ...(horse?.coRiders || {}) };
        delete currentCoRiders[coRiderId];
        setValue('coRiders', currentCoRiders);
      }
      setError(null);
    } catch (error) {
      console.error('Error managing co-rider:', error);
      setError('Aktion konnte nicht ausgeführt werden');
    }
  };

  // Filtern der aktiven Co-Riders und Überprüfen der Berechtigungen
  const activeCoRiders = Object.entries(horse?.coRiders || {}).filter(
    ([_, coRider]) => coRider.status !== 'denied'
  );
  const canManageCoRiders = user && (horse?.owner.id === user.uid || isManager());

  const isManager = () => {
    // Implementiere die Logik, um zu überprüfen, ob der Benutzer ein Manager ist
    // Dies kann durch Zugriff auf die Benutzer-Daten erfolgen
    // Beispiel:
    // return user?.role === 'manager';
    // Stelle sicher, dass die `user`-Daten die Rolle enthalten
    // Hier nehme ich an, dass `user` die Rolle enthält
    return user?.role === 'manager';
  };

  const renderFooter = () => (
    <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
      <button
        type="button"
        onClick={onClose}
        className="w-full sm:w-auto px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-md shadow-sm text-sm font-medium text-gray-700 dark:text-gray-300 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700 transition-colors"
      >
        Abbrechen
      </button>
      <button
        type="submit"
        form="horse-form"
        className="w-full sm:w-auto px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600 transition-colors"
      >
        {horse ? 'Änderungen speichern' : 'Pferd hinzufügen'}
      </button>
    </div>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={horse ? 'Pferd bearbeiten' : 'Neues Pferd'}
      footer={renderFooter()}
      size="lg"
    >
      <form id="horse-form" onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        <div className="space-y-4">
          <div>
            <label htmlFor="horse-name" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              Name
            </label>
            <input
              id="horse-name"
              type="text"
              {...register('name')}
              className={`mt-1 block w-full rounded-md border ${
                errors.name ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
              } shadow-sm focus:border-indigo-500 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white`}
              required
            />
            {errors.name && <p className="text-red-500 text-xs mt-1">{errors.name.message}</p>}
          </div>

          <div>
            <label htmlFor="horse-breed" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              Rasse
            </label>
            <input
              id="horse-breed"
              type="text"
              {...register('breed')}
              className={`mt-1 block w-full rounded-md border ${
                errors.breed ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
              } shadow-sm focus:border-indigo-500 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white`}
              required
            />
            {errors.breed && <p className="text-red-500 text-xs mt-1">{errors.breed.message}</p>}
          </div>

          <div>
            <label htmlFor="horse-gender" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              Geschlecht
            </label>
            <select
              id="horse-gender"
              {...register('gender')}
              className={`mt-1 block w-full rounded-md border ${
                errors.gender ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
              } shadow-sm focus:border-indigo-500 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white`}
              required
            >
              <option value="mare">Stute</option>
              <option value="stallion">Hengst</option>
              <option value="gelding">Wallach</option>
            </select>
            {errors.gender && <p className="text-red-500 text-xs mt-1">{errors.gender.message}</p>}
          </div>

          <div>
            <label htmlFor="horse-dob" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              Geburtsdatum
            </label>
            <input
              id="horse-dob"
              type="date"
              {...register('dateOfBirth')}
              className={`mt-1 block w-full rounded-md border ${
                errors.dateOfBirth ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
              } shadow-sm focus:border-indigo-500 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white`}
            />
            {errors.dateOfBirth && (
              <p className="text-red-500 text-xs mt-1">{errors.dateOfBirth.message}</p>
            )}
          </div>

          <div>
            <label htmlFor="horse-notes" className="block text-sm font-medium text-gray-700 dark:text-gray-300">
              Notizen
            </label>
            <textarea
              id="horse-notes"
              {...register('notes')}
              rows={3}
              className={`mt-1 block w-full rounded-md border ${
                errors.notes ? 'border-red-500' : 'border-gray-300 dark:border-gray-600'
              } shadow-sm focus:border-indigo-500 focus:ring-indigo-500 dark:bg-gray-700 dark:text-white`}
            />
            {errors.notes && <p className="text-red-500 text-xs mt-1">{errors.notes.message}</p>}
          </div>
        </div>

        {horse && (canManageCoRiders || activeCoRiders.length > 0) && (
          <div className="pt-6 border-t border-gray-200 dark:border-gray-700">
            <h4 className="text-lg font-medium text-gray-900 dark:text-white mb-4">Reitbeteiligungen</h4>
            <div className="space-y-3">
              {activeCoRiders.map(([id, coRider]) => (
                <div key={id} className="flex items-center justify-between bg-gray-50 dark:bg-gray-700 p-3 rounded-lg">
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
                      <span className="text-sm font-medium text-gray-900 dark:text-white truncate">
                        {coRider.email}
                      </span>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                          coRider.status === 'approved'
                            ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200'
                            : 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200'
                        }`}
                      >
                        {coRider.status === 'approved' ? 'Bestätigt' : 'Ausstehend'}
                      </span>
                    </div>
                  </div>

                  {canManageCoRiders && (
                    <div className="flex items-center space-x-2 ml-4">
                      {coRider.status === 'pending' && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleCoRiderAction(id, 'approve')}
                            className="p-2 rounded-full text-green-600 hover:text-green-700 dark:text-green-400 dark:hover:text-green-300"
                            title="Anfrage annehmen"
                          >
                            <CheckCircle className="h-5 w-5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleCoRiderAction(id, 'deny')}
                            className="p-2 rounded-full text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                            title="Anfrage ablehnen"
                          >
                            <XCircle className="h-5 w-5" />
                          </button>
                        </>
                      )}
                      {coRider.status === 'approved' && (
                        <button
                          type="button"
                          onClick={() => handleCoRiderAction(id, 'remove')}
                          className="p-2 rounded-full text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                          title="Reitbeteiligung entfernen"
                        >
                          <UserMinus className="h-5 w-5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-md bg-red-50 dark:bg-red-900/50 p-4">
            <p className="text-sm text-red-700 dark:text-red-200">{error}</p>
          </div>
        )}
      </form>
    </Modal>
  );
};
