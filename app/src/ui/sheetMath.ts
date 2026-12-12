/**
 * Pure maths for the bottom sheet: detent resolution, release targeting,
 * rubber-banding. Kept free of DOM/React so it can be unit-tested.
 */

/** A resting height: px, a share of the viewport (`'40%'`), or the content's natural height. */
export type Detent = number | `${number}%` | 'auto';

/** Tallest a sheet may get: leaves the status bar and a sliver of context visible. */
export function maxSheetHeight(viewport: number): number {
  return Math.round(Math.min(viewport * 0.94, viewport - 40));
}

/** Detents as ascending, distinct px heights. `natural` is the measured content height for `'auto'`. */
export function resolveDetents(detents: readonly Detent[], viewport: number, natural: number): number[] {
  const cap = maxSheetHeight(viewport);
  const px = detents.map((d) => {
    let h: number;
    if (d === 'auto') h = natural;
    else if (typeof d === 'number') h = d;
    else h = (Number.parseFloat(d) / 100) * viewport;
    if (!Number.isFinite(h)) h = 0;
    return Math.max(0, Math.min(cap, Math.round(h)));
  });
  return Array.from(new Set(px)).sort((a, b) => a - b);
}

export interface Sample {
  /** ms */
  t: number;
  /** px */
  y: number;
}

/** Finger velocity in px/ms over the last 100 ms (positive = downwards). */
export function releaseVelocity(samples: readonly Sample[], now: number): number {
  const recent = samples.filter((s) => now - s.t <= 100);
  if (recent.length < 2) return 0;
  const a = recent[0];
  const b = recent[recent.length - 1];
  const dt = b.t - a.t;
  return dt > 0 ? (b.y - a.y) / dt : 0;
}

/** How far ahead (ms) a release is projected: a flick travels further than a slow drag. */
const PROJECTION_MS = 220;

export const CLOSE = -1;

/**
 * Where a released sheet should settle.
 * `stops[i]` is the panel's y offset at detent i (0 = tallest), `closedY` the off-screen offset.
 * Returns a detent index, or `CLOSE`.
 */
export function pickStop(opts: {
  y: number;
  velocity: number;
  stops: readonly number[];
  closedY: number;
  dismissible: boolean;
}): number {
  const { y, velocity, stops, closedY, dismissible } = opts;
  const projected = y + velocity * PROJECTION_MS;

  let best = 0;
  let bestDist = Number.POSITIVE_INFINITY;
  stops.forEach((s, i) => {
    const d = Math.abs(s - projected);
    if (d < bestDist) {
      best = i;
      bestDist = d;
    }
  });

  if (dismissible && stops.length) {
    const lowest = Math.max(...stops);
    if (projected > lowest && Math.abs(closedY - projected) < projected - lowest) return CLOSE;
    // A decisive downward flick from the smallest detent closes even if it was short.
    if (velocity > 0.9 && y > lowest + 12) return CLOSE;
  }
  return best;
}

/** Diminishing-returns overscroll: never exceeds `limit` px however far the finger goes. */
export function rubber(distance: number, limit = 28): number {
  if (distance <= 0) return 0;
  return limit * (1 - 1 / ((distance * 0.55) / limit + 1));
}
