/**
 * The golf hole, flat maths only: x to the right, y towards the flag, metres.
 * Rendering (golf.ts) bends this plane over a small planet.
 */

export interface Vec2 {
  x: number;
  y: number;
}

export const TEE: Vec2 = { x: 0, y: 0 };
export const HOLE: Vec2 = { x: 0.7, y: 9.2 };
export const SHOTS = 3;
export const BALL_R = 0.13;
export const CUP_R = 0.27;
/** The lawn is everything closer than this to its bent middle line. */
export const LAWN_R = 2.15;

/** A soft S from behind the tee to the cup. */
const MIDDLE: Vec2[] = Array.from({ length: 9 }, (_, i) => {
  const k = i / 8;
  return { x: HOLE.x * k * k - 0.62 * Math.sin(k * Math.PI) * (1 - k * 0.5), y: -0.2 + (HOLE.y + 0.2) * k };
});

interface Hill {
  x: number;
  y: number;
  h: number;
  r: number;
}

/** Two mounds that push a straight ball aside, a saddle between them, and a bowl round the cup. */
const HILLS: Hill[] = [
  { x: 0.95, y: 3.1, h: 0.5, r: 1.05 },
  { x: -1.15, y: 5.6, h: 0.46, r: 1.1 },
  { x: HOLE.x, y: HOLE.y, h: -0.2, r: 1.15 },
];

export function height(x: number, y: number): number {
  let h = 0;
  for (const k of HILLS) h += k.h * Math.exp(-((x - k.x) ** 2 + (y - k.y) ** 2) / (2 * k.r * k.r));
  return h;
}

function slope(x: number, y: number): Vec2 {
  let gx = 0;
  let gy = 0;
  for (const k of HILLS) {
    const e = (k.h * Math.exp(-((x - k.x) ** 2 + (y - k.y) ** 2) / (2 * k.r * k.r))) / (k.r * k.r);
    gx -= (x - k.x) * e;
    gy -= (y - k.y) * e;
  }
  return { x: gx, y: gy };
}

/** Distance to the middle line and the nearest point on it. */
export function lawn(x: number, y: number): { d: number; px: number; py: number } {
  let best = { d: Infinity, px: 0, py: 0 };
  for (let i = 0; i + 1 < MIDDLE.length; i++) {
    const a = MIDDLE[i];
    const b = MIDDLE[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const k = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
    const px = a.x + dx * k;
    const py = a.y + dy * k;
    const d = Math.hypot(x - px, y - py);
    if (d < best.d) best = { d, px, py };
  }
  return best;
}

export interface Ball extends Vec2 {
  vx: number;
  vy: number;
  /** Bounced off the kerb on this step. */
  knocked: boolean;
  /** Seconds spent barely moving: pinned between a hill and the kerb counts as stopped. */
  slow: number;
}

export type Rest = 'rolling' | 'stopped' | 'sunk';

const GRAVITY = 7; // a rolling ball feels 5/7 of it
const ROLL = 0.95;
const PULL_REACH = 1.35;
const PULL = 1.7;
/** Faster than this it jumps over the cup. */
const SINK_V = 3.1;

export function step(b: Ball, dt: number): Rest {
  b.knocked = false;
  const toCup = Math.hypot(HOLE.x - b.x, HOLE.y - b.y);
  const v = Math.hypot(b.vx, b.vy);
  if (toCup < CUP_R && v < SINK_V) return 'sunk';
  const g = slope(b.x, b.y);
  let ax = -GRAVITY * g.x;
  let ay = -GRAVITY * g.y;
  if (toCup < PULL_REACH) {
    // The kindness of the house: near the cup the ball leans towards it.
    const k = (PULL * (1 - toCup / PULL_REACH) + 0.35) / (toCup || 1);
    ax += (HOLE.x - b.x) * k;
    ay += (HOLE.y - b.y) * k;
  }
  b.slow = v < 0.15 ? b.slow + dt : 0;
  if ((v < 0.07 && Math.hypot(ax, ay) < ROLL) || b.slow > 0.5) {
    b.vx = b.vy = 0;
    return 'stopped';
  }
  if (v > 0) {
    const drag = Math.min(ROLL + 0.1 * v, v / dt);
    ax -= (b.vx / v) * drag;
    ay -= (b.vy / v) * drag;
  }
  b.vx += ax * dt;
  b.vy += ay * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  const l = lawn(b.x, b.y);
  const edge = LAWN_R - BALL_R;
  if (l.d > edge) {
    const nx = (b.x - l.px) / l.d;
    const ny = (b.y - l.py) / l.d;
    b.x = l.px + nx * edge;
    b.y = l.py + ny * edge;
    const out = b.vx * nx + b.vy * ny;
    if (out > 0) {
      b.vx -= nx * out * 1.62;
      b.vy -= ny * out * 1.62;
      b.knocked = out > 0.4;
    }
  }
  return 'rolling';
}

export const STEP = 1 / 240;
const MAX_V = 7.4;
const MIN_V = 1.3;

/** Power 0..1 and yaw in degrees, 0 = straight at the flag, positive = to the right. */
export function launch(from: Vec2, power: number, yaw: number): Ball {
  const a = Math.atan2(HOLE.x - from.x, HOLE.y - from.y) + (yaw * Math.PI) / 180;
  const v = MIN_V + (MAX_V - MIN_V) * power;
  return { x: from.x, y: from.y, vx: Math.sin(a) * v, vy: Math.cos(a) * v, knocked: false, slow: 0 };
}

/** Plays a shot to its end. `miss` is how close to the cup it came to rest. */
export function play(from: Vec2, power: number, yaw: number): { end: Vec2; sunk: boolean; miss: number } {
  const b = launch(from, power, yaw);
  for (let i = 0; i < 240 * 14; i++) {
    const r = step(b, STEP);
    if (r === 'sunk') return { end: { ...HOLE }, sunk: true, miss: 0 };
    if (r === 'stopped') break;
  }
  return { end: { x: b.x, y: b.y }, sunk: false, miss: Math.hypot(HOLE.x - b.x, HOLE.y - b.y) };
}

/** How much of the player's error the game forgives, by shot. The last one wants to go in. */
const FORGIVE = [0.35, 0.6, 0.85];

/**
 * What the ball really gets. The swing is moved part of the way towards the
 * nearest shot that would have gone in, so a fair try is rewarded and a wild
 * one still misses.
 */
export function assisted(from: Vec2, shot: number, power: number, yaw: number): { power: number; yaw: number } {
  // Nearest first, so the search ends at the first one that goes in.
  const tries: { p: number; y: number; d: number }[] = [];
  for (let i = 0; i <= 24; i++) {
    for (let j = -10; j <= 10; j++) {
      const d = Math.hypot((i / 24 - power) * 2.2, (j * 2.5 - yaw) / 22);
      if (d < 1.9) tries.push({ p: i / 24, y: j * 2.5, d });
    }
  }
  const best = tries.sort((a, b) => a.d - b.d).find((t) => play(from, t.p, t.y).sunk);
  if (!best) return { power, yaw };
  const k = FORGIVE[Math.min(shot, SHOTS) - 1];
  return { power: power + (best.p - power) * k, yaw: yaw + (best.y - yaw) * k };
}
