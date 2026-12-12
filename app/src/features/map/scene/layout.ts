/**
 * Where everything on the Nibiru map stands, in metres east / north of the
 * centre (docs/venue-research.md). Pure and deterministic: the flat ground
 * (ground.ts), the baked light (world/light.ts) and the 3D models (world/) all
 * read this one plan, so a light pool is always under its lamp.
 *
 * Sizes are those of a miniature model, not of the real site: trees, rides and
 * portals are drawn larger than life so they read from far above.
 */
import { gatesOf, stageFacing, stagesOf, walkGraphOf } from '@/data';
import type { PortalGate } from '@/data';
import { NIBIRU_CENTER, NIBIRU_ID } from '@/data';
import { lngLatToMetres } from '@/lib/geo';
import type { LngLat } from '@shared/contracts';
import { distanceToSegment, mulberry32, roundedRect, smooth } from './geometry';
import type { XY } from './geometry';

export const toXY = (p: LngLat): XY => {
  const m = lngLatToMetres(NIBIRU_CENTER, p);
  return [m.east, m.north];
};

// ─────────────────────────────── sea ─────────────────────────────────

/** Easting of the water's edge at a northing. world/sea.ts repeats this in GLSL. */
export const shoreX = (y: number): number => 338 + Math.sin(y / 140) * 9 + Math.sin(y / 47) * 3;
/** Where the grass ends and the sand begins. */
export const duneX = (y: number): number => 266 + Math.sin(y / 60) * 4 + Math.sin(y / 23) * 1.6;

// ─────────────────────────────── ground ──────────────────────────────

export const FENCE: XY[] = smooth(
  [
    [-280, 210], [-100, 222], [-20, 168], [100, 122], [205, 98], [240, 40],
    [240, -82], [205, -156], [132, -228], [-10, -220], [-182, -206], [-280, -142], [-296, 40],
  ],
  3,
);

export const LAWNS: XY[][] = [
  smooth([[-62, 6], [-4, 12], [18, -6], [24, -44], [-8, -62], [-56, -48], [-70, -18]], 3), // central lawn
  smooth([[-258, 34], [-176, 40], [-116, 26], [-104, -12], [-118, -44], [-190, -54], [-252, -44], [-266, -4]], 3), // Planets Museum
  smooth([[-216, 122], [-166, 126], [-140, 100], [-142, 62], [-180, 48], [-216, 66]], 3), // Ferris wheel
  smooth([[-238, 176], [-168, 182], [-160, 138], [-226, 126]], 3), // beer garden
  smooth([[100, 40], [140, 22], [150, -14], [118, -30], [96, -8]], 3), // by The Essence
  smooth([[-262, -62], [-196, -54], [-186, -130], [-250, -150]], 3), // south-west strip
  smooth([[150, -60], [210, -70], [218, -120], [168, -180], [132, -150], [138, -116]], 3),
  smooth([[4, -110], [10, -206], [-12, -212], [-18, -204], [-6, -160], [-8, -112]], 2),
  smooth([[-70, 122], [-20, 98], [40, 84], [60, 66], [10, 70], [-60, 60], [-84, 92]], 3), // north lawn
  smooth([[150, 92], [214, 78], [226, 20], [206, 4], [204, 64], [160, 74]], 2),
];

/** Round lawns the crowd stands on in front of the main stage. */
export const ARENA = roundedRect(-82, -128, 184, 133, 22, 8);
export const PLAZA = roundedRect(22, 22, 150, 88, 34, 8);

// ─────────────────────────────── paths ───────────────────────────────

const graph = walkGraphOf(NIBIRU_ID);
const WIDE = new Set(['tokyo', 'tokyoIn', 'prom1', 'prom2', 'foodRow', 'prom4', 'lumo', 'essenceFront', 'rio', 'rioIn']);

export interface PathSegment {
  a: XY;
  b: XY;
  width: number;
}

export const PATHS: PathSegment[] = graph.edges.map(([a, b]) => ({
  a: graph.points[a],
  b: graph.points[b],
  width: WIDE.has(graph.ids[a]) && WIDE.has(graph.ids[b]) ? 11 : 7,
}));

