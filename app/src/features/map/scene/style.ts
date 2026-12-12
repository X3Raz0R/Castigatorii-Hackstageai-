/**
 * The maplibre style, built in code: background, the flat ground and nothing
 * else. No tiles, glyphs or sprites, so the map needs no network at all. The 3D
 * world is added on top as a custom layer (world/layer.ts).
 */
import type { ExpressionSpecification, StyleSpecification } from '@maplibre/maplibre-gl-style-spec';
import type { FeatureCollection } from 'geojson';
import { NIBIRU_CENTER } from '@/data';
import { metres } from './geometry';
import { buildGround } from './ground';

const source = (data: FeatureCollection) => ({ type: 'geojson' as const, data, tolerance: 0.2, buffer: 64 });

export function nibiruStyle(): StyleSpecification {
  const ground = buildGround();
  return {
    version: 8,
    name: 'nibi-night',
    sources: { fills: source(ground.fills), lines: source(ground.lines) },
    layers: [
      // Must equal --bg: the far ground fades into it.
      { id: 'bg', type: 'background', paint: { 'background-color': '#0e0b0c' } },
      {
        id: 'fills',
        type: 'fill',
        source: 'fills',
        layout: { 'fill-sort-key': ['get', 'z'] },
        paint: { 'fill-color': ['get', 'color'] },
      },
      {
        id: 'lines',
        type: 'line',
        source: 'lines',
        layout: { 'line-sort-key': ['get', 'z'], 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': metres(['get', 'w'], NIBIRU_CENTER[1]) as ExpressionSpecification,
          'line-opacity': ['get', 'o'],
        },
      },
    ],
  };
}
