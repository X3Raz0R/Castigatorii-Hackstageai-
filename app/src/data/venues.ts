/**
 * The two venues.
 *
 *  - `nibiru`: the festival site at Costinești, drawn as our own stylized 3D map.
 *    Positions come from docs/venue-research.md (metres east/north of the centre).
 *  - `hackstage`: real streets around wherever the phone is. Its centre (the
 *    "anchor") is unknown until the first GPS fix, then persisted.
 *
 * Venue, stage and gate objects keep their identity; when the hackstage anchor
 * moves they are updated in place and `onVenuesChanged` listeners fire. React
 * code re-renders with `useVenuesRevision()` from `@/data`.
 */
import type { LngLat, Unsub, Venue } from '@shared/contracts';
import { boundsAround, haversine } from '@/lib/geo';
import { readJson, writeJson } from '@/lib/storage';

export const NIBIRU_ID = 'nibiru';
export const HACKSTAGE_ID = 'hackstage';

/** Origin of the official venue map's projection; falls on the central plaza. */
export const NIBIRU_CENTER: LngLat = [28.643956, 43.964672];

/** Shown only until the first GPS fix arrives: central Bucharest. */
const HACKSTAGE_FALLBACK: LngLat = [26.1025, 44.4268];
const ANCHOR_KEY = 'nibi:hackstage-anchor';
/** A fix this far from the saved anchor means the demo moved to another building. */
const REANCHOR_DISTANCE_M = 1500;

function isLngLat(value: unknown): value is LngLat {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === 'number' &&
    typeof value[1] === 'number' &&
    Math.abs(value[0]) <= 180 &&
    Math.abs(value[1]) <= 90
  );
}

const saved = readJson<unknown>(ANCHOR_KEY, null);
let anchor: LngLat | null = isLngLat(saved) ? saved : null;

const nibiru: Venue = {
  id: NIBIRU_ID,
  name: 'Nibiru',
  mapKind: 'stylized',
  center: NIBIRU_CENTER,
  zoom: 15.7,
  pitch: 55,
  bearing: -18,
  // Fenced core is ~525 × 450 m; leave room for the camping, parking and the sea.
  bounds: boundsAround(NIBIRU_CENTER, 760, 700),
};

const hackstage: Venue = {
  id: HACKSTAGE_ID,
  name: 'HackStage',
  mapKind: 'street',
  center: anchor ?? HACKSTAGE_FALLBACK,
  zoom: 17.4,
  pitch: 58,
  bearing: -20,
  bounds: boundsAround(anchor ?? HACKSTAGE_FALLBACK, 450, 450),
};

export const venues: Venue[] = [nibiru, hackstage];

/**
 * The venue whose bounds contain `lngLat`; failing that, the nearer venue when
 * it is within a few km (a friend just outside the fence). Null when the point
 * is near neither, so callers keep the venue on screen.
 */
export function venueAt(lngLat: LngLat): Venue | null {
  if (!isLngLat(lngLat)) return null;
  const [lng, lat] = lngLat;
  // An unanchored hackstage sits on a placeholder spot: it matches nothing.
  const placed = venues.filter((v) => v.id !== HACKSTAGE_ID || anchor);
  const inside = placed.find(({ bounds: [w, s, e, n] }) => lng >= w && lng <= e && lat >= s && lat <= n);
  if (inside) return inside;
  let best: Venue | null = null;
  let bestM = 5_000;
  for (const v of placed) {
    const m = haversine(v.center, lngLat);
    if (m < bestM) {
      best = v;
      bestM = m;
    }
  }
  return best;
}

export function venueById(id: string): Venue | undefined {
  return venues.find((v) => v.id === id);
}

/** Centre that a venue's metre offsets are measured from. */
export function venueOrigin(venueId: string): LngLat {
  return venueById(venueId)?.center ?? NIBIRU_CENTER;
}

// ─────────────────────────── hackstage anchor ────────────────────────

export function getHackstageAnchor(): LngLat | null {
  return anchor;
}

const rebuilders = new Set<() => void>();
const listeners = new Set<() => void>();
let revision = 0;

/** Internal: stages/gates/walkways recompute their coordinates before listeners run. */
export function registerRebuilder(fn: () => void): void {
  rebuilders.add(fn);
}

/** Fires after venue geometry changed (today: only when the hackstage anchor moves). */
export function onVenuesChanged(cb: () => void): Unsub {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/** Monotonic counter for `useSyncExternalStore`. */
export function venuesRevision(): number {
  return revision;
}

/** Pins the hackstage venue to a real-world position and persists it. */
export function setHackstageAnchor(lngLat: LngLat): void {
  if (!isLngLat(lngLat)) return;
  if (anchor && anchor[0] === lngLat[0] && anchor[1] === lngLat[1]) return;
  anchor = [lngLat[0], lngLat[1]];
  writeJson(ANCHOR_KEY, anchor);
  hackstage.center = anchor;
  hackstage.bounds = boundsAround(anchor, 450, 450);
  revision += 1;
  for (const fn of rebuilders) fn();
  for (const cb of listeners) {
    try {
      cb();
    } catch (err) {
      console.error('[nibi] venue listener failed', err);
    }
  }
}

/**
 * Called with every GPS fix of the user: anchors hackstage on the first one,
 * and again if the phone turns up far away from a stale saved anchor.
 * Returns true when the anchor changed.
 */
export function maybeAnchorHackstage(lngLat: LngLat): boolean {
  if (!isLngLat(lngLat)) return false;
  if (anchor && haversine(anchor, lngLat) < REANCHOR_DISTANCE_M) return false;
  setHackstageAnchor(lngLat);
  return true;
}

// ───────────────────────────── active venue ──────────────────────────

let activeVenue: () => string = () => NIBIRU_ID;

/** `state/map.ts` registers itself here so data lookups can prefer the venue on screen. */
export function setActiveVenueResolver(fn: () => string): void {
  activeVenue = fn;
}

export function activeVenueId(): string {
  try {
    return activeVenue();
  } catch {
    return NIBIRU_ID;
  }
}
