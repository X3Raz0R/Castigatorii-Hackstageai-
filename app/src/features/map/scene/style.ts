/**
 * maplibre styles for both venues, built in code.
 *
 *  - Nibiru: fully offline. Background + GeoJSON sources generated from data,
 *    no tiles, no glyphs, no sprites — zero requests.
 *  - Hackstage: OpenFreeMap's OpenMapTiles vector source restyled to our night
 *    palette, with the same GeoJSON overlays on top. If the tiles never arrive
 *    the overlays and the demo floor still draw on a dark ground.
 *
 * Every style carries the same overlay sources (stages/gates, route, accuracy),
 * so the map code can update them without caring which venue is on screen.
 */
import type {
  ExpressionSpecification,
  LayerSpecification,
  LightSpecification,
  SkySpecification,
  SourceSpecification,
  StyleSpecification,
} from '@maplibre/maplibre-gl-style-spec';
import type { FeatureCollection } from 'geojson';
import type { LngLat } from '@shared/contracts';
import { buildHackstageScene } from './hackstage';
import { EMPTY, metres } from './geometry';
import { NIGHT, buildNibiruScene } from './nibiru';
import { buildPoiScene } from './pois';

/** OpenFreeMap's planet TileJSON (OpenMapTiles schema, free, no key). */
export const OPENFREEMAP_TILEJSON = 'https://tiles.openfreemap.org/planet';
export const STREET_SOURCE = 'omt';

export const SRC = {
  poiSolids: 'poi-solids',
  poiGlows: 'poi-glows',
  route: 'route',
  meAcc: 'me-acc',
} as const;

export const ROUTE_DASH_LAYER = 'route-dash';

const SKY: SkySpecification = {
  'sky-color': '#05060a',
  'horizon-color': '#0d1018',
  'fog-color': '#0a0c12',
  'fog-ground-blend': 0.55,
  'horizon-fog-blend': 0.7,
  'sky-horizon-blend': 0.75,
  'atmosphere-blend': 0,
};

const LIGHT: LightSpecification = {
  anchor: 'map',
  color: '#dfe6ff',
  intensity: 0.32,
  position: [1.3, 200, 35],
};

const geo = (data: FeatureCollection): SourceSpecification => ({ type: 'geojson', data, tolerance: 0.2, buffer: 64 });

const expr = (value: unknown): ExpressionSpecification => value as ExpressionSpecification;

function glowLayer(id: string, source: string, lat: number): LayerSpecification {
  return {
    id,
    type: 'circle',
    source,
    paint: {
      'circle-radius': expr(metres(['get', 'r'], lat)),
      'circle-color': ['get', 'color'],
      'circle-opacity': ['get', 'o'],
      'circle-blur': 1,
      'circle-pitch-alignment': 'map',
      'circle-pitch-scale': 'map',
    },
  };
}

function solidLayer(id: string, source: string, opacity = 1): LayerSpecification {
  return {
    id,
    type: 'fill-extrusion',
    source,
    paint: {
      'fill-extrusion-color': ['get', 'color'],
      'fill-extrusion-base': ['get', 'base'],
      'fill-extrusion-height': ['get', 'height'],
      'fill-extrusion-opacity': opacity,
      'fill-extrusion-vertical-gradient': true,
    },
  };
}

