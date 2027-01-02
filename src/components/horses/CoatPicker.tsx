import { COATS, findCoat } from '../../utils/coat';
import { HorseAvatar } from './HorseAvatar';

/** Freiwillige Auswahl der Fellfarbe. Nochmals Antippen entfernt sie wieder. */
export const CoatPicker = ({ value, onChange }: { value: string; onChange: (value: string) => void }) => {
  const selected = findCoat(value)?.name;
  return (
    <div role="group" aria-label="Fellfarbe" className="mt-1 grid grid-cols-4 gap-2 sm:grid-cols-8">
      {COATS.map(({ name }) => (
        <button
          key={name}
          type="button"
          aria-pressed={selected === name}
          onClick={() => onChange(selected === name ? '' : name)}
          className={`flex min-w-0 flex-col items-center gap-1.5 rounded-md px-1 py-2 text-xs transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${selected === name
            ? 'bg-indigo-100 font-semibold text-indigo-700 ring-2 ring-indigo-600 dark:bg-indigo-900 dark:text-indigo-100 dark:ring-indigo-400'
            : 'text-gray-700 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700'}`}
        >
          <HorseAvatar color={name} className="h-12 w-12" />
          <span className="max-w-full hyphens-auto break-words leading-tight" lang="de">{name}</span>
        </button>
      ))}
    </div>
  );
};
