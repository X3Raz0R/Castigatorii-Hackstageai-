/**
 * Where everything on the map stands: the real NIBIRU site (src/data), in scene units
 * (x east, y north, origin at NIBIRU_CENTER, see UNIT_M), plus what makes it a place:
 * trees, lamps, strings of bulbs, people. Pure and deterministic: the flat ground
 * (ground.ts), the baked light (world/light.ts) and the 3D models (world/) all read this
 * one plan, so a light pool is always under its lamp.
 *
 * One liberty: the empty land between the festival and the beach is drawn shorter than it
 * is, so the sea stays in sight. Distances and walking times use the real metres.
 */
import { NIBIRU_CENTER, NIBIRU_ID, UNIT_M, gatesOf, stageFacing, stagesOf, walkGraphOf } from '@/data';
import type { PortalGate } from '@/data';
import { placeById, places } from '@/data/places';
import type { Place } from '@/data/places';
import { DOMES, FENCE, GROUND, PLANET_SPOTS } from '@/data/site';
import { lngLatToMetres, metresToLngLat } from '@/lib/geo';
import type { LngLat } from '@shared/contracts';
import { distanceToSegment, mulberry32 } from './geometry';
import type { XY } from './geometry';

// ────────────────────── real metres ↔ the drawing ────────────────────

/** The coast runs north-east: these are its direction and the one out to sea. */
const ALONG: XY = [0.69, 0.724];
const OUT: XY = [0.724, -0.69];
/** From this far towards the sea (metres), the land is drawn `SQUEEZE` times as long. */
const EDGE_M = 205;
const SQUEEZE = 0.42;

function shift([e, n]: XY, k: number): XY {
  const out = e * OUT[0] + n * OUT[1];
  if (out <= EDGE_M) return [e, n];
  const by = (out - EDGE_M) * (k - 1);
  return [e + OUT[0] * by, n + OUT[1] * by];
}
/** Real metres from the centre → scene units. */
export const drawn = (p: XY): XY => {
  const [e, n] = shift(p, SQUEEZE);
  return [e / UNIT_M, n / UNIT_M];
};
export const toXY = (p: LngLat): XY => {
  const m = lngLatToMetres(NIBIRU_CENTER, p);
  return drawn([m.east, m.north]);
};
/** Scene units → the real place. */
export const toLngLat = ([x, y]: XY): LngLat => {
  const [e, n] = shift([x * UNIT_M, y * UNIT_M], 1 / SQUEEZE);
  return metresToLngLat(NIBIRU_CENTER, e, n);
};
/** Where the map's camera has to look to see a real place. */
export const drawnAt = (p: LngLat): LngLat => {
  const [x, y] = toXY(p);
  return metresToLngLat(NIBIRU_CENTER, x * UNIT_M, y * UNIT_M);
};

// ─────────────────────────────── sea ─────────────────────────────────

const SHORE = [(EDGE_M + (430 - EDGE_M) * SQUEEZE) / UNIT_M, (46 * SQUEEZE) / UNIT_M, (28 * SQUEEZE) / UNIT_M] as const;
/** The same line for the water's shader: units out to sea at `s` along the coast. */
export const SHORE_GLSL = /* glsl */ `
const vec2 ALONG = vec2(${ALONG.join(', ')});
const vec2 OUT = vec2(${OUT.join(', ')});
float shore(float s) {
  float a = (s + 42.0) / 62.0;
  float b = (s - 160.0) / 70.0;
  return ${SHORE[0].toFixed(2)} + ${SHORE[1].toFixed(2)} * exp(-a * a) - ${SHORE[2].toFixed(2)} * exp(-b * b) + sin(s / 13.0 + 0.6) * 0.9;
}`;
const shoreAt = (s: number): number => SHORE[0] + SHORE[1] * Math.exp(-(((s + 42) / 62) ** 2)) - SHORE[2] * Math.exp(-(((s - 160) / 70) ** 2)) + Math.sin(s / 13 + 0.6) * 0.9;
const along = ([x, y]: XY): number => x * ALONG[0] + y * ALONG[1];
/** Units from the water's edge; negative on land. */
export const offshore = (p: XY): number => p[0] * OUT[0] + p[1] * OUT[1] - shoreAt(along(p));
/** The point `out` units off the water's edge at `s` along the coast. */
export const coast = (s: number, out: number): XY => {
  const d = shoreAt(s) + out;
  return [s * ALONG[0] + d * OUT[0], s * ALONG[1] + d * OUT[1]];
};
export const BEACH = 19;

