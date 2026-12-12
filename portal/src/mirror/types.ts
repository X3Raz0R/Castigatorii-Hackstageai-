/** What the tracker tells the mirror about one camera picture. Coordinates are 0..1 in the square picture, y down, not mirrored. */

export interface Body {
  /** 33 pose landmarks: x, y, z, visibility. */
  pose: Float32Array;
  /** Mean brightness of the clothes, 0..1, so a black shirt and a white one take a print alike. */
  shirtLight: number;
}

export interface Face {
  x: number;
  y: number;
  /** Half the face's height. */
  size: number;
  /** Radians, as seen in the unmirrored picture. */
  yaw: number;
  pitch: number;
  roll: number;
  /** 0..1 */
  mouth: number;
  blinkL: number;
  blinkR: number;
  smile: number;
}

export interface Seen {
  frame: ImageBitmap;
  /** RGBA: clothes, skin, hair, person. */
  mask: Uint8Array | null;
  maskSize: number;
  bodies: Body[];
  faces: Face[];
  ms: number;
}
