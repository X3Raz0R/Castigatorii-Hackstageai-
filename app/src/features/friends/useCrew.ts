import { useEffect, useMemo, useState } from 'react';
import type { Friend, LocationFix } from '@shared/contracts';
import { useFriends } from '@/state/friends';
import { useSession } from '@/state/session';
import { crewRow } from './crew';
import type { CrewRow } from './crew';
import { byDistance } from './format';

export { crewRow };
export type { CrewRow };

/** Re-renders every `ms` so "2 min ago" and staleness stay true without new data. */
export function useNow(ms = 15_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export interface Crew {
  accepted: CrewRow[];
  incoming: Friend[];
  outgoing: Friend[];
  myFix: LocationFix | null;
  heading: number | null;
  now: number;
}

/** Friends split by status; accepted ones sorted nearest first with live distance. */
export function useCrew(): Crew {
  const friends = useFriends((s) => s.friends);
  const fixes = useFriends((s) => s.fixes);
  const myFix = useFriends((s) => s.myFix);
  const me = useSession((s) => s.me?.id);
  const now = useNow();

  return useMemo(() => {
    const accepted: CrewRow[] = [];
    const incoming: Friend[] = [];
    const outgoing: Friend[] = [];
    for (const f of friends) {
      if (f.profile.id === me) continue;
      if (f.status === 'accepted') accepted.push(crewRow(f, fixes[f.profile.id] ?? null, myFix, now));
      else if (f.status === 'pending_in') incoming.push(f);
      else outgoing.push(f);
    }
    accepted.sort(byDistance);
    incoming.sort((a, b) => b.since - a.since);
    outgoing.sort((a, b) => b.since - a.since);
    return { accepted, incoming, outgoing, myFix, heading: myFix?.heading ?? null, now };
  }, [friends, fixes, myFix, me, now]);
}
