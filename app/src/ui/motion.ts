/** The one spring used across the app (ARCHITECTURE.md → Motion). */
export const spring = { type: 'spring', stiffness: 380, damping: 32 } as const;

/** Slightly more damped: for large surfaces that should not overshoot (sheets closing, screens). */
export const springFirm = { type: 'spring', stiffness: 380, damping: 38 } as const;

/** Used instead of springs when the user asked for reduced motion. */
export const reducedTween = { type: 'tween', duration: 0.16, ease: 'linear' } as const;

export const PRESS_SCALE = 0.97;
