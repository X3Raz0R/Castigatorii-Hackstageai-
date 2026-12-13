/**
 * Who and what is where on the map, in miniature units around the centre, and the
 * walk between two places. No React, no maplibre.
 */
import type { LngLat } from '@shared/contracts';
import type { Guest, GuestLocation } from '@shared/v2';
import { NIBIRU_CENTER, NIBIRU_ID, UNIT_M, gateById, gateTitle, pathLength, placeById, routeBetween, stageById, stageFront, walkGraphOf } from '@/data';
import { haversine, metresToLngLat, walkMinutes } from '@/lib/geo';
import { useMyLocation } from '@/lib/location';
import { useCrew } from '@/state/crew';
import type { MapTarget } from '@/state/map';
import { STANDS, toLngLat, toXY } from './scene/layout';
import type { XY } from './scene/geometry';

/** Within this distance of the target the walk is over. */
export const ARRIVAL_M = 15;
const MAX_REACH_M = 60;
/** The whole site, beach included, fits in this circle. */
const ON_SITE_M = 560;
/** Where a phone that is not at the festival stands: just inside the north gate, at the bottom of the opening view. */
export const DEMO_START: XY = [-150 / UNIT_M, 176 / UNIT_M];
/** A position older than this is not "now". */
const FRESH_MS = 20 * 60_000;

export const onSite = (p: LngLat): boolean => haversine(p, NIBIRU_CENTER) <= ON_SITE_M;

export interface Spot {
  xy: XY;
  /** Not a real position: the phone is not at the festival, or has no GPS fix. */
  simulated: boolean;
}

export function mySpot(fix = useMyLocation.getState().fix): Spot {
  if (fix) {
    const p: LngLat = [fix.lng, fix.lat];
    if (onSite(p)) return { xy: toXY(p), simulated: false };
  }
  return { xy: DEMO_START, simulated: true };
}

// ───────────────────────────── people ────────────────────────────────

export interface MapPerson {
  guest: Guest;
  simulated: boolean;
  /** When the position was sent; null for sample people, who are always moving. */
  seenAt: number | null;
  /** Position at a time in ms. */
  at(now: number): XY;
}

/** SAMPLE people: shown only while no real friend shares a position, always labelled "simulat". */
const SAMPLE_NAMES = ['Mara', 'Vlad', 'Ioana', 'Andrei'];
/** Each walks between these two spots (metres from the centre), spread over the opening view. */
const SAMPLE_WALKS: [XY, XY][] = [
  [[-76, 19], [-168, -3]],
  [[-135, 120], [-58, 40]],
  [[-62, 118], [20, 95]],
  [[116, -110], [78, -205]],
];
const STROLL_UPS = 0.35;

const graph = walkGraphOf(NIBIRU_ID);
const real = ([east, north]: XY): LngLat => metresToLngLat(NIBIRU_CENTER, east, north);

/** Back and forth along a polyline. */
function stroll(points: XY[], metres: number): XY {
  const legs = points.slice(1).map((p, i) => Math.hypot(p[0] - points[i][0], p[1] - points[i][1]));
  const total = legs.reduce((a, b) => a + b, 0);
  const lap = metres % (2 * total);
  let left = lap > total ? 2 * total - lap : lap;
  for (let i = 0; i < legs.length; i++) {
    if (left <= legs[i]) {
      const t = left / legs[i];
      return [points[i][0] + (points[i + 1][0] - points[i][0]) * t, points[i][1] + (points[i + 1][1] - points[i][1]) * t];
    }
    left -= legs[i];
  }
  return points[points.length - 1];
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** A friend whose phone is not at the festival stands at a fixed point of some path. */
function standIn(id: string): XY {
  const h = hash(id);
  const [a, b] = graph.edges[h % graph.edges.length].map((i) => toXY(real(graph.points[i])));
  const t = 0.25 + ((h >>> 8) % 100) / 200;
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

export function peopleOnMap(people: Record<string, Guest>, locations: Record<string, GuestLocation>, now = Date.now()): MapPerson[] {
  const live = Object.values(locations).flatMap((l): MapPerson[] => {
    const guest = people[l.guestId];
    if (!guest || now - l.at > FRESH_MS) return [];
    const p: LngLat = [l.lng, l.lat];
    const here = onSite(p);
    const xy = here ? toXY(p) : standIn(l.guestId);
    return [{ guest, simulated: !here, seenAt: l.at, at: () => xy }];
  });
  if (live.length > 0) return live;

  const known = Object.values(people).filter((p) => p.id.startsWith('sample:'));
  return SAMPLE_WALKS.map(([from, to], i) => {
    const walk = routeBetween(NIBIRU_ID, real(from), real(to)).map(toXY);
    const name = SAMPLE_NAMES[i];
    const guest = known[i] ?? { id: `sample:${name.toLowerCase()}`, name, hue: Math.round((i * 137.5 + 330) % 360) };
    return { guest, simulated: true, seenAt: null, at: (t) => stroll(walk, (t / 1000) * STROLL_UPS + i * 21) };
  });
}

export function personOnMap(guestId: string, now = Date.now()): MapPerson | null {
  const { people, locations } = useCrew.getState();
  return peopleOnMap(people, locations, now).find((p) => p.guest.id === guestId) ?? null;
}

// ───────────────────────────── walks ─────────────────────────────────

export interface Walk {
  label: string;
  path: LngLat[];
  metres: number;
  minutes: number;
  /** One of the two ends is not a real position. */
  simulated: boolean;
  arrived: boolean;
}

export function targetSpot(target: MapTarget, now = Date.now()): { label: string; at: LngLat; simulated: boolean; /** Metres from its middle to its edge, for big things. */ reach?: number } | null {
  if (target.kind === 'stage') {
    const at = stageFront(target.id);
    const stage = stageById(target.id);
    if (at && stage) return { label: stage.name, at, simulated: false };
    const place = placeById(target.id);
    if (!place) return null;
    // To a stand's counter, or to the middle of anything else.
    const stand = STANDS.find((s) => s.id === place.id);
    const reach = stand ? stand.d / 2 + 0.8 : 0;
    const θ = ((stand?.facing ?? 0) * Math.PI) / 180;
    return { label: place.name, at: stand ? toLngLat([stand.x + Math.sin(θ) * reach, stand.y + Math.cos(θ) * reach]) : metresToLngLat(NIBIRU_CENTER, place.east, place.north), simulated: false, reach: stand ? 0 : Math.min(MAX_REACH_M, Math.max(place.w, place.d) / 2) };
  }
  if (target.kind === 'gate') {
    const gate = gateById(target.id);
    return gate ? { label: gateTitle(gate), at: gate.position, simulated: false, reach: gate.radius * UNIT_M } : null;
  }
  const person = personOnMap(target.id, now);
  return person ? { label: person.guest.name || 'Prieten', at: toLngLat(person.at(now)), simulated: person.simulated } : null;
}

export function walkTo(target: MapTarget, now = Date.now()): Walk | null {
  const to = targetSpot(target, now);
  if (!to) return null;
  const me = mySpot();
  const from = toLngLat(me.xy);
  const path = routeBetween(NIBIRU_ID, from, to.at);
  const metres = pathLength(path);
  return {
    label: to.label,
    path,
    metres,
    minutes: walkMinutes(metres),
    simulated: me.simulated || to.simulated,
    arrived: !me.simulated && haversine(from, to.at) <= ARRIVAL_M + (to.reach ?? 0),
  };
}
