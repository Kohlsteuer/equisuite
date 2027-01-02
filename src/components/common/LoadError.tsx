export const LoadError = () => (
  <div role="alert" className="p-6 text-center">
    <p className="mb-4 text-gray-700 dark:text-gray-300">
      Dieser Bereich konnte nicht geladen werden. Bitte prüfe deine Internetverbindung.
    </p>
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="px-4 py-2 rounded-md bg-indigo-600 text-white hover:bg-indigo-700 active:scale-95 active:bg-indigo-800 transition"
    >
      Erneut versuchen
    </button>
  </div>
);