// ─────────────────────────────── paths ───────────────────────────────

const graph = walkGraphOf(NIBIRU_ID);

export interface PathSegment {
  a: XY;
  b: XY;
  width: number;
}

/** Width of the official path a segment lies on; our own links are narrow. */
function widthOf(mid: XY): number {
  const path = GROUND.find((g) => g.kind === 'path' && g.points.some((p, i) => i > 0 && distanceToSegment(mid, g.points[i - 1], p) < 0.5));
  return Math.max(3.4, ((path?.width ?? 7) / UNIT_M) * 0.95);
}

export const PATHS: PathSegment[] = graph.edges.map(([i, j]) => {
  const [a, b] = [graph.points[i], graph.points[j]];
  return { a: drawn(a), b: drawn(b), width: widthOf([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]) };
});

/** Distance from a point to the edge of the nearest path (negative = on it) and the closest path point. */
export function nearestPath(p: XY, list: readonly PathSegment[] = PATHS): { gap: number; at: XY } {
  let gap = Infinity;
  let at: XY = p;
  for (const s of list) {
    const d = distanceToSegment(p, s.a, s.b) - s.width / 2;
    if (d >= gap) continue;
    gap = d;
    const dx = s.b[0] - s.a[0];
    const dy = s.b[1] - s.a[1];
    const t = Math.max(0, Math.min(1, ((p[0] - s.a[0]) * dx + (p[1] - s.a[1]) * dy) / (dx * dx + dy * dy || 1)));
    at = [s.a[0] + dx * t, s.a[1] + dy * t];
  }
  return { gap, at };
}

// ─────────────────────────────── areas ───────────────────────────────

export const inside = (poly: readonly XY[], [x, y]: XY): boolean => {
  let on = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) on = !on;
  }
  return on;
};

export interface Area {
  id: string;
  kind: (typeof GROUND)[number]['kind'];
  points: XY[];
  /** Lines only, scene units. */
  width?: number;
}

/** The site's ground, in scene units. */
export const AREAS: Area[] = GROUND.map((g) => ({ id: g.id, kind: g.kind, points: g.points.map(drawn), width: g.width && g.width / UNIT_M }));
const areas = (...ids: string[]): XY[][] => AREAS.filter((a) => ids.includes(a.id)).map((a) => a.points);
export const ARENA = areas('arena')[0];
const LAWNS = AREAS.filter((a) => a.kind === 'lawn').map((a) => a.points);
const PLAZAS = AREAS.filter((a) => a.kind === 'plaza').map((a) => a.points);
const CAMPING = areas('camping')[0];
/** The lawns of the Planets Museum. */
export const PLANET_LAWNS = areas('gazon-planete-nord', 'gazon-planete-sud');
export const SITE: XY[] = FENCE.map(drawn);

/** Height of the ground at a point: the steps of the ring bases. */
export function groundZ(x: number, y: number): number {
  for (const p of PORTALS) {
    const step = plinthStep(p, x, y);
    if (step > 0) return (PLINTH / PLINTH_STEPS) * step;
  }
  return 0;
}

// ─────────────────────────────── objects ─────────────────────────────

/** `facing` is a compass bearing: the side the front of the thing looks at. */
export interface Placed {
  x: number;
  y: number;
  facing: number;
}

export interface StagePlan extends Placed {
  id: string;
  width: number;
  depth: number;
  height: number;
  /** Depth of the crowd in front. */
  crowd: number;
}

const CROWD: Record<string, number> = { main: 40, essence: 30, space: 18, garden: 20, fool: 8 };

export const STAGES: StagePlan[] = stagesOf(NIBIRU_ID).map((s) => {
  const [x, y] = toXY(s.position);
  const [bl, br, fr] = s.footprint.slice(0, 3).map(toXY);
  return {
    id: s.id,
    x,
    y,
    facing: stageFacing(s.id),
    width: Math.hypot(br[0] - bl[0], br[1] - bl[1]),
    depth: Math.hypot(fr[0] - br[0], fr[1] - br[1]),
    height: s.height / UNIT_M,
    crowd: CROWD[s.id] ?? 8,
  };
});

