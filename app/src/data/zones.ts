/** Large photo zones of the Nibiru map. Photos are never pinned one by one, only counted per zone. */
import type { LngLat } from '@shared/contracts';

export interface Zone {
  id: string;
  name: string;
  /** Metres east / north of the venue centre, and the radius that counts as "inside". */
  east: number;
  north: number;
  radius: number;
  /** Brief §3: golden-angle steps from the pink; used on the map only. */
  color: string;
}

export const ZONES: readonly Zone[] = [
  { id: 'galaxia', name: 'Scena Galaxia', east: -70, north: -140, radius: 80, color: '#EC93C1' },
  { id: 'portal-tokyo', name: 'Portal Tokyo', east: -145, north: 175, radius: 60, color: '#A7EC93' },
  { id: 'planete', name: 'Muzeul Planetelor', east: -175, north: 0, radius: 80, color: '#9993EC' },
  { id: 'plaja', name: 'Plaja', east: 300, north: -60, radius: 150, color: '#ECB393' },
  { id: 'centru', name: 'Promenada', east: 30, north: 60, radius: 90, color: '#93ECCD' },
];

export const zoneById = (id: string): Zone | undefined => ZONES.find((z) => z.id === id);

/** Nearest zone whose radius contains the point; null when outside all of them. */
export function zoneAt(east: number, north: number): Zone | null {
  let best: Zone | null = null;
  let bestScore = 1;
  for (const z of ZONES) {
    const score = Math.hypot(east - z.east, north - z.north) / z.radius;
    if (score < bestScore) {
      best = z;
      bestScore = score;
    }
  }
  return best;
}

const M_PER_DEG = 111_320;

export function metresFrom(center: LngLat, p: LngLat): { east: number; north: number } {
  return {
    east: (p[0] - center[0]) * M_PER_DEG * Math.cos((center[1] * Math.PI) / 180),
    north: (p[1] - center[1]) * M_PER_DEG,
  };
}
