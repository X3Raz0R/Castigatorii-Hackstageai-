/** How far down a tall photo the interesting part usually is: faces sit above the middle. */
const LOOK_AT = 0.4;

/**
 * Size and height of a photo that covers the round opening (radius 1) without
 * changing its shape. A wide photo is centred; a tall one is moved so the ring
 * shows its upper middle.
 */
export function fill(aspect: number): { w: number; h: number; y: number } {
  const w = 2 * Math.max(1, aspect);
  const h = w / aspect;
  const spare = h - 2;
  // Distance from the photo's top to the opening's top.
  const top = Math.min(spare, Math.max(0, LOOK_AT * h - 1));
  return { w, h, y: 1 + top - h / 2 };
}
