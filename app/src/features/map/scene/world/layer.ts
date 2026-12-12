/**
 * The one custom maplibre layer: draws the three.js world with the map's own
 * camera, in the map's own GL context, on top of the flat ground.
 */
import * as THREE from 'three';
import * as maplibregl from 'maplibre-gl';
import { NIBIRU_CENTER, UNIT_M } from '@/data';
import type { XY } from '../geometry';
import { buildWorld } from './world';
import type { World } from './world';

/** Route width on screen, in CSS pixels. */
const ROUTE_PX = 12;

export interface WorldLayer extends maplibregl.CustomLayerInterface {
  /** `grow` draws the line in from its start; off for small corrections while walking. */
  setRoute(path: XY[] | null, grow?: boolean): void;
  /** Where a point in the world (miniature units) was in the last frame, in CSS pixels. */
  project(x: number, y: number, z: number): { x: number; y: number };
  /** Draw only this many CSS pixels from the top-left corner (the slice), or everything. */
  setWindow(size: number | null): void;
  stats(): { triangles: number; calls: number; cpuMs: number };
}

export function worldLayer(): WorldLayer {
  let map: maplibregl.Map | null = null;
  let renderer: THREE.WebGLRenderer | null = null;
  let world: World | null = null;
  let corner: number | null = null;
  let pendingRoute: XY[] | null = null;
  let cpuMs = 0;
  /** CSS size, read once per frame: reading it per pin would force a layout each time. */
  let [wide, high] = [0, 0];
  const camera = new THREE.Camera();
  camera.matrixAutoUpdate = false;
  const origin = maplibregl.MercatorCoordinate.fromLngLat(NIBIRU_CENTER, 0);
  const s = origin.meterInMercatorCoordinateUnits() * UNIT_M;
  const toMercator = new THREE.Matrix4().makeTranslation(origin.x, origin.y, 0).scale(new THREE.Vector3(s, -s, s));
  const inverse = new THREE.Matrix4();
  const eye = new THREE.Vector4();
  const spot = new THREE.Vector4();
  const started = performance.now();
  const now = (): number => (performance.now() - started) / 1000 + 12;

  return {
    id: 'world',
    type: 'custom',
    renderingMode: '3d',

    onAdd(m, gl) {
      map = m;
      renderer = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl as WebGL2RenderingContext, antialias: true });
      renderer.autoClear = false;
      renderer.info.autoReset = false;
      world = buildWorld(() => m.triggerRepaint());
      if (import.meta.env.DEV) (window as unknown as { __world?: World }).__world = world;
      if (pendingRoute) world.setRoute(pendingRoute, now(), true);
    },

    onRemove() {
      world?.dispose();
      renderer?.dispose();
      world = null;
      renderer = null;
      map = null;
    },

    render(gl, args) {
      if (!renderer || !world || !map) return;
      const t0 = performance.now();
      const { drawingBufferWidth: w, drawingBufferHeight: h } = gl;
      ({ clientWidth: wide, clientHeight: high } = map.getCanvas());
      const P = camera.projectionMatrix.fromArray(args.defaultProjectionData.mainMatrix as unknown as number[]).multiply(toMercator);
      inverse.copy(P).invert();
      camera.projectionMatrixInverse.copy(inverse);
      eye.set(0, 0, 1, 0).applyMatrix4(inverse);
      world.uniforms.uEye.value.set(eye.x / eye.w, eye.y / eye.w, eye.z / eye.w);
      const e = P.elements;
      world.uniforms.uPx.value = (Math.hypot(e[0], e[4], e[8]) * w) / 2;
      world.setRouteWidth((ROUTE_PX * 40_075_016.686 * Math.cos((NIBIRU_CENTER[1] * Math.PI) / 180)) / (512 * 2 ** map.getZoom() * UNIT_M));
      const [p, b] = [(map.getPitch() * Math.PI) / 180, (map.getBearing() * Math.PI) / 180];
      world.uniforms.uRight.value.set(Math.cos(b), -Math.sin(b), 0);
      world.uniforms.uUp.value.set(Math.sin(b) * Math.cos(p), Math.cos(b) * Math.cos(p), Math.sin(p));
      world.uniforms.uBack.value.set(-Math.sin(b) * Math.sin(p), -Math.cos(b) * Math.sin(p), Math.cos(p));
      world.tick(now());

      renderer.resetState();
      renderer.setViewport(0, 0, w, h);
      if (corner !== null) {
        const px = Math.ceil((corner * w) / wide);
        renderer.setScissor(0, h - px, px, px);
        renderer.setScissorTest(true);
      } else {
        renderer.setScissorTest(false);
      }
      renderer.info.reset();
      renderer.render(world.scene, camera);
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      cpuMs = cpuMs * 0.9 + (performance.now() - t0) * 0.1;
    },

    setRoute(path, grow = true) {
      pendingRoute = path;
      world?.setRoute(path, now(), grow);
      map?.triggerRepaint();
    },
    project(x, y, z) {
      spot.set(x, y, z, 1).applyMatrix4(camera.projectionMatrix);
      const w = Math.max(1e-6, spot.w);
      return { x: ((spot.x / w + 1) / 2) * wide, y: ((1 - spot.y / w) / 2) * high };
    },
    setWindow(size) {
      corner = size;
    },
    stats() {
      const r = renderer?.info.render;
      return { triangles: r?.triangles ?? 0, calls: r?.calls ?? 0, cpuMs };
    },
  };
}
