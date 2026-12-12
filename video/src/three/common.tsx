import { useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { cancelRender, continueRender, delayRender, staticFile } from 'remotion';
import { PerspectiveCamera, SRGBColorSpace, TextureLoader, Vector3 } from 'three';
import type { Texture } from 'three';

export type V3 = [number, number, number];

export interface CamSpec {
  pos: V3;
  look: V3;
  fov: number;
  near?: number;
  /** Shifts the picture right by this many px, so the subject sits in the right column. */
  shiftX?: number;
}

export function applyCam(cam: PerspectiveCamera, c: CamSpec, w: number, h: number): void {
  cam.fov = c.fov;
  cam.aspect = w / h;
  cam.near = c.near ?? 0.05;
  cam.far = c.near && c.near > 1 ? 2600 : 400;
  cam.position.set(...c.pos);
  cam.up.set(0, 1, 0);
  cam.lookAt(...c.look);
  if (c.shiftX) cam.setViewOffset(w, h, -c.shiftX, 0, w, h);
  else cam.clearViewOffset();
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld();
}

/** Puts the scene camera exactly where `spec` says, every frame. */
export function Cam({ spec }: { spec: CamSpec }) {
  const { camera, size } = useThree();
  applyCam(camera as PerspectiveCamera, spec, size.width, size.height);
  return null;
}

/** World point → pixels, for DOM labels drawn over the canvas. */
export function projector(spec: CamSpec, w: number, h: number): (p: V3) => { x: number; y: number; depth: number } {
  const cam = new PerspectiveCamera();
  applyCam(cam, spec, w, h);
  return (p) => {
    const v = new Vector3(...p);
    const depth = v.distanceTo(cam.position);
    v.project(cam);
    return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, depth };
  };
}

/**
 * Every texture any 3D scene uses. They load once, before the first scene mounts: a texture
 * that arrives after a scene's frame was drawn would leave that frame without it.
 */
const FILES = [
  'photos/tokyo.jpg',
  'photos/planet.jpg',
  'photos/friends.jpg',
  ...[1, 2, 3, 4, 5, 6].map((n) => `photos/person-${n}.png`),
] as const;

const cache = new Map<string, Texture>();

export function texture(file: string): Texture {
  const t = cache.get(file);
  if (!t) throw new Error(`Texture ${file} is not in FILES (three/common.tsx)`);
  return t;
}

/** Renders children only once all textures are ready. */
export function WithTextures({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(cache.size === FILES.length);
  useEffect(() => {
    if (ready) return;
    const handle = delayRender('textures');
    const loader = new TextureLoader();
    Promise.all(
      FILES.map(async (f) => {
        const t = await loader.loadAsync(staticFile(f));
        t.colorSpace = SRGBColorSpace;
        t.anisotropy = 8;
        cache.set(f, t);
      }),
    )
      .then(() => {
        setReady(true);
        requestAnimationFrame(() => requestAnimationFrame(() => continueRender(handle)));
      })
      .catch((err: unknown) => cancelRender(err));
  }, [ready]);
  return ready ? <>{children}</> : null;
}
