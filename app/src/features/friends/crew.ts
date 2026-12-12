import type { Friend, LocationFix } from '@shared/contracts';
import { isStale, reachOf } from './format';
import type { Reach } from './format';

export interface CrewRow {
  friend: Friend;
  name: string;
  fix: LocationFix | null;
  reach: Reach | null;
  /** Metres, or null when either position is unknown. */
  distance: number | null;
  stale: boolean;
}

export function crewRow(friend: Friend, fix: LocationFix | null, myFix: LocationFix | null, now: number): CrewRow {
  // A stale own fix still gives a usable distance; only the friend's age matters for "last seen".
  const reach = reachOf(myFix, fix);
  return { friend, name: friend.profile.name, fix, reach, distance: reach ? reach.distance : null, stale: isStale(fix, now) };
}
