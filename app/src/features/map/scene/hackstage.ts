/**
 * Demo ground for the hackstage venue: a soft "event floor" around the anchor
 * so the stage and gates sit on something even when street tiles are offline.
 */
import type { FeatureCollection } from 'geojson';
import type { LngLat } from '@shared/contracts';
import { collection, disc, projector } from './geometry';
import type { LineFeature, PointFeature, PolygonFeature } from './geometry';

export interface HackstageScene {
  fills: FeatureCollection;
  lines: FeatureCollection;
  glows: FeatureCollection;
}

export function buildHackstageScene(anchor: LngLat): HackstageScene {
  const p = projector(anchor);
  const fills: PolygonFeature[] = [p.polygon(disc(0, 0, 78, 48), { color: '#0f1117', z: 1 })];
  const ring = disc(0, 0, 78, 48);
  const inner = disc(0, 0, 40, 40);
  const lines: LineFeature[] = [
    p.line([...ring, ring[0]], { color: '#ffffff', w: 0.8, z: 2, o: 0.18 }),
    p.line([...inner, inner[0]], { color: '#1f232c', w: 0.5, z: 2, o: 0.6 }),
  ];
  const glows: PointFeature[] = [p.dot([0, 0], { color: '#ff5a2a', r: 70, o: 0.08 })];
  return { fills: collection(fills), lines: collection(lines), glows: collection(glows) };
}
