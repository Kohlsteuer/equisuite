import React from 'react';
import type { HorseProfile } from '../../../../types/horseProfile';

interface BasicInfoSectionProps {
  horse: HorseProfile;
}

export const BasicInfoSection: React.FC<BasicInfoSectionProps> = ({ horse }) => {
  const calculateAge = (dateOfBirth?: string) => {
    if (!dateOfBirth) return null;
    const birthDate = new Date(dateOfBirth);
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const monthDiff = today.getMonth() - birthDate.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }
    return age;
  };

  const age = calculateAge(horse.dateOfBirth);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
      <div>
        <h4 className="text-sm font-medium text-gray-500 dark:text-gray-400">Name</h4>
        <p className="mt-1 text-sm text-gray-900 dark:text-white">{horse.name}</p>
      </div>

      <div>
        <h4 className="text-sm font-medium text-gray-500 dark:text-gray-400">Rasse</h4>
        <p className="mt-1 text-sm text-gray-900 dark:text-white">{horse.breed}</p>
      </div>

      <div>
        <h4 className="text-sm font-medium text-gray-500 dark:text-gray-400">Geschlecht</h4>
        <p className="mt-1 text-sm text-gray-900 dark:text-white">
          {horse.gender === 'mare' ? 'Stute' : 
           horse.gender === 'stallion' ? 'Hengst' : 'Wallach'}
        </p>
      </div>

      <div>
        <h4 className="text-sm font-medium text-gray-500 dark:text-gray-400">Farbe</h4>
        <p className="mt-1 text-sm text-gray-900 dark:text-white">{horse.color}</p>
      </div>

      {horse.dateOfBirth && (
        <div>
          <h4 className="text-sm font-medium text-gray-500 dark:text-gray-400">Alter</h4>
          <p className="mt-1 text-sm text-gray-900 dark:text-white">
            {age} Jahre ({new Date(horse.dateOfBirth).toLocaleDateString('de-DE')})
          </p>
        </div>
      )}

      {horse.registrationNumber && (
        <div>
          <h4 className="text-sm font-medium text-gray-500 dark:text-gray-400">Registrierungsnummer</h4>
          <p className="mt-1 text-sm text-gray-900 dark:text-white">{horse.registrationNumber}</p>
        </div>
      )}

      {horse.microchipNumber && (
        <div>
          <h4 className="text-sm font-medium text-gray-500 dark:text-gray-400">Chip-Nummer</h4>
          <p className="mt-1 text-sm text-gray-900 dark:text-white">{horse.microchipNumber}</p>
        </div>
      )}

      <div>
        <h4 className="text-sm font-medium text-gray-500 dark:text-gray-400">Besitzer</h4>
        <p className="mt-1 text-sm text-gray-900 dark:text-white">{horse.owner.name}</p>
      </div>
    </div>
  );
};