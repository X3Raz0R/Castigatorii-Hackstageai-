/**
 * The flat ground maplibre draws under the 3D world: fills and paths as
 * GeoJSON, generated once, no network. Colours are the materials in full light;
 * world/light.ts multiplies night and lamp light over them.
 */
import type { FeatureCollection } from 'geojson';
import { NIBIRU_CENTER, UNIT_M } from '@/data';
import { collection, disc, projector } from './geometry';
import type { LineFeature, PolygonFeature, XY } from './geometry';
import { AREAS, BEACH, PATHS, PORTALS, SITE, STANDS, coast, scenePlan } from './layout';

const MATERIAL = {
  forest: '#3a3a20',
  site: '#8c7660',
  lawn: '#56632c',
  plaza: '#b99c80',
  arena: '#6a5140',
  field: '#4a5128',
  parking: '#5a4c42',
  path: '#c4a383',
  edge: '#a68a6c',
  street: '#5f5652',
  pad: '#a68a6c',
  beach: '#cfae8c',
  beachWet: '#a07e5e',
} as const;

export interface Ground {
  /** Polygons: `color`, `z` (draw order). */
  fills: FeatureCollection;
  /** Lines: `color`, `w` (metres), `z`, `o` (opacity). */
  lines: FeatureCollection;
}

let cached: Ground | null = null;

export function buildGround(): Ground {
  if (cached) return cached;
  const p = projector(NIBIRU_CENTER);
  const metres = (points: readonly XY[]): XY[] => points.map(([x, y]) => [x * UNIT_M, y * UNIT_M]);
  const fills: PolygonFeature[] = [];
  const lines: LineFeature[] = [];
  const fill = (points: readonly XY[], color: string, z: number): void => void fills.push(p.polygon(metres(points), { color, z }));
  const line = (points: readonly XY[], color: string, w: number, z: number, o = 1): void => void lines.push(p.line(metres(points), { color, w: w * UNIT_M, z, o }));

  // The wood, then the beach over its edge. The sea itself is drawn in 3D.
  fill([[-700, -700], [700, -700], [700, 700], [-700, 700]], MATERIAL.forest, 0);
  const dune: XY[] = [];
  const shore: XY[] = [];
  for (let s = -500; s <= 500; s += 5) {
    dune.push(coast(s, -BEACH + Math.sin(s / 9) * 0.9));
    shore.push(coast(s, 5));
  }
  fill([...dune, ...[...shore].reverse()], MATERIAL.beach, 1);
  const wet: XY[] = [];
  for (let s = -500; s <= 500; s += 5) wet.push(coast(s, 0));
  line(wet, MATERIAL.beachWet, 3.4, 1, 0.7);

  fill(SITE, MATERIAL.site, 1);
  for (const a of AREAS) {
    if (a.width !== undefined) {
      if (a.kind === 'path') continue;
      if (a.kind === 'railway') {
        line(a.points, '#4a4038', a.width, 1);
        line(a.points, '#8a7c70', 0.35, 2);
      } else line(a.points, a.kind === 'pier' ? MATERIAL.plaza : MATERIAL.street, a.width, 2);
      continue;
    }
    const color = { plaza: MATERIAL.plaza, lawn: MATERIAL.lawn, arena: MATERIAL.arena, field: MATERIAL.field, parking: MATERIAL.parking }[a.kind as 'plaza'];
    fill(a.points, color, a.kind === 'arena' ? 3 : a.kind === 'lawn' && a.id.startsWith('arena') ? 4 : 2);
  }
  for (const q of PORTALS) fill(disc(q.x, q.y, q.radius * 1.5, 40), MATERIAL.pad, 5);
  // Every stand has its own paved patch that runs into the next one.
  for (const b of STANDS) fill(disc(b.x, b.y, Math.max(b.w, b.d) * 0.62 + 1.2, 14), MATERIAL.plaza, 5);
  for (const b of scenePlan().blocks) fill(disc(b.x, b.y, b.w * 0.8, 16), MATERIAL.parking, 1);

  // Paths: a trodden edge, then the path itself.
  for (const s of PATHS) line([s.a, s.b], MATERIAL.edge, s.width + 1.6, 4, 0.85);
  for (const s of PATHS) line([s.a, s.b], MATERIAL.path, s.width, 5);
  const faleza = AREAS.find((a) => a.id === 'faleza');
  if (faleza) line(faleza.points, MATERIAL.path, 3, 3);

  cached = { fills: collection(fills), lines: collection(lines) };
  return cached;
}
