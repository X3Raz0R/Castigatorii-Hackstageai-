/** What the tracker tells the mirror about one camera picture. Coordinates are 0..1 in the square picture, y down, not mirrored. */

export interface Body {
  /** 33 pose landmarks: x, y, z, visibility. */
  pose: Float32Array;
  /** Mean brightness of the clothes, 0..1, so a black shirt and a white one take a print alike. */
  shirtLight: number;
  /** Seconds between the picture this was read from and the picture shown. */
  late: number;
}

export interface Face {
  x: number;
  y: number;
  /** Half the face's height. */
  size: number;
  /** The middle between the outer corners of the eyes, and half the way from one to the other. */
  eyeX: number;
  eyeY: number;
  eyeSpan: number;
  /** Radians, as seen in the unmirrored picture. */
  yaw: number;
  pitch: number;
  roll: number;
  /** 0..1 */
  mouth: number;
  blinkL: number;
  blinkR: number;
  smile: number;
  shirtLight: number;
  late: number;
}

/** One hand as the hand model reads it. */
export interface Palm {
  /** Mean of the wrist and the four knuckles. */
  x: number;
  y: number;
  /** From the wrist to the middle finger's knuckle. */
  size: number;
  /** The same way, wrist to knuckle, not scaled. */
  dx: number;
  dy: number;
}

export interface Seen {
  frame: ImageBitmap;
  /** RGBA: clothes, skin, hair, person. Always cut from this very picture. */
  mask: Uint8Array | null;
  maskSize: number;
  /** The newest known; the same array comes again when nothing newer was read since the last picture. */
  bodies: Body[];
  faces: Face[];
  /** Same rule as `bodies`; empty when the hand model is missing. */
  hands: Palm[];
  /** Seconds between the picture the hands were read from and this one. */
  handsLate: number;
  /** How long this picture took from camera to mirror. */
  ms: number;
}

/** Each job has its own worker, so a slow one never holds up the picture. */
export type Job = 'mask' | 'bodies' | 'faces' | 'hands';

export type Found =
  | { job: Job; ready: true }
  | { job: Job; error: string }
  /** The mask, then LIGHT x LIGHT grey pixels of the same picture in one channel. */
  | { job: 'mask'; t: number; mask: Uint8Array | null; light: Uint8Array }
  | { job: 'bodies'; t: number; bodies: Body[] }
  | { job: 'faces'; t: number; faces: Face[] }
  | { job: 'hands'; t: number; hands: Palm[] };

/** The people cut-out works at this size. */
export const MASK = 256;
export const LIGHT = 64;
