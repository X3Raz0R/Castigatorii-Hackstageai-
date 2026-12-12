/** Where a released round inset comes to rest. Pure, so it can be tested. */
export type Corner = 'tl' | 'tr' | 'bl' | 'br';

export interface Box {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/** A flick carries the inset this far ahead (seconds of its release velocity). */
const CARRY_S = 0.18;

export function cornerPoint(corner: Corner, box: Box): { x: number; y: number } {
  return {
    x: corner === 'tl' || corner === 'bl' ? box.minX : box.maxX,
    y: corner === 'tl' || corner === 'tr' ? box.minY : box.maxY,
  };
}

/** Nearest corner to where the finger was heading. Velocity in px/s. */
export function snapCorner(x: number, y: number, vx: number, vy: number, box: Box): Corner {
  const px = x + vx * CARRY_S;
  const py = y + vy * CARRY_S;
  const left = px < (box.minX + box.maxX) / 2;
  const top = py < (box.minY + box.maxY) / 2;
  return `${top ? 't' : 'b'}${left ? 'l' : 'r'}` as Corner;
}
