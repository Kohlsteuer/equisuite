import { findCoat } from '../../utils/coat';
import { Logo } from '../common/Logo';

/** Pferdesymbol in der Fellfarbe, ohne Angabe in Lila */
export const HorseAvatar = ({ color, className = 'h-16 w-16' }: { color?: string; className?: string }) => {
  const coat = findCoat(color);
  return (
    <div
      aria-hidden="true"
      data-coat={coat?.name ?? ''}
      className={`flex shrink-0 items-center justify-center rounded-md dark:ring-1 dark:ring-inset dark:ring-white/15 ${coat ? '' : 'bg-indigo-100 text-indigo-600 dark:bg-indigo-900 dark:text-indigo-200'} ${className}`}
      style={coat && { background: coat.background, color: coat.foreground }}
    >
      <Logo className="h-3/4 w-3/4" />
    </div>
  );
};
