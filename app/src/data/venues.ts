/**
 * The festival site at Costinești. Positions everywhere in this folder are
 * metres east / north of NIBIRU_CENTER, taken from docs/venue-research.md.
 */
import type { LngLat, Venue } from '@shared/contracts';
import { boundsAround } from '@/lib/geo';

export const NIBIRU_ID = 'nibiru';

/** Origin of the official venue map's projection; falls on the central plaza. */
export const NIBIRU_CENTER: LngLat = [28.643956, 43.964672];

/** The opening view looks from the sea over the beach: water in front, stage left, wheel right. */
export const NIBIRU: Venue = {
  id: NIBIRU_ID,
  name: 'Nibiru',
  mapKind: 'stylized',
  center: NIBIRU_CENTER,
  zoom: 15.76,
  pitch: 40,
  bearing: 255,
  bounds: boundsAround(NIBIRU_CENTER, 620, 560),
};

export const venues: Venue[] = [NIBIRU];
