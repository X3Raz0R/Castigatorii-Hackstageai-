/** Something to look at through the ring. */
import { HalfFloatType, PerspectiveCamera, WebGLRenderTarget } from 'three';
import type { Object3D, Scene, WebGLRenderer } from 'three';

/** Where the viewer stands, -1..1 on each axis. Every world answers with its own parallax. */
export interface Eye {
  x: number;
  y: number;
}

export interface World {
  scene: Scene;
  camera: PerspectiveCamera;
  /** Photographs are shown as they are; rendered worlds get film-like tone mapping. */
  toned: boolean;
  /** Linear light that spills on the ring's inner lip. */
  glow: [number, number, number];
  update(dt: number, t: number, eye: Eye): void;
  /** Extra passes (reflections) before the main one. */
  prepare?(renderer: WebGLRenderer): void;
  onImpact?(strength: number): void;
  /** What lands here makes no ripples and no splash. */
  still?: boolean;
}

/**
 * A camera that looks through a fixed square window, the way an eye does: move
 * it and the near things slide against the far ones while the frame stays put.
 * The window is `half` metres to each side, `distance` metres ahead of the eye.
 * Hang `rig` in the scene and turn it to aim.
 */
export class WindowCamera extends PerspectiveCamera {
  private readonly half: number;
  private readonly distance: number;

  constructor(rig: Object3D, half: number, distance: number, far = 400) {
    super(50, 1, distance * 0.35, far);
    this.half = half;
    this.distance = distance;
    rig.add(this);
    this.look(0, 0);
  }

  look(x: number, y: number): void {
    const k = this.near / this.distance;
    this.position.set(x, y, this.distance);
    this.projectionMatrix.makePerspective(
      (-this.half - x) * k,
      (this.half - x) * k,
      (this.half - y) * k,
      (-this.half - y) * k,
      this.near,
      this.far,
    );
    this.projectionMatrixInverse.copy(this.projectionMatrix).invert();
  }
}

export function target(size: number, samples: number): WebGLRenderTarget {
  return new WebGLRenderTarget(size, size, { type: HalfFloatType, samples });
}