/** How far the rings lean back: from this high up an upright ring would look squashed. */
export const LEAN = (17 * Math.PI) / 180;
/** Height of the stepped base a ring stands on, and the share of the ring sunk into it. */
export const PLINTH = 1.8;
export const SUNK = 0.27;

export const PLINTH_STEPS = 4;
/** Half width and half depth of step `k` (0 = the lowest) in ring radii: wider than deep, and a little forward. */
export const plinthSize = (k: number): [number, number] => [1.24 - k * 0.055, 0.74 - k * 0.055];
export const PLINTH_FORWARD = 0.16;

/** How many steps up a point is; 0 = on the ground. */
function plinthStep(p: PortalPlan, x: number, y: number): number {
  const θ = (p.facing * Math.PI) / 180;
  const [dx, dy] = [x - p.x, y - p.y];
  const across = (dx * Math.cos(θ) - dy * Math.sin(θ)) / p.radius;
  const forward = (dx * Math.sin(θ) + dy * Math.cos(θ)) / p.radius - PLINTH_FORWARD;
  let step = 0;
  for (let k = 0; k < PLINTH_STEPS; k++) {
    const [w, d] = plinthSize(k);
    if (Math.hypot(across / w, forward / d) < 1) step = k + 1;
  }
  return step;
}

export interface PortalPlan extends Placed {
  id: string;
  radius: number;
  gate: PortalGate;
}

export const PORTALS: PortalPlan[] = gatesOf(NIBIRU_ID).map((gate) => {
  const [x, y] = toXY(gate.position);
  return { id: gate.id, x, y, facing: gate.facing, radius: gate.radius, gate };
});
/** Height of the middle and of the top of a ring. */
export const portalMiddle = (g: PortalGate): number => PLINTH + g.radius * (1 - SUNK) * Math.cos(LEAN);
export const portalTop = (g: PortalGate): number => portalMiddle(g) + g.radius * Math.cos(LEAN);

const spot = (id: string): XY => {
  const p = placeById(id);
  if (!p) throw new Error(`no place ${id}`);
  return drawn([p.east, p.north]);
};

const [WX, WY] = spot('roata-panoramica');
export const WHEEL = { x: WX, y: WY, facing: 352, radius: 11.5, hub: 14.2 } as const;

export interface Planet {
  x: number;
  y: number;
  r: number;
  /** Which picture the shader paints: 0 gas bands, 1 blue and green, 2 craters, 3 rust, 4 pale, 5 sun, 6 pink. */
  kind: number;
  ring?: boolean;
}

/** Real spots, drawn about twice as large. The photos show a fiery sun, a hot-pink one and one like Saturn. */
const PLANET_KIND = [2, 4, 3, 4, 1, 2, 5, 6, 0, 5, 6, 4, 2, 1, 0, 3, 4, 3, 6, 2];
export const PLANETS: Planet[] = PLANET_SPOTS.map(([e, n, d], i) => {
  const [x, y] = drawn([e, n]);
  return { x, y, r: (d / 2 / UNIT_M) * (d > 5.5 ? 2.9 : 3), kind: PLANET_KIND[i % PLANET_KIND.length], ring: d === 6 };
});
export const DOME_SPOTS = DOMES.map(([e, n, d]) => [...drawn([e, n]), (d / 2 / UNIT_M) * 1.7] as [number, number, number]);

/** A shop, bar or food stand: its real footprint, opened to the side the eye looks from. */
export interface Stand extends Placed {
  id: string;
  category: Place['category'];
  w: number;
  d: number;
  h: number;
}

/** Drawn by models of their own (world/landmarks.ts), or not a building at all. */
const SPECIAL = new Set([
  'hype-play', 'lidl-tower-1', 'lidl-tower-2', 'mina-square', 'roata-panoramica', 'poarta-acces-1', 'poarta-acces-2', 'energy-games-roller-rink', 'basketball-court', 'padel-court', 'padel-court-2',
  'parc-de-distractii', 'beer-garden', 'pendul', 'fly-tower', 'enterprise', 'trenulet', 'muzeul-planetelor', 'tiroliana-lidl', 'camping', 'kent', 'cort-medical', 'lidl',
]);