/** Sources and layers every venue shares, drawn above its own ground. */
function overlays(
  venueId: string,
  lat: number,
  withPois = true,
): { sources: Record<string, SourceSpecification>; below: LayerSpecification[]; above: LayerSpecification[] } {
  const pois = withPois ? buildPoiScene(venueId) : { solids: EMPTY, glows: EMPTY };
  return {
    sources: {
      [SRC.poiSolids]: geo(pois.solids),
      [SRC.poiGlows]: geo(pois.glows),
      [SRC.route]: geo(EMPTY),
      [SRC.meAcc]: geo(EMPTY),
    },
    // Ground-level light: under the buildings.
    below: [
      glowLayer('poi-glows', SRC.poiGlows, lat),
      {
        id: 'me-acc',
        type: 'circle',
        source: SRC.meAcc,
        paint: {
          'circle-radius': expr(metres(['get', 'r'], lat)),
          'circle-color': '#0a84ff',
          'circle-opacity': 0.12,
          'circle-stroke-color': '#0a84ff',
          'circle-stroke-opacity': 0.4,
          'circle-stroke-width': 1,
          'circle-pitch-alignment': 'map',
          'circle-pitch-scale': 'map',
        },
      },
    ],
    // The route is drawn over buildings so it is never hidden behind a stage.
    above: [
      solidLayer('poi-solids', SRC.poiSolids),
      {
        id: 'route-glow',
        type: 'line',
        source: SRC.route,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, 8, 17, 18, 20, 40],
          'line-blur': ['interpolate', ['linear'], ['zoom'], 14, 6, 20, 24],
          'line-opacity': 0.45,
        },
      },
      {
        id: 'route-line',
        type: 'line',
        source: SRC.route,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, 2.5, 17, 5.5, 20, 12],
          'line-opacity': 0.95,
        },
      },
      {
        id: ROUTE_DASH_LAYER,
        type: 'line',
        source: SRC.route,
        layout: { 'line-cap': 'butt', 'line-join': 'round' },
        paint: {
          'line-color': '#ffffff',
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, 1.2, 17, 2.4, 20, 5],
          'line-opacity': 0.85,
          'line-dasharray': [0, 4, 3],
        },
      },
    ],
  };
}

const BASE = {
  fills: 'base-fills',
  lines: 'base-lines',
  dashes: 'base-dashes',
  solids: 'base-solids',
  glows: 'base-glows',
} as const;

export function nibiruStyle(center: LngLat): StyleSpecification {
  const scene = buildNibiruScene();
  const lat = center[1];
  const o = overlays('nibiru', lat);
  return {
    version: 8,
    name: 'nibi-nibiru-night',
    sky: SKY,
    light: LIGHT,
    sources: {
      [BASE.fills]: geo(scene.fills),
      [BASE.lines]: geo(scene.lines),
      [BASE.dashes]: geo(scene.dashes),
      [BASE.solids]: geo(scene.solids),
      [BASE.glows]: geo(scene.glows),
      ...o.sources,
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': NIGHT.background } },
      {
        id: 'base-fills',
        type: 'fill',
        source: BASE.fills,
        layout: { 'fill-sort-key': ['get', 'z'] },
        paint: { 'fill-color': ['get', 'color'], 'fill-antialias': true },
      },
      {
        id: 'base-lines',
        type: 'line',
        source: BASE.lines,
        layout: { 'line-sort-key': ['get', 'z'], 'line-join': 'round', 'line-cap': 'round' },
        paint: {
          'line-color': ['get', 'color'],
          'line-width': expr(metres(['get', 'w'], lat)),
          'line-opacity': ['get', 'o'],
        },
      },
      {
        id: 'base-dashes',
        type: 'line',
        source: BASE.dashes,
        paint: {
          'line-color': ['get', 'color'],
          'line-width': expr(metres(['get', 'w'], lat)),
          'line-dasharray': [0.25, 1.2],
        },
      },
      glowLayer('base-glows', BASE.glows, lat),
      ...o.below,
      solidLayer('base-solids', BASE.solids),
      ...o.above,
    ],
  };
}

/**
 * Hackstage. `anchor` null = no GPS fix yet: a calm empty night with no tile
 * requests. `streets` false skips the tile source (used after tiles failed).
 */
