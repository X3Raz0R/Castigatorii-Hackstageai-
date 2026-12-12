/** When a code seen by the camera may be on screen. Pure: the caller brings the clock. */

/** A dismissed code must be out of sight this long before it may come back. */
export const REARM_MS = 5000;
/** The phone is lowered to press the button: the card outlives the sight of its code. */
export const LINGER_MS = 10_000;
/** Two codes in view at once must not fight over the card. */
export const HOLD_MS = 1500;

export interface Watch {
  readonly shown: string | null;
  /** What this look at the picture found. Returns the code to show. */
  see(code: string | null, now: number): string | null;
  /** Closed or used: not again until it has left the view. */
  dismiss(now: number): void;
  /** The camera looked away (map, another screen) and is back. */
  resume(now: number): void;
}

export function createWatch(): Watch {
  let shown: string | null = null;
  let seen = 0;
  /** Dismissed codes, by when they were last in view. */
  const muted = new Map<string, number>();
  return {
    get shown() {
      return shown;
    },
    see(code, now) {
      for (const [c, at] of muted) if (now - at > REARM_MS) muted.delete(c);
      if (code && muted.has(code)) {
        muted.set(code, now);
        code = null;
      }
      if (code && (code === shown || !shown || now - seen > HOLD_MS)) {
        shown = code;
        seen = now;
      } else if (shown && now - seen > LINGER_MS) shown = null;
      return shown;
    },
    dismiss(now) {
      if (shown) muted.set(shown, now);
      shown = null;
    },
    resume(now) {
      shown = null;
      // Nobody was looking meanwhile, so nothing is known to have left the view.
      for (const c of muted.keys()) muted.set(c, now);
    },
  };
}
