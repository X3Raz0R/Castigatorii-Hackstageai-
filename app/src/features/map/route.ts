/**
 * Route planning for the map, as pure functions: where a route starts, which
 * path it takes, how long it is and when the user has arrived. The map's route
 * controller feeds it positions; nothing here touches maplibre or React.
 */
import type { Gate, LngLat } from '@shared/contracts';
import { pathLength, routeBetween } from '@/data/walkways';
import { haversine, walkMinutes } from '@/lib/geo';

/** Within this distance of the target the route is done. */
export const ARRIVAL_M = 15;

/** Beyond this distance from the venue centre the user is "not on site". */
export function onSiteRadius(venueId: string): number {
  return venueId === 'nibiru' ? 450 : 400;
}

export interface RoutePlanInput {
  venueId: string;
  venueCenter: LngLat;
  /** The user's position; null without a GPS fix. */
  me: LngLat | null;
  target: LngLat;
  /** The venue's entrances, used when the user is not on site. */
  entrances: Pick<Gate, 'name' | 'position'>[];
}

export interface RoutePlan {
  path: LngLat[];
  distance: number;
  minutes: number;
  /** Name of the entrance the route starts at when the user is not on site. */
  fromGate: string | null;
  /** Distance between the user and the venue centre when not on site. */
  awayM: number | null;
  /** True once the user is within ARRIVAL_M of the target (only when on site). */
  arrived: boolean;
}

function nearest<T extends { position: LngLat }>(items: T[], to: LngLat): T | null {
  let best: T | null = null;
  let bestD = Infinity;
  for (const item of items) {
    const d = haversine(item.position, to);
    if (d < bestD) {
      bestD = d;
      best = item;
    }
  }
  return best;
}

export function planRoute(input: RoutePlanInput): RoutePlan {
  const { venueId, venueCenter, me, target, entrances } = input;
  const awayM = me ? haversine(me, venueCenter) : null;
  const onSite = me !== null && awayM !== null && awayM <= onSiteRadius(venueId);

  let start: LngLat;
  let fromGate: string | null = null;
  if (onSite && me) {
    start = me;
  } else {
    // Off site (or no GPS): walk from the entrance closest to the user,
    // or without a fix the one closest to the target.
    const gate = nearest(entrances, me ?? target);
    start = gate ? gate.position : venueCenter;
    fromGate = gate ? gate.name : null;
  }

  const path = routeBetween(venueId, start, target);
  const distance = pathLength(path);
  return {
    path,
    distance,
    minutes: walkMinutes(distance),
    fromGate,
    awayM: onSite ? null : awayM,
    arrived: onSite && me !== null && haversine(me, target) <= ARRIVAL_M,
  };
}

/** Bounding box [[w, s], [e, n]] of a polyline, for framing it. */
export function pathBounds(path: LngLat[]): [[number, number], [number, number]] | null {
  if (path.length === 0) return null;
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (const [lng, lat] of path) {
    if (lng < w) w = lng;
    if (lng > e) e = lng;
    if (lat < s) s = lat;
    if (lat > n) n = lat;
  }
  return [
    [w, s],
    [e, n],
  ];
}