export function hackstageStyle(anchor: LngLat | null, streets: boolean): StyleSpecification {
  const lat = anchor?.[1] ?? 44.4;
  const layers: LayerSpecification[] = [{ id: 'bg', type: 'background', paint: { 'background-color': '#07080b' } }];
  const sources: Record<string, SourceSpecification> = {};

  if (anchor && streets) {
    sources[STREET_SOURCE] = { type: 'vector', url: OPENFREEMAP_TILEJSON, maxzoom: 14 };
    const s = STREET_SOURCE;
    layers.push(
      { id: 'st-landuse', type: 'fill', source: s, 'source-layer': 'landuse', paint: { 'fill-color': '#0d0f14' } },
      {
        id: 'st-green',
        type: 'fill',
        source: s,
        'source-layer': 'landcover',
        filter: ['match', ['get', 'class'], ['grass', 'wood', 'farmland', 'wetland'], true, false],
        paint: { 'fill-color': '#0f2219', 'fill-opacity': 0.9 },
      },
      { id: 'st-park', type: 'fill', source: s, 'source-layer': 'park', paint: { 'fill-color': '#10261b', 'fill-opacity': 0.85 } },
      { id: 'st-water', type: 'fill', source: s, 'source-layer': 'water', paint: { 'fill-color': '#071430' } },
      {
        id: 'st-roads-minor',
        type: 'line',
        source: s,
        'source-layer': 'transportation',
        filter: ['match', ['get', 'class'], ['minor', 'service', 'track', 'path', 'pedestrian'], true, false],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#1c1f26',
          'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 14, 1, 18, 9, 20, 22],
        },
      },
      {
        id: 'st-roads-major',
        type: 'line',
        source: s,
        'source-layer': 'transportation',
        filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'], true, false],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: {
          'line-color': '#262a33',
          'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 12, 1.5, 18, 18, 20, 40],
        },
      },
      {
        id: 'st-rail',
        type: 'line',
        source: s,
        'source-layer': 'transportation',
        filter: ['match', ['get', 'class'], ['rail', 'transit'], true, false],
        paint: { 'line-color': '#333844', 'line-width': 1.2, 'line-dasharray': [2, 2] },
      },
    );
  }

  // Without an anchor the stages and gates have no real place yet: draw none.
  const o = overlays('hackstage', lat, anchor !== null);
  if (anchor) {
    const floor = buildHackstageScene(anchor);
    sources['hs-fills'] = geo(floor.fills);
    sources['hs-lines'] = geo(floor.lines);
    sources['hs-glows'] = geo(floor.glows);
    layers.push(
      { id: 'hs-fills', type: 'fill', source: 'hs-fills', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.75 } },
      {
        id: 'hs-lines',
        type: 'line',
        source: 'hs-lines',
        paint: { 'line-color': ['get', 'color'], 'line-width': expr(metres(['get', 'w'], lat)), 'line-opacity': ['get', 'o'] },
      },
      glowLayer('hs-glows', 'hs-glows', lat),
    );
  }
  layers.push(...o.below);
  if (anchor && streets) {
    layers.push({
      id: 'st-buildings',
      type: 'fill-extrusion',
      source: STREET_SOURCE,
      'source-layer': 'building',
      minzoom: 14,
      filter: ['!=', ['get', 'hide_3d'], true],
      paint: {
        'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 6], 0, '#14161c', 30, '#1c1f27', 80, '#262a34'],
        'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-opacity': 0.92,
        'fill-extrusion-vertical-gradient': true,
      },
    });
  }
  layers.push(...o.above);
  return {
    version: 8,
    name: 'nibi-hackstage-night',
    sky: SKY,
    light: LIGHT,
    sources: { ...sources, ...o.sources },
    layers,
  };
}

/** Moving-dash frames for the route line (cycled by the map at ~20 fps). */
export const DASH_FRAMES: number[][] = [
  [0, 4, 3],
  [0.5, 4, 2.5],
  [1, 4, 2],
  [1.5, 4, 1.5],
  [2, 4, 1],
  [2.5, 4, 0.5],
  [3, 4, 0],
  [0, 0.5, 3, 3.5],
  [0, 1, 3, 3],
  [0, 1.5, 3, 2.5],
  [0, 2, 3, 2],
  [0, 2.5, 3, 1.5],
  [0, 3, 3, 1],
  [0, 3.5, 3, 0.5],
];