export const STANDS: Stand[] = places
  .filter((p) => !SPECIAL.has(p.id) && p.category !== 'transport' && p.category !== 'beach' && Math.max(p.w, p.d) < 62)
  .map((p) => {
    const [x, y] = drawn([p.east, p.north]);
    // The two long or short sides; take the long one unless it looks away from the opening view.
    const long = p.w >= p.d;
    const base = (((long ? 0 : 90) - p.rot) % 360 + 360) % 360;
    const off = (a: number): number => Math.abs((((a - 345) % 360) + 540) % 360 - 180);
    const facing = off(base) < off(base + 180) ? base : (base + 180) % 360;
    const grow = Math.max(p.w, p.d) < 8 ? 1.22 : 1.08;
    return { id: p.id, category: p.category, x, y, facing, w: ((long ? p.w : p.d) / UNIT_M) * grow, d: ((long ? p.d : p.w) / UNIT_M) * grow, h: p.h > 6 ? 3.9 : p.category === 'topup' ? 1.6 : 2.5 };
  });

export interface Tree {
  x: number;
  y: number;
  s: number;
  tone: number;
}

export interface Lamp {
  x: number;
  y: number;
  /** Radius of the pool on the ground. */
  r: number;
  color: string;
  power: number;
}

/** A string of bulbs sagging between two posts. */
export interface Garland {
  a: XY;
  b: XY;
  za: number;
  zb: number;
}

export interface Person {
  x: number;
  y: number;
  /** Jumps to the music. */
  dances: boolean;
}

/** A block of flats or a hotel of Costinești, between the festival and the beach. */
export interface Block extends Placed {
  w: number;
  d: number;
  h: number;
}

export interface ScenePlan {
  trees: Tree[];
  lamps: Lamp[];
  garlands: Garland[];
  posts: { x: number; y: number; h: number }[];
  people: Person[];
  blocks: Block[];
  tents: XY[];
}

export const WARM = '#ffb061';
/** Light the rides and stages throw: the only colours besides warm white. */
const RIDE_LIGHT: Record<string, string> = { pendul: '#5f9bff', 'fly-tower': '#ff6fb5', enterprise: '#6fd0ff', 'hype-play': '#ff7fb8', 'energy-games-roller-rink': '#7f8dff' };

/** Bounds of the planted world, scene units. */
const [WEST, EAST, SOUTH, NORTH] = [-196, 196, -232, 168];

let cached: ScenePlan | null = null;

