/**
 * Small geometry kit for drawing the map from data: shapes are described in
 * metres (x east, y north) around a venue centre and converted to GeoJSON.
 */
import type { Feature, FeatureCollection, LineString, Point, Polygon } from 'geojson';
import type { LngLat } from '@shared/contracts';
import { metresToLngLat } from '@/lib/geo';

export type XY = [number, number];
export type Props = Record<string, string | number | boolean>;

export type PolygonFeature = Feature<Polygon, Props>;
export type LineFeature = Feature<LineString, Props>;
export type PointFeature = Feature<Point, Props>;

export function collection<F extends Feature>(features: F[]): FeatureCollection<F['geometry'], F['properties']> {
  return { type: 'FeatureCollection', features };
}

export const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] };

// ─────────────────────────────── shapes ──────────────────────────────

/** Rectangle centred on (cx, cy), `w` wide (east–west before rotation), rotated clockwise. */
export function rect(cx: number, cy: number, w: number, h: number, rotationDeg = 0): XY[] {
  const hw = w / 2;
  const hh = h / 2;
  const θ = (rotationDeg * Math.PI) / 180;
  const cos = Math.cos(θ);
  const sin = Math.sin(θ);
  const corners: XY[] = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ];
  return corners.map(([x, y]) => [cx + x * cos + y * sin, cy - x * sin + y * cos]);
}

/** Regular n-gon approximating a circle (or an ellipse when `ry` is given). */
export function disc(cx: number, cy: number, r: number, sides = 20, ry = r, phase = 0): XY[] {
  const out: XY[] = [];
  for (let i = 0; i < sides; i++) {
    const a = phase + (i / sides) * Math.PI * 2;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * ry]);
  }
  return out;
}

/** Rectangle with quarter-circle corners. */
export function roundedRect(cx: number, cy: number, w: number, h: number, radius: number, steps = 5): XY[] {
  const r = Math.min(radius, w / 2, h / 2);
  const hw = w / 2 - r;
  const hh = h / 2 - r;
  const centres: [number, number, number][] = [
    [hw, hh, 0],
    [-hw, hh, Math.PI / 2],
    [-hw, -hh, Math.PI],
    [hw, -hh, (3 * Math.PI) / 2],
  ];
  const out: XY[] = [];
  for (const [ox, oy, start] of centres) {
    for (let i = 0; i <= steps; i++) {
      const a = start + (i / steps) * (Math.PI / 2);
      out.push([cx + ox + Math.cos(a) * r, cy + oy + Math.sin(a) * r]);
    }
  }
  return out;
}

/** Chaikin corner cutting: turns a hand-placed outline into a soft blob. */
export function smooth(points: XY[], iterations = 2): XY[] {
  let pts = points;
  for (let k = 0; k < iterations; k++) {
    const next: XY[] = [];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
      next.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    pts = next;
  }
  return pts;
}

export function translate(points: XY[], dx: number, dy: number): XY[] {
  return points.map(([x, y]) => [x + dx, y + dy]);
}

// ─────────────────────────────── tests ───────────────────────────────

export function distanceToSegment(p: XY, a: XY, b: XY): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t));
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export function box(cx: number, cy: number, w: number, h: number, margin = 0): Box {
  return { x0: cx - w / 2 - margin, y0: cy - h / 2 - margin, x1: cx + w / 2 + margin, y1: cy + h / 2 + margin };
}

export function inBox(p: XY, b: Box): boolean {
  return p[0] >= b.x0 && p[0] <= b.x1 && p[1] >= b.y0 && p[1] <= b.y1;
}

// ─────────────────────────────── random ──────────────────────────────

/** Seeded PRNG so the generated scatter is identical on every launch. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ─────────────────────────────── colour ──────────────────────────────

function parseHex(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = Number.parseInt(full.slice(0, 6), 16);
  return Number.isNaN(n) ? [128, 128, 128] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Linear mix of two #rrggbb colours; `t` = 0 gives `a`, 1 gives `b`. */
export function mix(a: string, b: string, t: number): string {
  const ca = parseHex(a);
  const cb = parseHex(b);
  const k = Math.max(0, Math.min(1, t));
  return `#${ca
    .map((v, i) => Math.round(v + (cb[i] - v) * k).toString(16).padStart(2, '0'))
    .join('')}`;
}

// ─────────────────────────────── GeoJSON ─────────────────────────────

/** Converts metre shapes to GeoJSON around one origin. */
export interface Projector {
  point(p: XY): LngLat;
  polygon(points: XY[], props: Props): PolygonFeature;
  line(points: XY[], props: Props): LineFeature;
  dot(p: XY, props: Props): PointFeature;
}

export function projector(origin: LngLat): Projector {
  const point = (p: XY): LngLat => metresToLngLat(origin, p[0], p[1]);
  return {
    point,
    polygon(points, props) {
      const ring = points.map(point);
      ring.push(ring[0]);
      return { type: 'Feature', properties: props, geometry: { type: 'Polygon', coordinates: [ring] } };
    },
    line(points, props) {
      return { type: 'Feature', properties: props, geometry: { type: 'LineString', coordinates: points.map(point) } };
    },
    dot(p, props) {
      return { type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: point(p) } };
    },
  };
}

/** Ground metres per CSS pixel at zoom 0 for maplibre's 512 px tiles. */
function metresPerPixelZ0(lat: number): number {
  return 78271.517 * Math.cos((lat * Math.PI) / 180);
}

/**
 * Style expression for a size given in metres (a number or an expression such
 * as `['get', 'w']`): the size in pixels doubles with every zoom level, so the
 * shape stays glued to the ground like real geometry.
 */
export function metres(value: number | unknown[], lat: number): unknown[] {
  const m0 = metresPerPixelZ0(lat);
  const at = (zoom: number): number | unknown[] => {
    const k = 2 ** zoom / m0;
    return typeof value === 'number' ? value * k : ['*', value, k];
  };
  return ['interpolate', ['exponential', 2], ['zoom'], 10, at(10), 22, at(22)];
}
