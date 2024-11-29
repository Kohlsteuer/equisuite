const renderSlotContent = () => {
  switch(slotStatus) {
    case 'verfügbar':
      return (
        <div className="absolute inset-0 flex items-center justify-center" data-tip="Verfügbar">
          Verfügbar
        </div>
      );
    case 'voll':
      return (
        <div className="absolute inset-0 flex items-center justify-center text-red-600" data-tip="Voll">
          Voll
        </div>
      );
    case 'blockiert':
      return (
        <div className="absolute inset-0 flex items-center justify-center text-pink-600" data-tip="Blockiert">
          Blockiert
        </div>
      );
    case 'nichtBuchbar':
      return (
        <div className="absolute inset-0 flex items-center justify-center text-gray-500" data-tip={getBookingRestrictionMessage(slotStart)}>
          Nicht buchbar
        </div>
      );
    case 'geschlossen':
      return (
        <div className="absolute inset-0 flex items-center justify-center text-gray-500" data-tip="Geschlossen">
          Geschlossen
        </div>
      );
    default:
      return null;
  }
};