export function scenePlan(): ScenePlan {
  if (cached) return cached;
  const rand = mulberry32(20260827);
  const trees: Tree[] = [];
  const lamps: Lamp[] = [];
  const garlands: Garland[] = [];
  const posts: ScenePlan['posts'] = [];
  const people: Person[] = [];
  const blocks: Block[] = [];
  const tents: XY[] = [];

  // Nothing grows inside these discs.
  const blocked: [number, number, number][] = [];
  const free = (x: number, y: number, r: number): boolean => blocked.every(([bx, by, br]) => (x - bx) ** 2 + (y - by) ** 2 > (br + r) ** 2);
  const front = (p: Placed, reach: number): XY => {
    const θ = (p.facing * Math.PI) / 180;
    return [p.x + Math.sin(θ) * reach, p.y + Math.cos(θ) * reach];
  };
  for (const p of PORTALS) blocked.push([p.x, p.y, p.radius * 1.02], [...front(p, p.radius * 0.45), p.radius * 1.18], [...front(p, p.radius * 1.5), p.radius * 0.8]);
  for (const s of STAGES) {
    for (const side of [-0.36, 0, 0.36]) {
      const θ = (s.facing * Math.PI) / 180;
      blocked.push([s.x + Math.cos(θ) * s.width * side, s.y - Math.sin(θ) * s.width * side, s.width * 0.22 + 1]);
      for (const k of [0.3, 0.7, 1]) {
        const [x, y] = front(s, s.depth / 2 + s.crowd * k);
        blocked.push([x + Math.cos(θ) * s.width * side, y - Math.sin(θ) * s.width * side, Math.max(5, s.width * 0.2)]);
      }
    }
  }
  for (const p of PLANETS) blocked.push([p.x, p.y, p.r + 3]);
  for (const [x, y, r] of DOME_SPOTS) blocked.push([x, y, r + 1]);
  blocked.push([WHEEL.x, WHEEL.y, 9.5], [...front(WHEEL, 8), 8]);
  for (const s of STANDS) {
    // Long buildings are a row of discs.
    const n = Math.max(1, Math.round(s.w / s.d));
    const θ = (s.facing * Math.PI) / 180;
    for (let i = 0; i < n; i++) {
      const at = ((i + 0.5) / n - 0.5) * s.w;
      blocked.push([s.x + Math.cos(θ) * at, s.y - Math.sin(θ) * at, Math.max(s.d, s.w / n) * 0.62]);
    }
    const [fx, fy] = front(s, s.d * 0.7);
    lamps.push({ x: fx, y: fy, r: 3.2 + s.w * 0.8, color: WARM, power: 0.62 });
  }
  for (const id of SPECIAL) {
    const p = placeById(id);
    if (!p || ['camping', 'muzeul-planetelor', 'tiroliana-lidl', 'roata-panoramica'].includes(id)) continue;
    const [x, y] = spot(id);
    const θ = (-p.rot * Math.PI) / 180;
    const [w, d] = [p.w / UNIT_M, p.d / UNIT_M];
    const n = Math.max(1, Math.round(Math.max(w, d) / Math.min(w, d)));
    for (let i = 0; i < n; i++) {
      const at = ((i + 0.5) / n - 0.5) * Math.max(w, d);
      const [dx, dy] = w >= d ? [Math.cos(θ), -Math.sin(θ)] : [Math.sin(θ), Math.cos(θ)];
      blocked.push([x + dx * at, y + dy * at, Math.max(w, d) / n * 0.6 + 1]);
    }
    lamps.push({ x, y, r: Math.max(w, d) * 0.8 + 7, color: RIDE_LIGHT[id] ?? WARM, power: RIDE_LIGHT[id] ? 0.6 : 0.7 });
  }

  // ── the town between the festival and the beach ──
  for (const [s, out, w, h] of [
    [-150, -38, 15, 9], [-128, -46, 13, 7], [-104, -36, 16, 10], [-64, -34, 14, 8], [-42, -42, 17, 11], [-20, -33, 13, 8], [2, -45, 15, 9], [24, -35, 18, 12], [46, -47, 14, 8], [66, -36, 15, 10], [88, -48, 16, 9], [108, -36, 14, 11], [130, -44, 15, 8],
  ]) {
    const [x, y] = coast(s, out);
    if (!free(x, y, w * 0.6)) continue;
    blocks.push({ x, y, w, d: 7, h, facing: 316 + (rand() - 0.5) * 14 });
    blocked.push([x, y, w * 0.62]);
    lamps.push({ x, y, r: w * 1.1, color: WARM, power: 0.5 });
  }

  // ── lamp posts with strings of bulbs along both edges of the paths ──
  for (const s of PATHS) {
    const len = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    const n = Math.max(1, Math.round(len / 9));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      lamps.push({ x: s.a[0] + (s.b[0] - s.a[0]) * t, y: s.a[1] + (s.b[1] - s.a[1]) * t, r: 6 + s.width, color: WARM, power: 0.3 });
    }
  }
  const string = (points: XY[], every: number, h: number): void => {
    let last: XY | null = null;
    for (const p of points) {
      if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < every) continue;
      posts.push({ x: p[0], y: p[1], h });
      lamps.push({ x: p[0], y: p[1], r: 6.5, color: WARM, power: 0.42 });
      if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < every * 1.9) garlands.push({ a: last, b: p, za: h, zb: h });
      last = p;
    }
  };
  const chains = [...AREAS.filter((a) => a.kind === 'path' && a.id !== 'faleza').map((a) => a.points)];
  for (const line of chains) {
    for (const side of [-1, 1]) {
      const points: XY[] = [];
      for (let i = 0; i < line.length - 1; i++) {
        const [a, b] = [line[i], line[i + 1]];
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const off = (nearestPath([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]).gap * -1 || 2.5) + 0.9;
        for (let d = 0; d < len; d += 1) {
          const p: XY = [a[0] + ((b[0] - a[0]) * d) / len - ((b[1] - a[1]) / len) * off * side, a[1] + ((b[1] - a[1]) * d) / len + ((b[0] - a[0]) / len) * off * side];
          // Never across another path, a ring or a stall.
          if (nearestPath(p).gap > 0.3 && free(p[0], p[1], 0.1)) points.push(p);
        }
      }
      string(points, 7, 4);
    }
  }
  // Lamps over the squares.
  for (const poly of PLAZAS) {
    for (let x = -120; x < 120; x += 13) for (let y = -135; y < 125; y += 13) {
      const p: XY = [x + (rand() - 0.5) * 6, y + (rand() - 0.5) * 6];
      if (inside(poly, p)) lamps.push({ x: p[0], y: p[1], r: 11, color: WARM, power: 0.26 });
    }
  }
  // Street lamps and the promenade above the beach.
  for (const a of AREAS) {
    if (a.kind !== 'street' && a.id !== 'faleza') continue;
    for (let i = 1; i < a.points.length; i++) {
      const [p, q] = [a.points[i - 1], a.points[i]];
      const n = Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / 13);
      for (let k = 0; k < n; k++) {
        const at: XY = [p[0] + ((q[0] - p[0]) * (k + 0.5)) / n, p[1] + ((q[1] - p[1]) * (k + 0.5)) / n];
        if (at[0] < WEST || at[0] > EAST || at[1] < SOUTH || at[1] > NORTH || offshore(at) > -2) continue;
        lamps.push({ x: at[0], y: at[1], r: 9, color: WARM, power: 0.5 });
        if (free(at[0], at[1], 0.5)) posts.push({ x: at[0], y: at[1], h: 3.6 });
      }
    }
  }
  // Warm light on the sand, from the beach bars.
  for (let s = -190; s < 200; s += 12) {
    const [x, y] = coast(s, -10);
    lamps.push({ x, y, r: 16, color: WARM, power: 0.42 });
  }

  // ── light of the big things ──
  for (const s of STAGES) {
    const tint = s.id === 'main' || s.id === 'garden' ? '#ffa555' : s.id === 'fool' ? WARM : '#ff8fb0';
    const θ = (s.facing * Math.PI) / 180;
    for (const [k, r, power] of [[0.1, 0.5, 1], [0.6, 0.62, 0.8], [1, 0.5, 0.4]]) {
      const [x, y] = front(s, s.depth / 2 + s.crowd * k);
      for (const side of [-0.28, 0.28]) lamps.push({ x: x + Math.cos(θ) * s.width * side, y: y - Math.sin(θ) * s.width * side, r: s.width * r, color: tint, power: power * (s.id === 'main' ? 1.35 : 0.7) });
    }
  }
  for (const p of PORTALS) {
    const [x, y] = front(p, p.radius * 0.9);
    lamps.push({ x, y, r: p.radius * 2, color: p.gate.light, power: 0.85 }, { x: p.x, y: p.y, r: p.radius * 2.1, color: WARM, power: 0.45 });
  }
  for (const p of PLANETS) {
    const [x, y] = front({ ...p, facing: 330 }, p.r * 0.9);
    lamps.push({ x, y, r: p.r * 2 + 3, color: p.kind === 6 ? '#ff9fc4' : '#ffb050', power: 0.6 });
  }
  lamps.push({ x: WHEEL.x, y: WHEEL.y, r: 20, color: '#9fc4ff', power: 0.34 }, { x: WHEEL.x, y: WHEEL.y, r: 14, color: '#ffc27c', power: 0.4 });

  // ── trees ──
  const streets = AREAS.filter((a) => a.kind === 'street' || a.kind === 'service' || a.kind === 'railway');
  const offStreet = (p: XY): boolean => streets.every((a) => a.points.every((q, i) => i === 0 || distanceToSegment(p, a.points[i - 1], q) > (a.width ?? 3) / 2 + 1.6));
  const STEP = 3;
  for (let gy = SOUTH; gy < NORTH; gy += STEP * 0.86) {
    for (let gx = WEST; gx < EAST; gx += STEP) {
      const x = gx + (rand() - 0.5) * STEP * 1.1 + ((Math.round(gy / STEP) % 2) * STEP) / 2;
      const y = gy + (rand() - 0.5) * STEP * 0.9;
      const s = 0.84 + rand() ** 2 * 0.6;
      const tone = rand();
      const luck = rand();
      const p: XY = [x, y];
      if (offshore(p) > -BEACH - 1) continue;
      const grove = Math.sin(x * 0.31 + y * 0.13) + Math.sin(y * 0.21 - x * 0.12 + 1.3) + Math.sin(x * 0.09 + y * 0.07);
      if (inside(SITE, p)) {
        // Groups of trees around the lawns and between the squares, never on the Arena's floor.
        if (inside(ARENA, p)) continue;
        const open = PLANET_LAWNS.some((l) => inside(l, p)) ? 1.45 : PLAZAS.some((l) => inside(l, p)) ? 1.05 : LAWNS.some((l) => inside(l, p)) ? 0.1 : 0;
        if (grove < open - 0.7 + luck) continue;
      } else if (inside(CAMPING, p)) {
        if (luck < 0.02) tents.push(p);
        if (grove < 1.4) continue;
      } else if (luck < 0.06) continue;
      const gap = nearestPath(p).gap;
      if (gap < 1.3 * s + 0.2 || !free(x, y, 1.3) || !offStreet(p)) continue;
      trees.push({ x, y, s: gap < 6 ? s * 0.88 : s, tone });
    }
  }

  // ── people ──
  for (const s of STAGES) {
    const θ = (s.facing * Math.PI) / 180;
    const count = { main: 1700, essence: 850, space: 240, garden: 90, fool: 50 }[s.id] ?? 60;
    for (let i = 0; i < count; i++) {
      const depth = rand() ** 1.15;
      const out = s.depth / 2 + 3 + depth * s.crowd;
      const across = (rand() * 2 - 1) * s.width * (0.52 + 0.06 * Math.sin(depth * 9)) * (1 - depth * 0.16);
      const p: XY = [s.x + Math.sin(θ) * out + Math.cos(θ) * across, s.y + Math.cos(θ) * out - Math.sin(θ) * across];
      // The far edge frays.
      if (depth > 0.78 && rand() < (depth - 0.78) * 4) continue;
      if (s.id === 'main' && !inside(ARENA, p)) continue;
      if (PORTALS.some((q) => Math.hypot(q.x - p[0], q.y - p[1]) < q.radius)) continue;
      people.push({ x: p[0], y: p[1], dances: s.id !== 'garden' });
    }
  }
  const group = (x: number, y: number): void => {
    const n = 1 + Math.floor(rand() * 3.4);
    for (let i = 0; i < n; i++) people.push({ x: x + i * 0.85 + (rand() - 0.5) * 0.4, y: y + (rand() - 0.5) * 0.9, dances: false });
  };
  for (const s of PATHS) {
    const len = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    for (let d = rand() * 5; d < len; d += 4.4) {
      if (rand() < 0.25) continue;
      const off = (rand() - 0.5) * (s.width - 1);
      group(s.a[0] + ((s.b[0] - s.a[0]) * d) / len - ((s.b[1] - s.a[1]) / len) * off, s.a[1] + ((s.b[1] - s.a[1]) * d) / len + ((s.b[0] - s.a[0]) / len) * off);
    }
  }
  for (const b of STANDS) if (b.category !== 'topup' && rand() < 0.75) group(...front(b, b.d * 0.5 + 1 + rand() * 1.2));
  for (const p of PORTALS) for (let i = 0; i < p.radius * 0.9; i++) {
    const [x, y] = front({ ...p, facing: p.facing + (rand() - 0.5) * 150 }, p.radius * (0.75 + rand() * 0.65));
    group(x, y);
  }
  for (const poly of PLAZAS) for (let i = 0; i < 260; i++) {
    const p: XY = [-120 + rand() * 235, -130 + rand() * 250];
    if (inside(poly, p) && free(p[0], p[1], 0.6)) group(...p);
  }
  for (let i = 0; i < 60; i++) {
    const p: XY = [-95 + rand() * 60, -42 + rand() * 82];
    if (PLANET_LAWNS.some((l) => inside(l, p)) && free(p[0], p[1], 0.3)) group(...p);
  }
  for (let i = 0; i < 90; i++) group(...coast(-150 + rand() * 300, -4 - rand() * 13));

  cached = { trees, lamps, garlands, posts, people: people.filter((p) => offshore([p.x, p.y]) < -2), blocks, tents };
  return cached;
}
