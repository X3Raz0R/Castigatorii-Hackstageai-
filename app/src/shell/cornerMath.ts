/** Numbers of the corner transition, kept apart so they can be tested. */

/** Same as --corner in tokens.css. */
export const CORNER_PX = 109;
/** Share of the screen diagonal past which a release opens the circle. */
export const OPEN_AT = 0.38;
/** px per ms along the pull that counts as a flick. */
export const FLICK = 0.55;

export interface PullSample {
  t: number;
  /** Distance of the finger from the corner. */
  d: number;
}

/** One to one outwards; pushed back into its corner the circle resists. */
export function pulledRadius(r0: number, pulled: number): number {
  const r = r0 + pulled;
  return r >= CORNER_PX ? r : CORNER_PX - (CORNER_PX - r) * 0.22;
}

/** Outward speed over the last ~90 ms, px/ms. A finger that rested before lifting has none. */
export function flickSpeed(samples: readonly PullSample[], now: number): number {
  const recent = samples.filter((s) => now - s.t < 90);
  if (recent.length < 2) return 0;
  const a = recent[0];
  const b = recent[recent.length - 1];
  return b.t > a.t ? (b.d - a.d) / (b.t - a.t) : 0;
}

export function shouldOpen(r: number, speed: number, diagonal: number): boolean {
  if (speed < -FLICK) return false;
  return speed > FLICK || r > diagonal * OPEN_AT;
}
