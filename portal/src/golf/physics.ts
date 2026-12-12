/** The rolling ball, flat maths only. Rendering (golf.ts) bends this plane over a small planet. */
import { LAWN_R, moonAt } from './holes.ts';
import type { Hole, Vec2 } from './holes.ts';

export const BALL_R = 0.13;
export const CUP_R = 0.27;
export const STEP = 1 / 120;

export function height(hole: Hole, x: number, y: number): number {
  let h = 0;
  for (const k of hole.hills) h += k.h * Math.exp(-((x - k.x) ** 2 + (y - k.y) ** 2) / (2 * k.r * k.r));
  return h;
}

function slope(hole: Hole, x: number, y: number): Vec2 {
  let gx = 0;
  let gy = 0;
  for (const k of hole.hills) {
    const e = (k.h * Math.exp(-((x - k.x) ** 2 + (y - k.y) ** 2) / (2 * k.r * k.r))) / (k.r * k.r);
    gx -= (x - k.x) * e;
    gy -= (y - k.y) * e;
  }
  return { x: gx, y: gy };
}

/** Distance to the middle line and the nearest point on it. */
export function lawn(hole: Hole, x: number, y: number): { d: number; px: number; py: number } {
  const best = { d: Infinity, px: 0, py: 0 };
  for (let i = 0; i + 1 < hole.middle.length; i++) {
    const a = hole.middle[i];
    const b = hole.middle[i + 1];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const k = Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy)));
    const px = a.x + dx * k;
    const py = a.y + dy * k;
    const d = Math.hypot(x - px, y - py);
    if (d < best.d) {
      best.d = d;
      best.px = px;
      best.py = py;
    }
  }
  return best;
}

export const toCup = (hole: Hole, b: Vec2): number => Math.hypot(hole.cup.x - b.x, hole.cup.y - b.y);

/**
 * Where a ball that came to rest may wait for the next stroke: the moon never
 * stops, so out of its lane, to the nearer side. The margin is for the ball
 * being drawn larger than it rolls.
 */
export function clearOfMoon(hole: Hole, at: Vec2): Vec2 {
  const { moon } = hole;
  if (!moon) return at;
  const gap = moon.r + BALL_R + 0.06;
  const dy = at.y - moon.y;
  if (Math.abs(dy) >= gap || Math.abs(at.x - moon.x) >= moon.swing + gap) return at;
  const y = moon.y + (dy < 0 ? -gap : gap);
  const l = lawn(hole, at.x, y);
  // The lawn bends: not over the kerb.
  const k = Math.min(1, (LAWN_R - BALL_R) / (l.d || 1));
  return { x: l.px + (at.x - l.px) * k, y: l.py + (y - l.py) * k };
}

export interface Ball extends Vec2 {
  vx: number;
  vy: number;
  /** Game clock, seconds: the moon's place depends on it. */
  t: number;
  /** What it bounced off on this step, and how hard. */
  knock: { by: 'kerb' | 'stone' | 'moon'; v: number } | null;
  /** Seconds spent barely moving: pinned between a hill and the kerb counts as stopped. */
  slow: number;
}

export type Rest = 'rolling' | 'stopped' | 'sunk' | 'lost';

export const resting = (at: Vec2): Ball => ({ x: at.x, y: at.y, vx: 0, vy: 0, t: 0, knock: null, slow: 0 });

const GRAVITY = 7; // a rolling ball feels 5/7 of it
const ROLL = 0.95;
const PULL_REACH = 1.35;
const PULL = 1.7;
/** Faster than this it jumps over the cup. */
const SINK_V = 3.1;

/** Pushes the ball out of a round thing that may be moving sideways. */
function bounce(b: Ball, x: number, y: number, r: number, vx: number, by: 'stone' | 'moon'): void {
  const dx = b.x - x;
  const dy = b.y - y;
  const d = Math.hypot(dx, dy) || 1e-6;
  if (d >= r + BALL_R) return;
  const nx = dx / d;
  const ny = dy / d;
  b.x = x + nx * (r + BALL_R);
  b.y = y + ny * (r + BALL_R);
  const into = (b.vx - vx) * nx + b.vy * ny;
  if (into >= 0) return;
  b.vx -= nx * into * 1.8;
  b.vy -= ny * into * 1.8;
  if (into < -0.3) b.knock = { by, v: -into };
}

