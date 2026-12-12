/** Where the square of a Double lies: 0..1 of the room it can move in, from the top left. */
import type { Shot } from '@shared/v2';

export type Place = NonNullable<Shot['insetAt']>;

export const TOP_LEFT: Place = { x: 0, y: 0 };

const share = (at: number, room: number): number => (room > 0 ? Math.min(1, Math.max(0, at / room)) : 0);

/** From pixels; always inside, and 0 where there is no room to move. */
export function placeOf(x: number, y: number, room: { w: number; h: number }): Place {
  return { x: share(x, room.w), y: share(y, room.h) };
}