/** Distance from a point to the edge of the nearest path (negative = on it) and the closest path point. */
export function nearestPath(p: XY): { gap: number; at: XY } {
  let gap = Infinity;
  let at: XY = p;
  for (const s of PATHS) {
    const d = distanceToSegment(p, s.a, s.b) - s.width / 2;
    if (d >= gap) continue;
    gap = d;
    const dx = s.b[0] - s.a[0];
    const dy = s.b[1] - s.a[1];
    const t = Math.max(0, Math.min(1, ((p[0] - s.a[0]) * dx + (p[1] - s.a[1]) * dy) / (dx * dx + dy * dy)));
    at = [s.a[0] + dx * t, s.a[1] + dy * t];
  }
  return { gap, at };
}

const bearingTo = (from: XY, to: XY): number => (Math.atan2(to[0] - from[0], to[1] - from[1]) * 180) / Math.PI;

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
  /** Rows of crowd in front, in metres. */
  crowd: number;
}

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
    height: s.height,
    crowd: s.id === 'main' ? 74 : s.id === 'essence' ? 34 : 14,
  };
});

export interface PortalPlan extends Placed {
  id: string;
  /** Outer radius of the ring. */
  radius: number;
  gate: PortalGate;
}

/** Big enough to read as a ring in the opening view. */
export const portalRadius = (g: PortalGate): number => (g.role === 'entrance' ? 13 : 10.5);
/** Height of the top of the ring above the ground. */
export const portalTop = (g: PortalGate): number => portalRadius(g) * 2 + 1.2;

export const PORTALS: PortalPlan[] = gatesOf(NIBIRU_ID).map((gate) => {
  const [x, y] = toXY(gate.position);
  return { id: gate.id, x, y, facing: gate.facing, radius: portalRadius(gate), gate };
});

export const WHEEL = { x: -172, y: 88, facing: 48, radius: 30, hub: 35 } as const;

export interface Planet {
  x: number;
  y: number;
  r: number;
  colors: [string, string, string];
  ring?: string;
}

export const PLANETS: Planet[] = [
  { x: -226, y: -8, r: 13, colors: ['#c98a4b', '#e9c48c', '#9c5a34'], ring: '#d9b98a' },
  { x: -196, y: 24, r: 6, colors: ['#a94f33', '#c9744a', '#7c3524'] },
  { x: -190, y: -36, r: 8.6, colors: ['#3f7683', '#7fb0ae', '#24505e'], ring: '#9fc1b8' },
  { x: -168, y: 8, r: 4.6, colors: ['#d8c39a', '#efe0bd', '#a98f62'] },
  { x: -132, y: -34, r: 6.4, colors: ['#b5563f', '#df8a5f', '#7a3325'] },
  { x: -138, y: 22, r: 5.2, colors: ['#5f8a5c', '#9dbb7e', '#39603f'] },
  { x: -118, y: -2, r: 3.6, colors: ['#c9a46a', '#e7cf9b', '#93713f'] },
  { x: -246, y: 22, r: 4.4, colors: ['#8a8076', '#b7aa9c', '#5f574f'] },
  { x: -162, y: -44, r: 3.2, colors: ['#d17a45', '#eba86f', '#94502b'] },
  { x: -224, y: -40, r: 4, colors: ['#d7b4a0', '#efd6c4', '#a37f6c'] },
];

export type BuildingKind = 'stall' | 'pagoda' | 'marquee' | 'hall' | 'dome' | 'booth';

export interface Building extends Placed {
  kind: BuildingKind;
  w: number;
  d: number;
  h: number;
  color: string;
  accent: string;
}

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

/** A string of bulbs sagging between two masts. */
export interface Garland {
  a: XY;
  b: XY;
  za: number;
  zb: number;
}

export interface Person {
  x: number;
  y: number;
  facing: number;
}

export interface ScenePlan {
  buildings: Building[];
  trees: Tree[];
  lamps: Lamp[];
  garlands: Garland[];
  masts: { x: number; y: number; h: number }[];
  people: Person[];
  parasols: { x: number; y: number; s: number; color: string }[];
  camping: { x: number; y: number; facing: number; color: string }[];
}

