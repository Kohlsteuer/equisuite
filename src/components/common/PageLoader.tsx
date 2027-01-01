import { Loader2 } from 'lucide-react';

export const PageLoader = () => (
  <div role="status" aria-label="Lädt" className="flex items-center justify-center h-64">
    <Loader2 className="h-8 w-8 animate-spin text-indigo-600 dark:text-indigo-400" />
  </div>
);
