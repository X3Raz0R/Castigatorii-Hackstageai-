/**
 * Seeded scene generators for FarSideVisual. Pure data, no DOM.
 *
 * The same name always yields the same scene, so "Tokyo" is the same place on
 * every phone and on every visit, with no footage shipped or downloaded.
 * Units are shares of the canvas (x and widths of its width, y and heights of
 * its height) so the painter can draw at any size.
 */

const TAU = Math.PI * 2;

/** FNV-1a, 32 bit: identical on every engine, unlike anything locale- or Math.random-based. */
export function seedFrom(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Small, fast, well-distributed PRNG; returns floats in [0, 1). */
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

/** Hue (0–359) of a `#rgb` / `#rrggbb` colour; `fallback` for greys and anything unparsable. */
export function hueOf(color: string, fallback = 18): number {
  const hex = color.trim().replace(/^#/, '');
  const full = hex.length === 3 ? hex.replace(/./g, (c) => c + c) : hex;
  if (!/^[0-9a-f]{6}$/i.test(full)) return fallback;
  const r = Number.parseInt(full.slice(0, 2), 16) / 255;
  const g = Number.parseInt(full.slice(2, 4), 16) / 255;
  const b = Number.parseInt(full.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  if (delta < 0.02) return fallback;
  let h: number;
  if (max === r) h = ((g - b) / delta) % 6;
  else if (max === g) h = (b - r) / delta + 2;
  else h = (r - g) / delta + 4;
  return (Math.round(h * 60) + 360) % 360;
}

const norm = (name: string): string => name.trim().toLowerCase();
const r4 = (n: number): number => Math.round(n * 10_000) / 10_000;

interface Rand {
  next(): number;
  range(lo: number, hi: number): number;
  int(lo: number, hi: number): number;
  pick<T>(list: readonly T[]): T;
}

function rand(seed: number): Rand {
  const next = mulberry32(seed);
  return {
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    // inclusive on both ends
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (list) => list[Math.floor(next() * list.length)],
  };
}

export interface Star {
  x: number;
  y: number;
  r: number;
  phase: number;
}

function stars(rnd: Rand, count: number, maxY: number): Star[] {
  return Array.from({ length: count }, () => ({
    x: r4(rnd.next()),
    y: r4(rnd.next() * maxY),
    r: r4(rnd.range(0.0012, 0.0036)),
    phase: r4(rnd.next() * TAU),
  }));
}

// ─────────────────────────────── city ───────────────────────────────

export type RoofKind = 'flat' | 'step' | 'spire' | 'slant' | 'dome' | 'antenna';

export interface Building {
  /** Left edge and width, in canvas widths along the layer strip. */
  x: number;
  w: number;
  /** Body height. */
  h: number;
  roof: RoofKind;
  /** Extra height of the roof ornament above the body. */
  cap: number;
  /** Window grid, row-major. 0 dark, 1 warm, 2 cool, 3 accent (the gate colour). */
  cols: number;
  rows: number;
  lit: number[];
  /** Red aircraft-warning light on top. */
  beacon: boolean;
}

export interface SkylineLayer {
  /** 0 = horizon haze, 1 = closest. */
  depth: number;
  /** Strip length in canvas widths; the strip tiles seamlessly. */
  span: number;
  /** Drift in canvas widths per second (closer layers move faster: parallax). */
  speed: number;
  buildings: Building[];
}

export interface Skyline {
  seed: number;
  skyHue: number;
  windowHue: number;
  moon: { x: number; y: number; r: number; phase: number };
  stars: Star[];
  /** Far to near. */
  layers: SkylineLayer[];
}

interface LayerSpec {
  depth: number;
  speed: number;
  minW: number;
  maxW: number;
  minH: number;
  maxH: number;
  windows: boolean;
}

export const SKYLINE_SPAN = 2;
/** Nothing rises above this share of the canvas, so the sky always reads as sky. */
export const SKYLINE_MAX_H = 0.72;
/** Headroom only the landmark tower may use. */
const LANDMARK_LEAD = 0.06;

const LAYERS: readonly LayerSpec[] = [
  { depth: 0.25, speed: 0.006, minW: 0.05, maxW: 0.12, minH: 0.16, maxH: 0.34, windows: false },
  { depth: 0.6, speed: 0.013, minW: 0.045, maxW: 0.1, minH: 0.2, maxH: 0.5, windows: true },
  { depth: 1, speed: 0.026, minW: 0.06, maxW: 0.15, minH: 0.1, maxH: 0.3, windows: true },
];

const SKY_HUES = [228, 206, 262, 192, 318, 244] as const;
// Flat roofs dominate real skylines; the rest give each city its outline.
const ROOFS: readonly RoofKind[] = ['flat', 'flat', 'flat', 'step', 'step', 'slant', 'spire', 'dome', 'antenna'];

function layerOf(rnd: Rand, spec: LayerSpec, tall: number): SkylineLayer {
  const buildings: Building[] = [];
  let x = 0;
  while (x < SKYLINE_SPAN - 1e-6) {
    let w = rnd.range(spec.minW, spec.maxW);
    // Absorb a remainder too thin for a building, so the strip closes exactly at `span`.
    if (SKYLINE_SPAN - x - w < spec.minW) w = SKYLINE_SPAN - x;
    const roof = rnd.pick(ROOFS);
    const pointed = roof === 'spire' || roof === 'antenna';
    const cap = roof === 'flat' ? 0 : pointed ? rnd.range(0.05, 0.11) : rnd.range(0.015, 0.05);
    const h = Math.min(SKYLINE_MAX_H - LANDMARK_LEAD - cap, rnd.range(spec.minH, spec.maxH) * tall);
    buildings.push({
      x: r4(x),
      w: r4(w),
      h: r4(h),
      roof,
      cap: r4(cap),
      cols: 0,
      rows: 0,
      lit: [],
      beacon: spec.windows && pointed && rnd.next() < 0.6,
    });
    x += w;
  }
  return { depth: spec.depth, span: SKYLINE_SPAN, speed: spec.speed, buildings };
}

function lightUp(rnd: Rand, b: Building, litRate: number): void {
  b.cols = Math.max(2, Math.round(b.w / 0.02));
  b.rows = Math.max(3, Math.round(b.h / 0.032));
  b.lit = Array.from({ length: b.cols * b.rows }, () => {
    const v = rnd.next();
    if (v > litRate) return 0;
    if (v < litRate * 0.12) return 3;
    return v < litRate * 0.3 ? 2 : 1;
  });
}

/** A night skyline unique to `name` (case and surrounding spaces do not matter). */
export function generateSkyline(name: string): Skyline {
  const seed = seedFrom(`city:${norm(name)}`);
  const rnd = rand(seed);

  const skyHue = rnd.pick(SKY_HUES);
  const windowHue = rnd.int(34, 50);
  // One knob per city: squat harbour town … forest of towers.
  const tall = rnd.range(0.8, 1.25);
  const litRate = rnd.range(0.22, 0.5);

  const moon = {
    x: r4(rnd.range(0.16, 0.84)),
    y: r4(rnd.range(0.12, 0.3)),
    r: r4(rnd.range(0.045, 0.075)),
    phase: r4(rnd.range(-0.9, 0.9)),
  };
  const sky = stars(rnd, 46, 0.55);
  const layers = LAYERS.map((spec) => layerOf(rnd, spec, tall));

  // Every city gets one landmark tower in the middle layer.
  const mid = layers[1].buildings;
  const landmark = mid[rnd.int(0, mid.length - 1)];
  const tallestOther = Math.max(...mid.filter((b) => b !== landmark).map((b) => b.h + b.cap));
  landmark.roof = rnd.pick(['spire', 'antenna'] as const);
  landmark.cap = 0.1;
  // Always clearly the tallest thing in the city.
  const top = Math.min(SKYLINE_MAX_H, Math.max(0.5 * tall + 0.16, tallestOther + 0.04));
  landmark.h = r4(top - landmark.cap);
  landmark.beacon = true;

  LAYERS.forEach((spec, i) => {
    if (spec.windows) for (const b of layers[i].buildings) lightUp(rnd, b, litRate);
  });

  return { seed, skyHue, windowHue, moon, stars: sky, layers };
}

// ───────────────────────────── festival ─────────────────────────────

export type TentKind = 'peak' | 'arch' | 'tower';

export interface FestivalScene {
  seed: number;
  /** Ground line, as a share of the height measured from the top. */
  horizon: number;
  tents: { x: number; w: number; h: number; kind: TentKind }[];
  wheel: { x: number; r: number; spokes: number; speed: number } | null;
  /** Stage lights sweeping the sky; angles in radians from vertical. */
  beams: { x: number; angle: number; swing: number; speed: number; phase: number; hueShift: number; spread: number }[];
  /** Crowd head heights from the bottom edge, left to right. */
  crowd: number[];
  /** Phones held up in the crowd. */
  lights: { x: number; y: number; phase: number }[];
  stars: Star[];
}

/** The festival side of a gate: tents, a wheel, a crowd and sweeping stage lights. */
export function generateFestival(name: string): FestivalScene {
  const seed = seedFrom(`festival:${norm(name)}`);
  const rnd = rand(seed);
  const horizon = r4(rnd.range(0.6, 0.68));

  const tents: FestivalScene['tents'] = [];
  let x = rnd.range(-0.06, 0.02);
  while (x < 1) {
    const kind = rnd.pick(['peak', 'peak', 'arch', 'arch', 'tower'] as const);
    const w = kind === 'tower' ? rnd.range(0.03, 0.05) : rnd.range(0.1, 0.24);
    const h = kind === 'tower' ? rnd.range(0.16, 0.26) : rnd.range(0.05, 0.13);
    tents.push({ x: r4(x), w: r4(w), h: r4(h), kind });
    x += w + rnd.range(0.01, 0.07);
  }

  const wheel =
    rnd.next() < 0.7
      ? {
          x: r4(rnd.range(0.14, 0.86)),
          r: r4(rnd.range(0.11, 0.16)),
          spokes: 8 + rnd.int(0, 2) * 2,
          speed: r4(rnd.range(0.05, 0.12) * (rnd.next() < 0.5 ? -1 : 1)),
        }
      : null;

  const beams = Array.from({ length: rnd.int(4, 6) }, () => ({
    x: r4(rnd.range(0.08, 0.92)),
    angle: r4(rnd.range(-0.5, 0.5)),
    swing: r4(rnd.range(0.18, 0.5)),
    speed: r4(rnd.range(0.25, 0.7)),
    phase: r4(rnd.next() * TAU),
    hueShift: rnd.pick([-24, 0, 0, 18, 40] as const),
    spread: r4(rnd.range(0.035, 0.07)),
  }));

  const crowd = Array.from({ length: 40 }, () => r4(rnd.range(0.05, 0.11)));
  const lights = Array.from({ length: rnd.int(10, 16) }, () => ({
    x: r4(rnd.range(0.03, 0.97)),
    y: r4(rnd.range(0.08, 0.15)),
    phase: r4(rnd.next() * TAU),
  }));

  return { seed, horizon, tents, wheel, beams, crowd, lights, stars: stars(rnd, 30, horizon * 0.8) };
}

// ────────────────────────────── pattern ─────────────────────────────

export interface LightPattern {
  seed: number;
  /** Rotational symmetry of the arc rings: gives each sponsor its own "mark". */
  symmetry: number;
  /** Radii are shares of half the shorter canvas side; angles in radians, speeds in rad/s. */
  arcs: { radius: number; start: number; sweep: number; width: number; speed: number; hueShift: number; alpha: number }[];
  orbs: { orbit: number; angle: number; speed: number; size: number; hueShift: number; alpha: number; wobble: number }[];
  beams: { angle: number; speed: number; spread: number; alpha: number }[];
}

export const PATTERN_HUE_SHIFTS = [-28, -12, 0, 0, 14, 30] as const;

/** An abstract light pattern for sponsor gates and the Portal: no logos, no real brands. */
export function generateLightPattern(name: string): LightPattern {
  const seed = seedFrom(`pattern:${norm(name)}`);
  const rnd = rand(seed);
  const symmetry = rnd.int(3, 7);
  const rings = rnd.int(5, 7);

  const arcs = Array.from({ length: rings }, (_, i) => ({
    radius: r4(0.2 + (0.72 * i) / (rings - 1) + rnd.range(-0.02, 0.02)),
    start: r4(rnd.next() * TAU),
    sweep: r4((TAU / symmetry) * rnd.range(0.25, 0.8)),
    width: r4(rnd.range(0.012, 0.04)),
    // Neighbouring rings counter-rotate.
    speed: r4(rnd.range(0.08, 0.32) * (i % 2 ? -1 : 1)),
    hueShift: rnd.pick(PATTERN_HUE_SHIFTS),
    alpha: r4(rnd.range(0.35, 0.9)),
  }));

  const orbs = Array.from({ length: rnd.int(5, 7) }, () => ({
    orbit: r4(rnd.range(0.1, 0.8)),
    angle: r4(rnd.next() * TAU),
    speed: r4(rnd.range(-0.25, 0.25)),
    size: r4(rnd.range(0.12, 0.3)),
    hueShift: rnd.pick(PATTERN_HUE_SHIFTS),
    alpha: r4(rnd.range(0.25, 0.6)),
    wobble: r4(rnd.range(0, 0.08)),
  }));

  const beams = Array.from({ length: rnd.int(2, 3) }, () => ({
    angle: r4(rnd.next() * TAU),
    speed: r4(rnd.range(0.05, 0.14) * (rnd.next() < 0.5 ? -1 : 1)),
    spread: r4(rnd.range(0.1, 0.22)),
    alpha: r4(rnd.range(0.06, 0.14)),
  }));

  return { seed, symmetry, arcs, orbs, beams };
}
