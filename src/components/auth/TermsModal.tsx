import React from 'react';
import { Modal } from '../common/Modal';

interface TermsModalProps {
  isOpen: boolean;
  onAccept: () => void;
  onDecline: () => void;
}

export const TermsModal: React.FC<TermsModalProps> = ({
  isOpen,
  onAccept,
  onDecline
}) => {
  const renderFooter = () => (
    <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
      <button
        onClick={onDecline}
        className="w-full sm:w-auto px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-md shadow-sm text-sm font-medium text-red-600 dark:text-red-400 bg-white dark:bg-gray-800 hover:bg-gray-50 dark:hover:bg-gray-700"
      >
        Ablehnen
      </button>
      <button
        onClick={onAccept}
        className="w-full sm:w-auto px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-600"
      >
        Akzeptieren
      </button>
    </div>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {}}
      title="Nutzungsbedingungen"
      footer={renderFooter()}
      size="lg"
      showClose={false}
    >
      <div className="prose dark:prose-invert max-w-none">
        <h3>Willkommen bei Stallmanagement</h3>
        
        <p>
          Bevor Sie fortfahren können, bitten wir Sie, unseren Nutzungsbedingungen zuzustimmen. 
          Diese Bedingungen sind wichtig für einen reibungslosen und sicheren Betrieb der Plattform.
        </p>

        <h4>1. Allgemeine Bestimmungen</h4>
        <p>
          Die Nutzung dieser Software unterliegt den folgenden Bedingungen. Mit der Nutzung 
          erklären Sie sich mit diesen Bedingungen einverstanden.
        </p>

        <h4>2. Datenschutz</h4>
        <p>
          Wir verpflichten uns zum Schutz Ihrer persönlichen Daten. Alle erhobenen Daten 
          werden vertraulich behandelt und nur für die vorgesehenen Zwecke verwendet.
        </p>

        <h4>3. Nutzungsregeln</h4>
        <ul>
          <li>Respektvoller Umgang mit allen Nutzern</li>
          <li>Keine missbräuchliche Nutzung der Plattform</li>
          <li>Wahrheitsgemäße Angaben bei der Registrierung und Nutzung</li>
          <li>Einhaltung aller geltenden Gesetze und Vorschriften</li>
        </ul>

        <h4>4. Haftungsausschluss</h4>
        <p>
          Die Betreiber der Plattform übernehmen keine Haftung für Schäden, die durch 
          die Nutzung der Software entstehen können.
        </p>

        <div className="bg-yellow-50 dark:bg-yellow-900/50 p-4 rounded-lg mt-4">
          <p className="text-sm text-yellow-800 dark:text-yellow-200">
            <strong>Wichtiger Hinweis:</strong> Wenn Sie diese Nutzungsbedingungen nicht 
            akzeptieren, wird Ihr Account deaktiviert und Sie können die Plattform nicht 
            nutzen.
          </p>
        </div>
      </div>
    </Modal>
  );
};