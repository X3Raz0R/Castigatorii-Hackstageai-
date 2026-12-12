/**
 * Who and what is where on the map, in metres around the venue centre, and the
 * walk between two places. No React, no maplibre.
 */
import type { LngLat } from '@shared/contracts';
import type { Guest, GuestLocation } from '@shared/v2';
import { NIBIRU_CENTER, NIBIRU_ID, gateById, pathLength, routeBetween, stageById, stageFront, walkGraphOf } from '@/data';
import { haversine, metresToLngLat, walkMinutes } from '@/lib/geo';
import { useMyLocation } from '@/lib/location';
import { useCrew } from '@/state/crew';
import type { MapTarget } from '@/state/map';
import { toXY } from './scene/layout';
import type { XY } from './scene/geometry';

/** Within this distance of the target the walk is over. */
export const ARRIVAL_M = 15;
/** The whole site, beach included, fits in this circle. */
const ON_SITE_M = 560;
/** Where a phone that is not at the festival stands: on the path to the beach, six minutes from Tokyo. */
export const DEMO_START: XY = [125, -85];
/** A position older than this is not "now". */
const FRESH_MS = 20 * 60_000;

export const toLngLat = ([x, y]: XY): LngLat => metresToLngLat(NIBIRU_CENTER, x, y);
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
const SAMPLE_WALKS = [
  ['prom2', 'foodRow', 'prom4', 'lumoBar'],
  ['arenaIn', 'arenaGate', 'west', 'lumo'],
  ['beachGate', 'beach', 'beachSouth'],
  ['fool', 'east2', 'spaceFront', 'east1'],
];
const STROLL_MPS = 0.7;

const graph = walkGraphOf(NIBIRU_ID);
const node = (id: string): XY => graph.points[graph.ids.indexOf(id)];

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
  const [a, b] = graph.edges[h % graph.edges.length].map((i) => graph.points[i]);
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
  return SAMPLE_WALKS.map((ids, i) => {
    const walk = ids.map(node);
    const name = SAMPLE_NAMES[i];
    const guest = known[i] ?? { id: `sample:${name.toLowerCase()}`, name, hue: Math.round((i * 137.5 + 330) % 360) };
    return { guest, simulated: true, seenAt: null, at: (t) => stroll(walk, (t / 1000) * STROLL_MPS + i * 83) };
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

export function targetSpot(target: MapTarget, now = Date.now()): { label: string; at: LngLat; simulated: boolean } | null {
  if (target.kind === 'stage') {
    const at = stageFront(target.id);
    const stage = stageById(target.id);
    return at && stage ? { label: stage.name, at, simulated: false } : null;
  }
  if (target.kind === 'gate') {
    const gate = gateById(target.id);
    return gate ? { label: `Portal ${gate.name}`, at: gate.position, simulated: false } : null;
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
    arrived: !me.simulated && haversine(from, to.at) <= ARRIVAL_M,
  };
}
