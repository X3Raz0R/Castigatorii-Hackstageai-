/** The festival site at Costinești. */
import type { LngLat, Venue } from '@shared/contracts';
import { boundsAround, metresToLngLat } from '@/lib/geo';

export const NIBIRU_ID = 'nibiru';

/** Origin of the official venue map's projection; falls on the central plaza. */
export const NIBIRU_CENTER: LngLat = [28.643956, 43.964672];

/**
 * Everything stands at its real position. The 3D scene works in units of this many metres,
 * and draws people, stalls and portals larger than life so they read on a phone.
 */
export const UNIT_M = 2;

/**
 * The opening view looks from the north gate across the site to the sea (bearing 157), like the
 * aerial photos: arch and wheel in front, the planets on the right, the Arena, then the beach.
 */
export const OPENING: LngLat = metresToLngLat(NIBIRU_CENTER, -42, -72);

export const NIBIRU: Venue = {
  id: NIBIRU_ID,
  name: 'NIBIRU',
  mapKind: 'stylized',
  center: NIBIRU_CENTER,
  zoom: 16.55,
  pitch: 50,
  bearing: 157,
  bounds: boundsAround(NIBIRU_CENTER, 330, 420),
};

export const venues: Venue[] = [NIBIRU];
