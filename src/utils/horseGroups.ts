interface GroupableHorse {
  id: string;
  name: string;
  owner?: { id: string };
  coRiders?: { [userId: string]: { status: string } };
}

export interface HorseGroup<T> {
  title: string | null;
  horses: T[];
}

/** Pferdeauswahl für Verwalter: Jedes Pferd steht nur in der obersten passenden Gruppe. */
export const groupHorses = <T extends GroupableHorse>(
  horses: T[],
  uid: string | undefined,
  justBookedHorseId: string | null,
  recentHorseIds: string[]
): HorseGroup<T>[] => {
  const byName = [...horses].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'de', { sensitivity: 'base', numeric: true }));
  const isOwn = (h: T) => !!uid && (h.owner?.id === uid || h.coRiders?.[uid]?.status === 'approved');
  const recent = recentHorseIds.flatMap((id) => horses.find((h) => h.id === id) ?? []);

  const used = new Set<string>();
  const take = (title: string, candidates: T[]): HorseGroup<T> => {
    const rest = candidates.filter((h) => !used.has(h.id));
    rest.forEach((h) => used.add(h.id));
    return { title, horses: rest };
  };

  return [
    take('Gerade gebucht', horses.filter((h) => h.id === justBookedHorseId)),
    take('Eigene und Reitbeteiligungen', byName.filter(isOwn)),
    take('Zuletzt von dir gebucht', recent),
    take('Alle weiteren Pferde', byName)
  ].filter((group) => group.horses.length > 0);
};
