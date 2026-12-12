/**
 * The phone as a golf club. Pure maths over the motion sensor, so it can be tested:
 * one sample in, live aim and speed out, and the hit when there was one.
 */

export interface SwingSample {
  /** ms */
  t: number;
  /** Turning speed round the phone's own axes, degrees per second. */
  rx: number;
  ry: number;
  rz: number;
  /** Any vector that points up, in the phone's axes. */
  up: { x: number; y: number; z: number };
}

export interface SwingRead {
  /** Where the club points, degrees, positive to the right. Still while swinging. */
  yaw: number;
  /** Live speed as power, 0..1. */
  speed: number;
  hit: { power: number; yaw: number } | null;
}

/** Degrees per second. */
const STROKE = 150;
const HARD = 900;
/** A first stroke this fast is the hit itself, not a wind-up. */
const SURE = 520;
/** Below this the hand is aiming, not hitting. */
const AIMING = 70;
/** After one slow stroke, how long to wait for the real one coming back, ms. */
const RETURN_MS = 900;
/** A stroke that nothing follows counts from here up; slower ones are the arm being lowered. */
const LONE = 320;

export const powerOf = (dps: number): number => Math.min(1, Math.max(0.04, (dps - STROKE) / (HARD - STROKE)));

/** Starts at the moment the button is pressed: that direction is straight ahead. */
export function createSwing(): (s: SwingSample) => SwingRead {
  let last = 0;
  let turned = 0;
  let aim = 0;
  let quiet = 0;
  let peak = 0;
  let axis = { x: 0, y: 0, z: 0 };
  let windUp: { peak: number; axis: typeof axis; at: number } | null = null;
  let done = false;

  return (s) => {
    const dt = last ? Math.min(0.1, (s.t - last) / 1000) : 0;
    last = s.t;
    const v = Math.hypot(s.rx, s.ry, s.rz);
    const g = Math.hypot(s.up.x, s.up.y, s.up.z) || 1;
    // Turning round the vertical, whichever way the phone is held. Left is positive there.
    turned -= ((s.rx * s.up.x + s.ry * s.up.y + s.rz * s.up.z) / g) * dt;
    quiet = v < AIMING ? quiet + dt : 0;
    if (!windUp && peak === 0 && v < AIMING) aim = turned;
    const read = (power: number | null): SwingRead => {
      if (power !== null) done = true;
      return { yaw: aim, speed: v < STROKE ? 0 : powerOf(v), hit: power === null ? null : { power, yaw: aim } };
    };
    if (done) return read(null);

    if (v > STROKE && v > peak) {
      peak = v;
      axis = { x: s.rx / v, y: s.ry / v, z: s.rz / v };
    }
    // A stroke ends when it has lost half its speed, or turned back on itself.
    const along = s.rx * axis.x + s.ry * axis.y + s.rz * axis.z;
    if (peak > 0 && along < peak * 0.5) {
      const ended = { peak, axis, at: s.t };
      peak = 0;
      const back = windUp !== null && ended.axis.x * windUp.axis.x + ended.axis.y * windUp.axis.y + ended.axis.z * windUp.axis.z < 0;
      if (ended.peak >= SURE || back) return read(powerOf(ended.peak));
      if (!windUp || ended.peak > windUp.peak) windUp = ended;
    }
    if (windUp && peak === 0 && s.t - windUp.at > RETURN_MS) {
      if (windUp.peak >= LONE) return read(powerOf(windUp.peak));
      windUp = null;
    }
    return read(null);
  };
}

/** Pulling the ball back with a finger, like a sling. Null when barely touched. */
export function slingshot(dx: number, dy: number, reach: number): { power: number; yaw: number } | null {
  const far = Math.hypot(dx, dy);
  if (far < 18 || dy < 4) return null;
  const yaw = (Math.atan2(-dx, dy) * 180) / Math.PI;
  return { power: Math.min(1, Math.max(0.04, (far - 18) / (reach - 18))), yaw: Math.max(-70, Math.min(70, yaw)) };
}