export function step(hole: Hole, b: Ball, dt: number): Rest {
  b.knock = null;
  b.t += dt;
  const far = toCup(hole, b);
  const v = Math.hypot(b.vx, b.vy);
  if (far < CUP_R && v < SINK_V) return 'sunk';
  const c = hole.crater;
  if (c && Math.hypot(c.x - b.x, c.y - b.y) < c.r) return 'lost';
  const g = slope(hole, b.x, b.y);
  let ax = -GRAVITY * g.x;
  let ay = -GRAVITY * g.y;
  if (far < PULL_REACH) {
    // The kindness of the house: near the cup the ball leans towards it.
    const k = (PULL * (1 - far / PULL_REACH) + 0.35) / (far || 1);
    ax += (hole.cup.x - b.x) * k;
    ay += (hole.cup.y - b.y) * k;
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
  for (const s of hole.bumpers) bounce(b, s.x, s.y, s.r, 0, 'stone');
  if (hole.moon) {
    const m = moonAt(hole, b.t);
    bounce(b, m.x, m.y, hole.moon.r, m.vx, 'moon');
  }
  // Last, so that nothing can push the ball over the kerb.
  const l = lawn(hole, b.x, b.y);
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
      if (out > 0.4) b.knock = { by: 'kerb', v: out };
    }
  }
  return 'rolling';
}

const MAX_V = 7.4;
const MIN_V = 1.3;

/** Power 0..1 and yaw in degrees, 0 = straight at the flag, positive = to the right. */
export function launch(hole: Hole, from: Vec2, power: number, yaw: number, t = 0): Ball {
  const a = Math.atan2(hole.cup.x - from.x, hole.cup.y - from.y) + (yaw * Math.PI) / 180;
  const v = MIN_V + (MAX_V - MIN_V) * power;
  return { ...resting(from), vx: Math.sin(a) * v, vy: Math.cos(a) * v, t };
}

/** The moon can keep a ball busy for long; nobody waits longer than this, seconds. */
export const LONGEST = 14;

/** Plays a shot to its end. A lost ball is back where it was hit from. */
export function play(hole: Hole, from: Vec2, power: number, yaw: number, t = 0): { end: Vec2; rest: Rest; miss: number } {
  const b = launch(hole, from, power, yaw, t);
  let rest: Rest = 'rolling';
  for (let i = 0; i < LONGEST / STEP && rest === 'rolling'; i++) rest = step(hole, b, STEP);
  if (rest === 'sunk') return { end: { ...hole.cup }, rest, miss: 0 };
  const end = rest === 'lost' ? { x: from.x, y: from.y } : { x: b.x, y: b.y };
  return { end, rest, miss: toCup(hole, end) };
}

/** The search may not be seen as a stutter. */
const BUDGET_MS = 45;

/** How much of the player's error the game forgives, by shot. Later ones want to go in. */
const FORGIVE = [0.35, 0.5, 0.65, 0.8];

/**
 * What the ball really gets. The swing is moved part of the way towards the
 * nearest shot that would have gone in, so a fair try is rewarded and a wild
 * one still misses.
 */
export function assisted(hole: Hole, from: Vec2, shot: number, power: number, yaw: number, t = 0): { power: number; yaw: number } {
  // Nearest first, so the search ends at the first one that goes in.
  const tries: { p: number; y: number; d: number }[] = [];
  for (let i = 0; i <= 24; i++) {
    for (let j = -12; j <= 12; j++) {
      const d = Math.hypot((i / 24 - power) * 2.2, (j * 2.5 - yaw) / 22);
      if (d < 1.3) tries.push({ p: i / 24, y: j * 2.5, d });
    }
  }
  tries.sort((a, b) => a.d - b.d);
  const until = performance.now() + BUDGET_MS;
  const best = tries.find((s) => performance.now() > until || play(hole, from, s.p, s.y, t).rest === 'sunk');
  if (!best || performance.now() > until) return { power, yaw };
  // All one's strength is no aim: less help for it.
  const k = FORGIVE[Math.min(shot, FORGIVE.length) - 1] * Math.min(1, (1.15 - power) / 0.4);
  return { power: power + (best.p - power) * k, yaw: yaw + (best.y - yaw) * k };
}
