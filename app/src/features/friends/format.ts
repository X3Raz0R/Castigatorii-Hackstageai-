import { LOCATION_STALE_MS, QR_USER_PREFIX, USER_ID_ALPHABET, USER_ID_LENGTH, USER_ID_PREFIX } from '@shared/contracts';
import type { LocationFix, UserId } from '@shared/contracts';
import { bearing, fixToLngLat, haversine } from '@/lib/geo';

/**
 * The four code characters of a Nibi id as the user types them. The field shows
 * a fixed "NIBI-" in front, so this keeps only what follows it — but a pasted
 * "nibi-7k3f", "NIBI 7K3F" or a whole QR payload is understood too.
 * Characters outside the read-aloud alphabet (0, O, 1, I, L) are dropped.
 */
export function formatIdInput(raw: string): string {
  let s = raw.trim();
  if (s.toLowerCase().startsWith(QR_USER_PREFIX)) s = s.slice(QR_USER_PREFIX.length);
  s = s.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (s.startsWith('NIBI')) s = s.slice(4);
  let out = '';
  for (const ch of s) {
    if (USER_ID_ALPHABET.includes(ch)) out += ch;
    if (out.length === USER_ID_LENGTH) break;
  }
  return out;
}

/** The full id once all four characters are there, otherwise null. */
export function idFromInput(code: string): UserId | null {
  return code.length === USER_ID_LENGTH && formatIdInput(code) === code ? USER_ID_PREFIX + code : null;
}

/** "NIBI-7K3F" → "7K3F" (for showing the code in large type next to a small prefix). */
export function idCode(id: UserId): string {
  return id.startsWith(USER_ID_PREFIX) ? id.slice(USER_ID_PREFIX.length) : id;
}

export type AgeUnit = 'now' | 'min' | 'hour' | 'day';

export interface Age {
  unit: AgeUnit;
  n: number;
}

/** Coarse age of a timestamp for "last seen 2 min ago". Future timestamps count as now. */
export function ageOf(ts: number, now: number): Age {
  const ms = Math.max(0, now - ts);
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return { unit: 'now', n: 0 };
  if (minutes < 60) return { unit: 'min', n: minutes };
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return { unit: 'hour', n: hours };
  return { unit: 'day', n: Math.floor(hours / 24) };
}

export function isStale(fix: Pick<LocationFix, 'ts'> | null | undefined, now: number): boolean {
  return !fix || now - fix.ts > LOCATION_STALE_MS;
}

/**
 * Angle to turn an "up" arrow so it points at the target: the bearing to the
 * target minus where the phone is facing, in 0–360. With no heading the arrow
 * is simply north-up, like a map.
 */
export function relativeBearing(bearingDeg: number, headingDeg: number | null | undefined): number {
  const heading = headingDeg ?? 0;
  return (((bearingDeg - heading) % 360) + 360) % 360;
}

const CARDINALS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;
export type Cardinal = (typeof CARDINALS)[number];

export function cardinal(bearingDeg: number): Cardinal {
  const norm = ((bearingDeg % 360) + 360) % 360;
  return CARDINALS[Math.round(norm / 45) % 8];
}

export interface Reach {
  /** Metres between me and the friend. */
  distance: number;
  /** Compass bearing from me to the friend, 0–360. */
  bearing: number;
}

/** Distance and direction to a friend; null until both positions are known. */
export function reachOf(mine: LocationFix | null | undefined, theirs: LocationFix | null | undefined): Reach | null {
  if (!mine || !theirs) return null;
  const a = fixToLngLat(mine);
  const b = fixToLngLat(theirs);
  return { distance: haversine(a, b), bearing: bearing(a, b) };
}

/** Nearest first; friends with no known distance go last, then by name. */
export function byDistance<T extends { distance: number | null; name: string }>(a: T, b: T): number {
  if (a.distance !== null && b.distance !== null) return a.distance - b.distance || a.name.localeCompare(b.name);
  if (a.distance !== null) return -1;
  if (b.distance !== null) return 1;
  return a.name.localeCompare(b.name);
}

/** Below this many metres between two fixes a friend counts as standing still (GPS jitter). */
const MOVING_MIN_M = 4;
/** A fix older than this says nothing about movement right now. */
const MOVING_FRESH_MS = 45_000;

/** True when the newest fix shows real movement since the previous one. */
export function isMoving(previous: LocationFix | null, current: LocationFix | null, now: number): boolean {
  if (!previous || !current || previous.ts === current.ts) return false;
  if (now - current.ts > MOVING_FRESH_MS) return false;
  return haversine(fixToLngLat(previous), fixToLngLat(current)) >= MOVING_MIN_M;
}
