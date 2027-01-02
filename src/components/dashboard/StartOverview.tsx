import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { format, isToday, isTomorrow } from 'date-fns';
import { de } from 'date-fns/locale';
import { ChevronRight } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useFeatureFlags } from '../../contexts/FeatureFlagsContext';
import { useUserData } from '../../hooks/useUserData';
import { loadStartOverview } from '../../lib/startOverview';
import { Logo } from '../common/Logo';

const dayLabel = (date: Date) => (isToday(date) ? 'Heute' : isTomorrow(date) ? 'Morgen' : format(date, 'EEEE, d. MMM', { locale: de }));
const initials = (name: string) => name.trim().split(/\s+/).map((part) => part[0]).filter((_, i, all) => i === 0 || i === all.length - 1).join('').toUpperCase();

const heroButton = 'relative mt-5 inline-flex min-h-[48px] items-center justify-center rounded-md bg-white px-6 font-semibold text-indigo-600 transition active:scale-95 active:bg-indigo-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-indigo-600';

/** Begrüßung, nächste eigene Buchung und freie Plätze von heute */
export const StartOverview = () => {
  const { user } = useAuth();
  const { userData } = useUserData();
  const { features } = useFeatureFlags();
  const [data, setData] = useState<Awaited<ReturnType<typeof loadStartOverview>> | null>(null);
  const uid = user?.uid;
  const active = features.bookingSystem;

  useEffect(() => {
    if (!uid || !active) return;
    let current = true;
    loadStartOverview(uid).then((result) => current && setData(result));
    return () => { current = false; };
  }, [uid, active]);

  const name = userData?.name?.trim() ?? '';
  const next = data?.next;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-gray-600 dark:text-gray-400">{format(new Date(), 'EEEE, d. MMMM', { locale: de })}</p>
          <h2 className="truncate text-3xl font-bold text-gray-900 dark:text-white">Hallo{name && ` ${name.split(/\s+/)[0]}`}</h2>
        </div>
        {name && (
          <Link
            to="/dashboard/settings"
            aria-label="Deine Einstellungen"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-indigo-100 font-semibold text-indigo-600 transition active:scale-95 active:bg-indigo-200 dark:bg-indigo-900 dark:text-indigo-200 dark:active:bg-indigo-800 lg:hidden"
          >
            {initials(name)}
          </Link>
        )}
      </div>

      {active && (
        <div className="grid gap-4 lg:grid-cols-2">
          {!data && <div aria-hidden="true" className="h-[13.5rem] animate-pulse rounded-2xl bg-gray-200/60 dark:bg-gray-800" />}

          {data && (
            <section aria-label="Deine nächste Buchung" className="relative overflow-hidden rounded-2xl bg-indigo-600 p-5 text-white dark:bg-indigo-700">
              <Logo className="pointer-events-none absolute -right-12 -top-4 h-60 w-60 opacity-[0.16]" />
              {next ? (
                <>
                  <p className="relative font-medium text-indigo-100">Deine nächste Buchung</p>
                  <h3 className="relative mt-1.5 text-3xl font-bold leading-tight">{dayLabel(next.start)}, {format(next.start, 'HH:mm')}</h3>
                  <p className="relative mt-2 text-lg">{next.facilityName} mit {next.horseName}</p>
                  <Link to="/dashboard/bookings" state={{ facilityId: next.facilityId, date: next.start.getTime() }} className={heroButton}>Im Kalender ansehen</Link>
                </>
              ) : (
                <>
                  <h3 className="relative text-3xl font-bold leading-tight">Zeit zum Reiten?</h3>
                  {/* undefined: konnte nicht geladen werden, dann nichts behaupten */}
                  <p className="relative mt-2 text-lg">{next === null ? 'Du hast gerade keine Buchung.' : 'Sieh nach, was heute frei ist.'}</p>
                  <Link to="/dashboard/bookings" className={heroButton}>Platz buchen</Link>
                </>
              )}
            </section>
          )}

          {data && data.today.length > 0 && (
            <section aria-label="Heute noch frei" className="rounded-2xl bg-white p-5 dark:bg-gray-800">
              <h3 className="text-lg font-bold text-gray-900 dark:text-white">Heute noch frei</h3>
              <ul className="-mx-2 mt-2">
                {data.today.map((facility) => (
                  <li key={facility.id}>
                    <Link
                      to="/dashboard/bookings"
                      state={{ facilityId: facility.id }}
                      className="flex min-h-[56px] items-center gap-3 rounded-md px-2 py-2 transition hover:bg-gray-50 active:scale-[0.98] active:bg-gray-100 dark:hover:bg-gray-700/50 dark:active:bg-gray-700"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline justify-between gap-3">
                          <span className="truncate font-semibold text-gray-900 dark:text-white">{facility.name}</span>
                          <span className="shrink-0 text-sm text-gray-600 dark:text-gray-300">
                            {facility.total > 0 ? `${facility.free} von ${facility.total} Plätzen` : facility.closed ? 'Geschlossen' : 'Für heute vorbei'}
                          </span>
                        </span>
                        {facility.total > 0 && (
                          <span className="mt-2 block h-2 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
                            <span className="block h-full rounded-full bg-indigo-600 dark:bg-indigo-400" style={{ width: `${(facility.free / facility.total) * 100}%` }} />
                          </span>
                        )}
                      </span>
                      <ChevronRight className="h-5 w-5 shrink-0 text-gray-500 dark:text-gray-400" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
