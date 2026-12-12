/**
 * Is this motion a throw? Pure maths on accelerometer samples, no DOM.
 *
 * A throw is a hard push up (or up and forward) that gains real speed and then
 * stops dead, because nobody lets go of the phone. The stop is what tells it
 * from a shake, whose braking carries straight on into the opposite stroke.
 */

export interface Vec {
  x: number;
  y: number;
  z: number;
}

export interface MotionSample {
  /** Milliseconds, any origin. */
  t: number;
  /** Acceleration without gravity in m/s², device axes (x right, y to the top edge, z out of the screen). */
  linear: Vec;
  /** Unit vector pointing to the sky in device axes. */
  up: Vec;
}

export const FLICK = {
  /** m/s²: walking peaks at 3-6, lifting the phone at 4-6, a throw at 12-40. */
  push: 10,
  /** m/s gained by the push. Knocks on a table are hard but gain almost nothing. */
  gain: 0.95,
  /** m/s of gain that counts as the strongest throw. */
  hard: 3.2,
  /** A push longer than this is the phone being carried, not thrown. */
  pushMs: 480,
  /** The brake must take back at least this share of the push, and no more than a stop would. */
  stop: [0.35, 1.4],
  /** A wind-up may be this strong next to the push; more is the other half of a shake. */
  windUp: 0.6,
  /** Two throws are never closer than this. */
  restMs: 900,
} as const;

const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y + a.z * b.z;

function unit(v: Vec): Vec {
  const l = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / l, y: v.y / l, z: v.z / l };
}

/** Away from the person holding the phone, level with the ground: out of the back when upright, over the top edge when flat. */
function forward(up: Vec): Vec {
  const v = { x: 0, y: 1, z: -1 };
  const k = dot(v, up);
  return unit({ x: v.x - k * up.x, y: v.y - k * up.y, z: v.z - k * up.z });
}

/** A run of acceleration in one direction. */
interface Stroke {
  sign: number;
  /** Strongest m/s² and total m/s, both without sign. */
  peak: number;
  area: number;
  ms: number;
}

const STILL = 1.2;
const STILL_MS = 100;

/** Follows the strokes along one direction; gives the gain of a push that has just been stopped. */
function createStrokes(): (a: number, ms: number) => number | null {
  let strokes: Stroke[] = []; // wind-up, push, brake
  let still = 0;
  return (a, ms) => {
    const now = strokes.at(-1);
    const sign = a > STILL ? 1 : a < -STILL ? -1 : 0;
    if (sign === 0) still += ms;
    else still = 0;
    if (still > STILL_MS) strokes = [];
    else if (sign !== 0 && sign !== now?.sign) strokes = [...strokes.slice(-2), { sign, peak: 0, area: 0, ms: 0 }];
    const s = strokes.at(-1);
    if (!s) return null;
    s.peak = Math.max(s.peak, a * s.sign);
    s.area += Math.max(0, a * s.sign) * (ms / 1000);
    s.ms += ms;

    const push = strokes.at(-2);
    if (s.sign > 0 || !push) return null;
    const windUp = strokes.at(-3);
    const thrown = push.peak >= FLICK.push && push.area >= FLICK.gain && push.ms <= FLICK.pushMs;
    const shaken = windUp !== undefined && windUp.peak > push.peak * FLICK.windUp;
    const braked = -a < s.peak * 0.45 && s.area >= push.area * FLICK.stop[0];
    if (!thrown || shaken || !braked || s.area > push.area * FLICK.stop[1]) return null;
    strokes = [];
    return push.area;
  };
}

/** Feed samples in order; gives the throw's speed (0..1) on the sample that completes one. */
export function createFlickDetector(): (s: MotionSample) => number | null {
  const along = [createStrokes(), createStrokes()];
  let last = -1;
  let restUntil = 0;
  return (s) => {
    const ms = last < 0 ? 0 : Math.min(50, Math.max(0, s.t - last));
    last = s.t;
    const up = unit(s.up);
    const ahead = forward(up);
    const slant = unit({ x: up.x + ahead.x * 0.8, y: up.y + ahead.y * 0.8, z: up.z + ahead.z * 0.8 });
    const gain = Math.max(...[up, slant].map((dir, i) => along[i](dot(s.linear, dir), ms) ?? 0));
    if (gain === 0 || s.t < restUntil) return null;
    restUntil = s.t + FLICK.restMs;
    return Math.min(1, (gain - FLICK.gain) / (FLICK.hard - FLICK.gain));
  };
}

/**
 * Turns browser motion readings into samples. Some phones only report
 * acceleration with gravity in it: then gravity is followed slowly, and even
 * slower while the phone is being moved hard.
 * `sign` is 1 where a phone at rest reads +9.8 towards the sky (Android), -1 on iOS.
 */
export function createGravitySplitter(sign: 1 | -1): (t: number, withGravity: Vec, linear: Vec | null) => MotionSample {
  let g: Vec | null = null;
  let last = 0;
  return (t, raw, linear) => {
    if (linear) {
      const up = { x: (raw.x - linear.x) * sign, y: (raw.y - linear.y) * sign, z: (raw.z - linear.z) * sign };
      return { t, linear, up: unit(up) };
    }
    g ??= { ...raw };
    const moving = Math.hypot(raw.x - g.x, raw.y - g.y, raw.z - g.z) > 3;
    const k = 1 - Math.exp(-Math.max(0, t - last) / (moving ? 1500 : 350));
    last = t;
    g = { x: g.x + (raw.x - g.x) * k, y: g.y + (raw.y - g.y) * k, z: g.z + (raw.z - g.z) * k };
    return {
      t,
      linear: { x: raw.x - g.x, y: raw.y - g.y, z: raw.z - g.z },
      up: unit({ x: g.x * sign, y: g.y * sign, z: g.z * sign }),
    };
  };
}

/** Speed 0..1 of a finger swipe, from its upward velocity in px/s. Null when it was not a throw. */
export function swipeSpeed(velocityY: number, offsetY: number, height: number): number | null {
  const fast = velocityY < -420 && offsetY < -24;
  const far = offsetY < -height * 0.22 && velocityY < 120;
  if (!fast && !far) return null;
  return Math.min(1, Math.max(0.15, (-velocityY - 300) / 2600));
}
