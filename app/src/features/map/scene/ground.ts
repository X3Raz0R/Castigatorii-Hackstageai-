/**
 * The flat ground maplibre draws under the 3D world: fills and paths as
 * GeoJSON, generated once, no network. Colours are the materials in full light;
 * world/light.ts multiplies night and lamp light over them.
 */
import type { FeatureCollection } from 'geojson';
import { NIBIRU_CENTER } from '@/data';
import { collection, disc, projector, rect, roundedRect, smooth } from './geometry';
import type { LineFeature, PolygonFeature, XY } from './geometry';
import { ARENA, FENCE, LAWNS, PATHS, PLAZA, duneX, shoreX } from './layout';

const MATERIAL = {
  field: '#494b31',
  site: '#6d6047',
  lawn: '#5d6c3c',
  lawnDry: '#707245',
  paving: '#a58a70',
  kerb: '#6d5846',
  plaza: '#9c826a',
  joint: '#7d6653',
  arena: '#7d6857',
  wood: '#a37c56',
  sand: '#cfac7c',
  sandDark: '#b5935f',
  asphalt: '#4f4742',
  line: '#a8998a',
  court: '#9c5a40',
  courtGreen: '#5f7350',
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
  const fills: PolygonFeature[] = [];
  const lines: LineFeature[] = [];
  const fill = (points: XY[], color: string, z: number): void => void fills.push(p.polygon(points, { color, z }));
  const line = (points: XY[], color: string, w: number, z: number, o = 1): void => void lines.push(p.line(points, { color, w, z, o }));
  const loop = (points: XY[]): XY[] => [...points, points[0]];

  // Field, then the beach over its eastern edge. The sea itself is drawn in 3D.
  fill([[-900, -900], [300, -900], [300, 900], [-900, 900]], MATERIAL.field, 0);
  const dune: XY[] = [];
  const shore: XY[] = [];
  for (let y = -900; y <= 900; y += 12) {
    dune.push([duneX(y), y]);
    shore.push([shoreX(y) + 14, y]);
  }
  fill([...dune, ...[...shore].reverse()], MATERIAL.sand, 1);
  line(dune.map(([x, y]): XY => [x + 2, y]), MATERIAL.sandDark, 5, 1, 0.7);
  fill(smooth([[-6, 168], [120, 132], [262, 104], [262, 262], [120, 290], [-6, 300]], 2), '#6a6440', 1); // camping meadow

  // Roads around the site, railway in the west.
  for (const r of [
    [[-700, -252], [-200, -246], [120, -250], [248, -244]],
    [[250, -420], [249, -60], [252, 120], [247, 420]],
    [[-360, 330], [-300, 320], [-200, 250], [-160, 206]],
  ] as XY[][]) {
    line(r, MATERIAL.asphalt, 10, 2);
    line(r, MATERIAL.line, 0.35, 3, 0.45);
  }
  const rail: XY[] = [[-326, -700], [-320, -300], [-318, 300], [-326, 700]];
  line(rail, '#6b6058', 7, 2);
  for (const o of [-1.1, 1.1]) line(rail.map(([x, y]): XY => [x + o, y]), '#b3a698', 0.4, 3);

  // The site and its lawns.
  fill(FENCE, MATERIAL.site, 3);
  line(loop(FENCE), MATERIAL.kerb, 2.4, 6, 0.8);
  LAWNS.forEach((l, i) => fill(l, i % 3 === 2 ? MATERIAL.lawnDry : MATERIAL.lawn, 4));

  fill(PLAZA, MATERIAL.plaza, 5);
  line(loop(PLAZA), MATERIAL.kerb, 1, 6);
  fill(ARENA, MATERIAL.arena, 5);
  line(loop(ARENA), MATERIAL.kerb, 1.2, 6);
  for (const x of [-122, -22]) {
    fill(disc(x, -98, 19, 32), MATERIAL.lawn, 6);
    line(loop(disc(x, -98, 19, 32)), MATERIAL.kerb, 0.9, 6);
  }
  // Courts and the roller rink.
  for (const [x, y, w, h, c] of [[-66, 82, 22, 15, MATERIAL.court], [-222, 92, 30, 24, MATERIAL.courtGreen]] as [number, number, number, number, string][]) {
    fill(roundedRect(x, y, w, h, 2), c, 6);
    line(loop(rect(x, y, w - 3, h - 3)), '#d9c9b5', 0.3, 7, 0.8);
    line([[x, y - h / 2 + 1.5], [x, y + h / 2 - 1.5]], '#d9c9b5', 0.3, 7, 0.8);
  }

  // Paths: kerb, then paving. On the sand they are a boardwalk.
  const onSand = (s: { a: XY; b: XY }): boolean => Math.max(s.a[0], s.b[0]) > 240;
  for (const s of PATHS) line([s.a, s.b], onSand(s) ? '#7d5f43' : MATERIAL.kerb, s.width + 1.5, 7);
  for (const s of PATHS) line([s.a, s.b], onSand(s) ? MATERIAL.wood : MATERIAL.paving, s.width, 8);
  // Cross joints, so paving has a scale up close.
  for (const s of PATHS) {
    const len = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    const [ux, uy] = [(s.b[0] - s.a[0]) / len, (s.b[1] - s.a[1]) / len];
    const step = onSand(s) ? 1.6 : 3.2;
    for (let d = step; d < len; d += step) {
      const [x, y] = [s.a[0] + ux * d, s.a[1] + uy * d];
      const h = s.width / 2 - 0.2;
      line([[x - uy * h, y + ux * h], [x + uy * h, y - ux * h]], onSand(s) ? '#7d5f43' : MATERIAL.joint, 0.16, 9, 0.6);
    }
  }
  // Ring paving around the middle of the plaza.
  for (let r = 14; r <= 34; r += 5) line(loop(disc(26, 16, r, 48)), MATERIAL.joint, 0.3, 9, 0.6);

  cached = { fills: collection(fills), lines: collection(lines) };
  return cached;
}