export const WARM = '#ffb469';
const WALLS = ['#7a5640', '#8a6448', '#6a4a3c', '#94705a', '#705a48'];
const AWNINGS = ['#c4583a', '#d99a3e', '#7d8f5c', '#c97f86', '#b8663c', '#d9b27a'];

let cached: ScenePlan | null = null;

export function scenePlan(): ScenePlan {
  if (cached) return cached;
  const rand = mulberry32(20260712);
  const pick = <T>(list: readonly T[]): T => list[Math.floor(rand() * list.length)];
  const buildings: Building[] = [];
  const trees: Tree[] = [];
  const lamps: Lamp[] = [];
  const garlands: Garland[] = [];
  const masts: ScenePlan['masts'] = [];
  const people: Person[] = [];
  const parasols: ScenePlan['parasols'] = [];
  const camping: ScenePlan['camping'] = [];

  // ── keep-out discs: nothing grows or is built inside them ──
  const blocked: [number, number, number][] = [];
  const free = (x: number, y: number, r: number): boolean => blocked.every(([bx, by, br]) => Math.hypot(x - bx, y - by) > br + r);
  for (const p of PORTALS) blocked.push([p.x, p.y, p.radius + 5]);
  for (const p of PLANETS) blocked.push([p.x, p.y, p.r * (p.ring ? 1.7 : 1.1) + 1]);
  blocked.push([WHEEL.x, WHEEL.y, 24]);
  for (const s of STAGES) {
    const θ = (s.facing * Math.PI) / 180;
    blocked.push([s.x, s.y, Math.hypot(s.width, s.depth) / 2]);
    for (let k = 0.25; k <= 1; k += 0.25) {
      const reach = s.depth / 2 + s.crowd * k;
      blocked.push([s.x + Math.sin(θ) * reach, s.y + Math.cos(θ) * reach, s.width * 0.5]);
    }
  }

  const build = (b: Omit<Building, 'facing' | 'color' | 'accent'> & Partial<Pick<Building, 'facing' | 'color' | 'accent'>>): void => {
    const facing = b.facing ?? bearingTo([b.x, b.y], nearestPath([b.x, b.y]).at);
    buildings.push({ color: pick(WALLS), accent: pick(AWNINGS), ...b, facing });
    const reach = Math.max(b.w, b.d) / 2;
    blocked.push([b.x, b.y, reach + 0.5]);
    const θ = (facing * Math.PI) / 180;
    // Light falls out of the open front.
    if (b.kind !== 'hall') {
      lamps.push({ x: b.x + Math.sin(θ) * (b.d / 2 + 2), y: b.y + Math.cos(θ) * (b.d / 2 + 2), r: reach * 2.1, color: WARM, power: 0.62 });
    }
  };
  const tryBuild = (b: Parameters<typeof build>[0], gap = 1.2): boolean => {
    const reach = Math.max(b.w, b.d) / 2;
    if (!free(b.x, b.y, reach * 0.85) || nearestPath([b.x, b.y]).gap < b.d / 2 + gap) return false;
    build(b);
    return true;
  };

  // ── food rows ──
  const rows: [XY, XY, number][] = [
    [[-44, 137], [25, 113], 8],
    [[33, 111], [104, 82], 8],
    [[-34, 98], [14, 85], 5],
    [[97, 18], [108, -54], 7],
    [[-236, 190], [-172, 194], 6],
  ];
  for (const [a, b, n] of rows) {
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1);
      tryBuild({ kind: 'stall', x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t, w: 7.6, d: 5.6, h: 4.4 }, 0.4);
    }
  }
  // ── the dense little quarter around the central plaza ──
  for (let tries = 0, placed = 0; tries < 900 && placed < 44; tries++) {
    const x = -48 + rand() * 150;
    const y = -14 + rand() * 84;
    if (Math.hypot(x - 26, y - 16) < 22) continue;
    const pagoda = rand() < 0.4;
    const w = pagoda ? 6.4 + rand() * 2.4 : 5.6 + rand() * 3;
    if (tryBuild({ kind: pagoda ? 'pagoda' : 'stall', x, y, w, d: pagoda ? w : 5 + rand() * 1.6, h: pagoda ? 4 : 4 + rand() })) placed++;
  }
  // ── white tents: beer garden, arena edge, by the gates, The Fool ──
  build({ kind: 'marquee', x: -200, y: 163, w: 40, d: 15, h: 5.4, facing: 178, color: '#efe3d2' });
  build({ kind: 'marquee', x: 15, y: -89, w: 22, d: 14, h: 6, facing: 60, color: '#efe3d2' });
  build({ kind: 'marquee', x: -250, y: 112, w: 26, d: 18, h: 5, facing: 90, color: '#efe3d2' });
  build({ kind: 'marquee', x: 222, y: -52, w: 30, d: 16, h: 6, facing: 100, color: '#efe3d2' });
  for (const [x, y] of [
    [-170, 204], [-120, 206], [-108, 196], [100, -206], [56, -194], [54, -206], [102, -190], [-148, -76], [-160, -90], [-160, -104],
    [-20, -84], [-8, -92], [128, -118], [136, -130], [176, -44], [186, -50], [150, 66], [164, 70], [-128, 64], [-122, 52],
    [-60, 46], [-72, 54], [116, 100], [-66, 152], [-78, 160], [-242, 140], [-244, 152],
  ] as XY[]) {
    tryBuild({ kind: 'pagoda', x, y, w: 7.4, d: 7.4, h: 4.2, color: '#f1e7d8' }, 0);
  }
  // ── halls: the tallest block of the centre, playground, market ──
  build({ kind: 'hall', x: 34, y: -46, w: 38, d: 20, h: 11, facing: 270, color: '#7c6050', accent: '#d99a3e' });
  build({ kind: 'hall', x: 24, y: -184, w: 26, d: 24, h: 12, facing: 80, color: '#8a6448', accent: '#c4583a' });
  build({ kind: 'hall', x: 50, y: -178, w: 22, d: 18, h: 7, facing: 80, color: '#80614c', accent: '#d99a3e' });
  build({ kind: 'dome', x: 30, y: -154, w: 18, d: 18, h: 9, facing: 80, color: '#d9a59a' });
  build({ kind: 'pagoda', x: 52, y: -154, w: 12, d: 12, h: 6, facing: 80, color: '#f1e7d8' });
  build({ kind: 'hall', x: 206, y: -18, w: 34, d: 26, h: 8, facing: 250, color: '#7d5f52', accent: '#7d8f5c' });
  build({ kind: 'hall', x: -110, y: 60, w: 18, d: 13, h: 7, facing: 60, color: '#80614c', accent: '#c97f86' });
  build({ kind: 'dome', x: -38, y: -14, w: 15, d: 15, h: 7.5, color: '#d9a59a' });
  build({ kind: 'dome', x: 2, y: -46, w: 12, d: 12, h: 6, color: '#d9a59a' });
  for (const [x, y] of [[-158, 214], [96, 62], [150, -40], [-72, -50], [108, -146], [170, -52], [-212, 178]] as XY[]) {
    tryBuild({ kind: 'booth', x, y, w: 4.6, d: 3.6, h: 3.4 }, 0);
  }

  // ── garlands: masts on alternating sides, so the strings zigzag over the path ──
  for (const s of PATHS) {
    const len = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    const ux = (s.b[0] - s.a[0]) / len;
    const uy = (s.b[1] - s.a[1]) / len;
    const n = Math.max(1, Math.round(len / 13));
    let previous: XY | null = null;
    for (let i = 0; i <= n; i++) {
      const d = (i / n) * (len - 6) + 3;
      const side = i % 2 ? 1 : -1;
      const off = s.width / 2 + 0.6;
      const at: XY = [s.a[0] + ux * d - uy * off * side, s.a[1] + uy * d + ux * off * side];
      masts.push({ x: at[0], y: at[1], h: 7 });
      if (previous) {
        garlands.push({ a: previous, b: at, za: 7, zb: 7 });
        lamps.push({ x: (previous[0] + at[0]) / 2, y: (previous[1] + at[1]) / 2, r: 12 + s.width * 0.7, color: WARM, power: 0.56 });
      }
      previous = at;
    }
  }
  // A canopy of strings over the plaza, all meeting at Berlin's ring.
  const berlin = PORTALS.find((p) => p.id === 'gate-berlin');
  if (berlin) {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.2;
      const at: XY = [berlin.x + Math.cos(a) * 25, berlin.y + Math.sin(a) * 21];
      masts.push({ x: at[0], y: at[1], h: 8 });
      garlands.push({ a: [berlin.x, berlin.y], b: at, za: berlin.radius * 2 + 1.4, zb: 8 });
    }
    lamps.push({ x: berlin.x, y: berlin.y, r: 46, color: WARM, power: 0.6 });
  }
  // Beer garden: rows of strings over the tables.
  for (let i = 0; i < 5; i++) {
    const x = -222 + i * 11;
    garlands.push({ a: [x, 128], b: [x + 3, 154], za: 6.5, zb: 6.5 });
    masts.push({ x, y: 128, h: 6.5 });
  }
  lamps.push({ x: -202, y: 142, r: 34, color: WARM, power: 0.75 });

  // ── light of the big things ──
  for (const s of STAGES) {
    const θ = (s.facing * Math.PI) / 180;
    const reach = s.depth / 2 + s.width * 0.28;
    lamps.push({ x: s.x + Math.sin(θ) * reach, y: s.y + Math.cos(θ) * reach, r: s.width * 1.05, color: '#ffa877', power: 0.95 });
    lamps.push({ x: s.x, y: s.y, r: s.width * 0.8, color: '#ff9d6a', power: 0.5 });
  }
  for (const p of PORTALS) lamps.push({ x: p.x, y: p.y, r: p.radius * 2.6, color: p.gate.light, power: 0.8 });
  for (const p of PLANETS) lamps.push({ x: p.x, y: p.y, r: p.r * 2.8 + 4, color: '#ffc58f', power: 0.55 });
  lamps.push({ x: WHEEL.x, y: WHEEL.y, r: 52, color: '#ffbf80', power: 0.85 });
  lamps.push({ x: -120, y: 178, r: 40, color: '#ffb469', power: 0.45 });

  // ── beach: parasols and daybeds in loose rows, a few torches ──
  for (let y = -210; y <= 150; y += 9.5) {
    for (let k = 0; k < 3; k++) {
      if (rand() < 0.24) continue;
      const x = 300 + k * 10 + (rand() - 0.5) * 3;
      const py = y + (rand() - 0.5) * 4;
      if (x > shoreX(py) - 10 || nearestPath([x, py]).gap < 2.4) continue;
      parasols.push({ x, y: py, s: 0.85 + rand() * 0.35, color: pick(['#efe3d2', '#e6c9a0', '#c97f5c', '#efe3d2', '#d7a08d']) });
    }
  }
  for (let y = -200; y <= 140; y += 34) lamps.push({ x: 296, y, r: 26, color: WARM, power: 0.5 });

  // ── trees, in clumps ──
  const plantable = (x: number, y: number, r: number): boolean =>
    x < duneX(y) - 6 &&
    free(x, y, r) &&
    nearestPath([x, y]).gap > r + 0.6 &&
    !(x > -172 && x < 8 && y > -196 && y < -66) &&
    Math.hypot((x - 24) / 48, (y - 18) / 30) > 1 &&
    !(y > 138 - (x - 20) * 0.16 && x > 14 && x < 252);
  const clump = (x: number, y: number, n: number, spread: number, size = 1): void => {
    for (let i = 0; i < n; i++) {
      const a = rand() * Math.PI * 2;
      const d = Math.sqrt(rand()) * spread;
      const s = (0.75 + rand() * 0.7) * size;
      const tx = x + Math.cos(a) * d;
      const ty = y + Math.sin(a) * d;
      if (plantable(tx, ty, s * 2)) trees.push({ x: tx, y: ty, s, tone: rand() });
    }
  };
  for (const s of PATHS) {
    const len = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    for (let d = 5; d < len; d += 7.5) {
      for (const side of [-1, 1]) {
        if (rand() < 0.3) continue;
        const off = s.width / 2 + 5 + rand() * 4;
        const t = d / len;
        clump(
          s.a[0] + (s.b[0] - s.a[0]) * t - ((s.b[1] - s.a[1]) / len) * off * side,
          s.a[1] + (s.b[1] - s.a[1]) * t + ((s.b[0] - s.a[0]) / len) * off * side,
          2,
          3.6,
        );
      }
    }
  }
  for (const [x, y] of FENCE) clump(x * 0.965, y * 0.965, 7, 9, 1.15);
  for (const lawn of LAWNS) for (const [x, y] of lawn) if (rand() < 0.3) clump(x, y, 3, 5, 0.95);
  // The belt outside the fence thins out into the dark.
  for (let i = 0; i < 150; i++) {
    const a = rand() * Math.PI * 2;
    const k = 1.06 + rand() * 0.34;
    const [fx, fy] = FENCE[Math.floor((a / (Math.PI * 2)) * FENCE.length)];
    clump(fx * k, fy * k, 3, 9, 1.2);
  }

  // ── people ──
  for (const s of STAGES) {
    const θ = (s.facing * Math.PI) / 180;
    const count = s.id === 'main' ? 620 : s.id === 'essence' ? 190 : 46;
    for (let i = 0; i < count; i++) {
      const depth = rand() ** 1.5;
      const out = s.depth / 2 + 5 + depth * s.crowd;
      const across = (rand() + rand() - 1) * s.width * (0.52 + depth * 0.16);
      people.push({
        x: s.x + Math.sin(θ) * out + Math.cos(θ) * across,
        y: s.y + Math.cos(θ) * out - Math.sin(θ) * across,
        facing: s.facing + 180 + (rand() - 0.5) * 40,
      });
    }
  }
  for (const s of PATHS) {
    const len = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    for (let d = 4; d < len; d += 5.5) {
      if (rand() < 0.35) continue;
      const t = d / len;
      const off = (rand() - 0.5) * (s.width - 2);
      const dir = bearingTo(s.a, s.b);
      people.push({
        x: s.a[0] + (s.b[0] - s.a[0]) * t - ((s.b[1] - s.a[1]) / len) * off,
        y: s.a[1] + (s.b[1] - s.a[1]) * t + ((s.b[0] - s.a[0]) / len) * off,
        facing: dir + (rand() < 0.5 ? 180 : 0),
      });
    }
  }
  for (let i = 0; i < 90; i++) {
    const a = rand() * Math.PI * 2;
    const d = 16 + Math.sqrt(rand()) * 20;
    const x = 26 + Math.cos(a) * d * 1.2;
    const y = 16 + Math.sin(a) * d * 0.8;
    if (blocked.slice(PORTALS.length).every(([bx, by, br]) => Math.hypot(x - bx, y - by) > br - 1)) people.push({ x, y, facing: rand() * 360 });
  }
  for (let i = 0; i < 60; i++) {
    const y = -190 + rand() * 320;
    people.push({ x: 292 + rand() * 38, y, facing: rand() * 360 });
  }

  // ── camping, just north of the fence, half lost in the dark ──
  for (let gx = 36; gx <= 240; gx += 34) {
    for (let k = 0; k < 3; k++) lamps.push({ x: gx, y: 156 - (gx - 20) * 0.16 + k * 44, r: 22, color: WARM, power: 0.42 });
  }
  for (let gx = 20; gx <= 248; gx += 10) {
    if (Math.abs((gx + 130) % 60) < 10) continue;
    const from = 150 - (gx - 20) * 0.16;
    for (let gy = from; gy <= from + 120; gy += 10) {
      if (rand() < 0.22 || Math.abs((gy - from) % 50) < 9) continue;
      camping.push({
        x: gx + rand() * 4,
        y: gy + rand() * 4,
        facing: rand() * 360,
        color: pick(['#b8663c', '#d9b27a', '#7d8f5c', '#c97f86', '#a8775a', '#cdbfae']),
      });
    }
  }

  cached = { buildings, trees, lamps, garlands, masts, people, parasols, camping };
  return cached;
}
