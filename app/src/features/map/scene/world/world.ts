/**
 * Assembles the three.js side of the map: one scene in metres around
 * NIBIRU_CENTER (x east, y north, z up), about twenty draw calls.
 */
import * as THREE from 'three';
import { mix, mulberry32 } from '../geometry';
import type { XY } from '../geometry';
import { PLANETS, PORTALS, STAGES, WHEEL, scenePlan } from '../layout';
import type { PortalPlan } from '../layout';
import { BAKE_HALF, bakeLight } from './light';
import * as mat from './materials';
import { Mesher, rgb } from './mesher';
import type { V3 } from './mesher';
import { Bulbs, drawBuilding, drawFurniture, drawRides, drawStage, placer } from './models';
import type { Beam, LedQuad } from './models';
import { portalAtlas, portalCell } from './portalArt';

export interface World {
  scene: THREE.Scene;
  uniforms: mat.SceneUniforms;
  /** Advances everything that moves. Seconds. */
  tick(time: number): void;
  /** Draws (or clears) the walking route; metres. */
  setRoute(path: XY[] | null, time: number, grow: boolean): void;
  /** Width of the route in metres, so it stays constant on screen. */
  setRouteWidth(metres: number): void;
  dispose(): void;
}

const GONDOLAS = 16;
const WHEEL_SECONDS = 70;

function attribute(g: THREE.BufferGeometry, name: string, data: number[], size: number): void {
  g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(data), size));
}

function bulbGeometry(b: Bulbs): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  attribute(g, 'position', b.pos, 3);
  g.setAttribute('tint', new THREE.BufferAttribute(Uint8Array.from(b.tint), 4, true));
  return g;
}

/** A leafy low-poly blob on a short trunk, about 4 m tall at scale 1. */
function treeGeometry(tall: boolean): THREE.BufferGeometry {
  const m = new Mesher();
  const rand = mulberry32(tall ? 5 : 11);
  m.tube(0, 0, 0, 1.5, 0.34, 0.3, 3, '#6b4c38', 0, false);
  const blob = (cx: number, cy: number, cz: number, r: number, squash: number, small = false): void => {
    const ico = small ? new THREE.OctahedronGeometry(1, 0) : new THREE.IcosahedronGeometry(1, 0);
    const p = ico.getAttribute('position');
    // Shared corners must move together, so the jitter is a function of the corner itself.
    const at = (i: number): V3 => {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = r * (0.86 + 0.28 * Math.abs(Math.sin(x * 12.9 + y * 78.2 + z * 37.7 + cx)));
      return [cx + x * k, cy + y * k, cz + z * k * squash];
    };
    for (let i = 0; i < p.count; i += 3) m.tri(at(i), at(i + 1), at(i + 2), mix('#ffffff', '#b9c2a6', rand() * 0.8));
  };
  if (tall) {
    blob(0, 0, 3.4, 1.35, 1.9);
  } else {
    blob(0, 0, 2.7, 2.0, 0.82);
    blob(1.3, 0.5, 2.2, 1.45, 0.85, true);
  }
  return m.geometry();
}

function personGeometry(): THREE.BufferGeometry {
  const m = new Mesher();
  m.tube(0, 0, 0, 1.5, 0.34, 0.55, 5, '#ffffff');
  const o: V3[] = [[0.36, 0, 2], [0, 0.36, 2], [-0.36, 0, 2], [0, -0.36, 2]];
  for (let i = 0; i < 4; i++) {
    m.tri(o[i], o[(i + 1) % 4], [0, 0, 2.42], '#f0cdb0');
  }
  return m.geometry();
}

// ────────────────────────────── portals ──────────────────────────────

/** Ring with a rounded-square section, plus the disc it frames. */
function portalGeometry(portals: readonly PortalPlan[]): { ring: THREE.BufferGeometry; view: THREE.BufferGeometry } {
  const ring = new Mesher();
  const viewPos: number[] = [];
  const viewNor: number[] = [];
  const viewUv: number[] = [];
  const viewCell: number[] = [];
  const viewSide: number[] = [];
  const SEG = 48;
  const steel = rgb('#e6ddd4');
  // Section: superellipse around the rim, in (radial, axial) units of the ring radius.
  const section: { p: [number, number]; n: [number, number] }[] = [];
  const K = 10;
  for (let k = 0; k < K; k++) {
    const a = (k / K) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const e = 0.42;
    section.push({
      p: [0.885 + 0.115 * Math.sign(c) * Math.abs(c) ** e, 0.14 * Math.sign(s) * Math.abs(s) ** e],
      n: [Math.sign(c) * Math.abs(c) ** (2 - e), Math.sign(s) * Math.abs(s) ** (2 - e)],
    });
  }
  for (const p of portals) {
    const R = p.radius;
    const cz = R + 1.2;
    ring.at(p.x, p.y, 0, p.facing, () => {
      const at = (i: number, k: number): { p: V3; n: V3 } => {
        const a = (i / SEG) * Math.PI * 2;
        const s = section[k % K];
        const l = Math.hypot(s.n[0], s.n[1]) || 1;
        return {
          p: [Math.cos(a) * s.p[0] * R, s.p[1] * R, cz + Math.sin(a) * s.p[0] * R],
          n: [(Math.cos(a) * s.n[0]) / l, s.n[1] / l, (Math.sin(a) * s.n[0]) / l],
        };
      };
      for (let i = 0; i < SEG; i++) {
        for (let k = 0; k < K; k++) {
          const a = at(i, k), b = at(i + 1, k), c = at(i + 1, k + 1), d = at(i, k + 1);
          const g0 = i / SEG;
          const g1 = (i + 1) / SEG;
          ring.smooth([a.p, c.p, b.p], [a.n, c.n, b.n], [steel, steel, steel], (g0 + g1) / 2);
          ring.smooth([a.p, d.p, c.p], [a.n, d.n, c.n], [steel, steel, steel], (g0 + g1) / 2);
        }
      }
    });
    const put = placer(p.x, p.y, p.facing);
    const [nx0, ny0] = put(0, 1);
    const n: V3 = [nx0 - p.x, ny0 - p.y, 0];
    const [sx, sy] = put(-1, 0);
    const side: V3 = [sx - p.x, sy - p.y, 0];
    const cell = portalCell(p.id);
    const r = R * 0.8;
    const push = (lx: number, lz: number): void => {
      const [x, y] = put(lx * r, 0);
      viewPos.push(x, y, cz + lz * r);
      viewNor.push(...n);
      viewUv.push(0.5 - lx / 2, 0.5 + lz / 2);
      viewCell.push(...cell);
      viewSide.push(...side);
    };
    for (let i = 0; i < SEG; i++) {
      const a = (i / SEG) * Math.PI * 2;
      const b = ((i + 1) / SEG) * Math.PI * 2;
      push(0, 0);
      push(Math.cos(a), Math.sin(a));
      push(Math.cos(b), Math.sin(b));
    }
  }
  const view = new THREE.BufferGeometry();
  attribute(view, 'position', viewPos, 3);
  attribute(view, 'normal', viewNor, 3);
  attribute(view, 'uv', viewUv, 2);
  attribute(view, 'cell', viewCell, 2);
  attribute(view, 'side', viewSide, 3);
  return { ring: ring.geometry(), view };
}

// ─────────────────────────────── planets ─────────────────────────────

function drawPlanets(m: Mesher, bulbs: Bulbs): void {
  PLANETS.forEach((p, i) => {
    const [a, b, c] = p.colors.map(rgb);
    const lift = p.r * 0.16 + 0.8;
    const z = p.r + lift;
    const tilt = 0.35 + (i % 3) * 0.2;
    m.tube(p.x, p.y, 0, lift, p.r * 0.5, p.r * 0.34, 12, '#8a7362');
    m.sphere(p.x, p.y, z, p.r, p.r > 5 ? 24 : 16, p.r > 5 ? 16 : 11, (nx, ny, nz) => {
      // Cloud bands around a tilted axis, with a swirl and a few darker spots.
      const h = nz * Math.cos(tilt) + nx * Math.sin(tilt);
      const w = h * 7 + Math.sin(ny * 5 + i) * 0.5 + Math.sin(nx * 9 - ny * 4 + i * 2) * 0.28;
      const s = 0.5 + 0.5 * Math.sin(w + i);
      const spot = Math.max(0, Math.sin(nx * 5.1 + i) * Math.sin(ny * 6.3 + i * 3) * Math.sin(nz * 5.7)) * 1.3;
      const mixv = (u: number, v: number, k: number): number => u + (v - u) * k;
      const col = [0, 1, 2].map((k) => mixv(mixv(a[k], b[k], s), c[k], Math.min(1, spot + (s < 0.18 ? 0.5 : 0)))) as V3;
      return col;
    }, 0.16);
    if (p.ring) {
      const bands: [number, number, number][] = [[1.28, 1.5, 0.15], [1.54, 1.74, 0], [1.78, 1.86, 0.3]];
      const N = 40;
      const at = (θ: number, k: number): V3 => {
        const x = Math.cos(θ) * p.r * k;
        const y = Math.sin(θ) * p.r * k;
        return [p.x + x * Math.cos(tilt), p.y + y, z - x * Math.sin(tilt) * 0.9];
      };
      for (const [r0, r1, dark] of bands) {
        const color = mix(p.ring, '#3a2a22', dark);
        for (let k = 0; k < N; k++) {
          const t0 = (k / N) * Math.PI * 2;
          const t1 = ((k + 1) / N) * Math.PI * 2;
          m.quad(at(t0, r0), at(t0, r1), at(t1, r1), at(t1, r0), color, 0.3);
          m.quad(at(t1, r0), at(t1, r1), at(t0, r1), at(t0, r0), color, 0.3);
        }
      }
    }
    for (let k = 0; k < 8; k++) {
      const θ = (k / 8) * Math.PI * 2;
      bulbs.add(p.x + Math.cos(θ) * p.r * 0.72, p.y + Math.sin(θ) * p.r * 0.72, 0.5, '#ffc48c', 1);
    }
  });
}

// ──────────────────────────────── world ──────────────────────────────

export function buildWorld(): World {
  const plan = scenePlan();
  const baked = bakeLight();
  const uniforms = mat.sceneUniforms(baked.light);
  const scene = new THREE.Scene();
  scene.matrixWorldAutoUpdate = true;
  const add = <T extends THREE.Object3D>(o: T, order: number, parent: THREE.Object3D = scene): T => {
    o.renderOrder = order;
    o.frustumCulled = false;
    parent.add(o);
    return o;
  };

  // ── ground passes ──
  const square = new THREE.PlaneGeometry(BAKE_HALF * 2, BAKE_HALF * 2);
  add(new THREE.Mesh(square, mat.groundLight(uniforms, baked.ground)), 1);
  const fade = new THREE.RingGeometry(0.6, 7, 48, 1).scale(545, 360, 1).translate(110, -4, 0);
  add(new THREE.Mesh(fade, mat.groundFade(uniforms)), 2);
  const water = new THREE.PlaneGeometry(900, 1300).translate(320 + 450, 0, 0.05);
  add(new THREE.Mesh(water, mat.sea(uniforms)), 0);

  // ── everything that stands still, in one mesh ──
  const still = new Mesher();
  const bulbs = new Bulbs();
  const leds: LedQuad[] = [];
  const beams: Beam[] = [];
  for (const b of plan.buildings) drawBuilding(still, bulbs, b);
  for (const s of STAGES) drawStage(still, bulbs, leds, beams, s);
  drawRides(still, bulbs);
  drawFurniture(still, bulbs);
  drawPlanets(still, bulbs);

  const wires: number[] = [];
  for (const g of plan.garlands) {
    const len = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]);
    const n = Math.max(4, Math.round(len / 2.1));
    let previous: V3 | null = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const sag = Math.min(3, len * 0.12) * 4 * t * (1 - t);
      const at: V3 = [g.a[0] + (g.b[0] - g.a[0]) * t, g.a[1] + (g.b[1] - g.a[1]) * t, g.za + (g.zb - g.za) * t - sag];
      if (previous) wires.push(...previous, ...at);
      previous = at;
      if (i > 0 && i < n) bulbs.add(at[0], at[1], at[2] - 0.2, i % 5 === 0 ? '#ffdcae' : '#ffb765', 1.15);
    }
  }
  for (const p of plan.masts) {
    still.box(p.x, p.y, 0, 0.24, 0.24, p.h + 0.4, '#6b5546');
    bulbs.add(p.x, p.y, p.h + 0.7, '#ffd9a8', 1.5);
  }
  for (const p of plan.parasols) {
    const r = 3 * p.s;
    still.tube(p.x, p.y, 0, 3.2, 0.1, 0.1, 4, '#8a6448', 0, false);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const b = ((i + 1) / 8) * Math.PI * 2;
      still.tri([p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, 2.7], [p.x + Math.cos(b) * r, p.y + Math.sin(b) * r, 2.7], [p.x, p.y, 3.9], i % 2 ? p.color : mix(p.color, '#8a5a40', 0.25), 0.04);
    }
    for (const side of [-1, 1]) {
      still.box(p.x + 0.4, p.y + side * 1.5, 0, 3.6, 1.2, 0.55, '#e8dac6');
      still.box(p.x - 1.2, p.y + side * 1.5, 0.5, 0.8, 1.2, 0.6, '#e8dac6');
    }
  }
  for (const c of plan.camping) {
    still.at(c.x, c.y, 0, c.facing, () => {
      const [w, d, h] = [2.2, 2.8, 2.6];
      still.quad([-w, -d, 0], [0, -d, h], [0, d, h], [-w, d, 0], c.color, 0.06);
      still.quad([w, d, 0], [0, d, h], [0, -d, h], [w, -d, 0], mix(c.color, '#000000', 0.15), 0.06);
      still.tri([w, d, 0], [-w, d, 0], [0, d, h], '#ffb765', 0.5);
      still.tri([-w, -d, 0], [w, -d, 0], [0, -d, h], mix(c.color, '#000000', 0.3));
    });
  }
  for (const p of PORTALS) {
    const r = p.radius;
    still.tube(p.x, p.y, 0, 0.6, r * 0.86, r * 0.84, 28, '#8f8177');
    still.tube(p.x, p.y, 0.6, 1.5, r * 0.58, r * 0.54, 24, '#b3a598');
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      bulbs.add(p.x + Math.cos(a) * r * 0.8, p.y + Math.sin(a) * r * 0.8, 0.9, p.gate.light, 0.9);
    }
  }

  // ── Ferris wheel: legs stand still, the rest turns ──
  const wheel = new THREE.Group();
  wheel.position.set(WHEEL.x, WHEEL.y, WHEEL.hub);
  wheel.rotation.z = (-WHEEL.facing * Math.PI) / 180;
  add(wheel, 0);
  const R = WHEEL.radius;
  still.at(WHEEL.x, WHEEL.y, 0, WHEEL.facing, () => {
    for (const y of [-4.6, 4.6]) {
      for (const x of [-15, 15]) still.truss([x, y * 1.5, 0], [0, y, WHEEL.hub], 1.5, '#cbbcab');
      still.bar([-8.2, y * 1.28, WHEEL.hub * 0.45], [8.2, y * 1.28, WHEEL.hub * 0.45], 0.5, '#cbbcab');
    }
    still.bar([0, -5.4, WHEEL.hub], [0, 5.4, WHEEL.hub], 1.8, '#d9cbb9');
    still.box(0, 0, 0, 22, 15, 1.1, '#7a6455', 0, '#94796a');
    still.box(13, 0, 1.1, 4.4, 6, 3.6, '#c4583a', 0, '#efe0c8');
    still.quad([11.2, 3.05, 2], [14.8, 3.05, 2], [14.8, 3.05, 3.8], [11.2, 3.05, 3.8], WARM_WINDOW, 1);
  });
  const spin = new THREE.Group();
  wheel.add(spin);
  {
    const m = new Mesher();
    const b = new Bulbs();
    const at = (a: number, r: number, y: number): V3 => [Math.cos(a) * r, y, Math.sin(a) * r];
    const N = 48;
    for (const y of [-2.6, 2.6]) {
      for (let i = 0; i < N; i++) {
        const a0 = (i / N) * Math.PI * 2;
        const a1 = ((i + 1) / N) * Math.PI * 2;
        m.bar(at(a0, R, y), at(a1, R, y), 0.62, '#e6d7c4', 0.25);
        m.bar(at(a0, R * 0.86, y), at(a1, R * 0.86, y), 0.34, '#cbbcab', 0.2);
        if (i % 2 === 0) m.bar(at(a0, R, y), at(a1, R * 0.86, y), 0.24, '#b7a794', 0.15);
        b.add(...at(a0, R + 0.5, y), i % 2 ? '#ffb765' : '#fff0d8', 2);
      }
    }
    for (let i = 0; i < GONDOLAS; i++) {
      const a = (i / GONDOLAS) * Math.PI * 2;
      for (const y of [-2.6, 2.6]) m.bar(at(a, 1.4, y * 0.8), at(a, R, y), 0.26, '#d9cbb9', 0.18);
      m.bar(at(a, R, -2.6), at(a, R, 2.6), 0.3, '#d9cbb9', 0.2);
      for (let k = 1; k < 7; k++) b.add(...at(a, (k / 7) * R, 2.5), k % 2 ? '#ffc787' : '#ff9f76', 1.35);
    }
    for (let i = 0; i < 12; i++) b.add(...at((i / 12) * Math.PI * 2, 2.6, 4), '#fff0d8', 1.9);
    add(new THREE.Mesh(m.geometry(), mat.solid(uniforms)), 0, spin);
    add(new THREE.Points(bulbGeometry(b), mat.bulbs(uniforms)), 6, spin);
  }
  const cabin = new Mesher();
  cabin.box(0, 0, -3.6, 2.9, 2.7, 1.2, '#ffffff', 0.05);
  cabin.box(0, 0, -2.4, 2.5, 2.3, 1, '#ffd9a2', 0.95);
  cabin.box(0, 0, -1.4, 3, 2.8, 0.4, '#ffffff', 0.05);
  cabin.bar([0, 0, -1.2], [0, 0, 0], 0.25, '#e6d7c4');
  const cabins = add(new THREE.InstancedMesh(cabin.geometry(), mat.solid(uniforms), GONDOLAS), 0, wheel);
  const cabinColors = ['#c4583a', '#efe0c8', '#d99a3e', '#7d8f5c'];
  for (let i = 0; i < GONDOLAS; i++) cabins.setColorAt(i, new THREE.Color(...rgb(cabinColors[i % 4])));

  add(new THREE.Mesh(still.geometry(), mat.solid(uniforms)), 0);
  const wireGeo = new THREE.BufferGeometry();
  attribute(wireGeo, 'position', wires, 3);
  add(new THREE.LineSegments(wireGeo, new THREE.ShaderMaterial({
    vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'void main(){ gl_FragColor = vec4(0.46, 0.31, 0.19, 1.0); }',
  })), 0);

  // ── trees and people ──
  const M = new THREE.Matrix4();
  const Q = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 0, 1);
  const rand = mulberry32(99);
  const leaf = ['#5c6f3d', '#6f7f45', '#4b6040', '#7e8449', '#586a36', '#8a7f46'];
  for (const tall of [false, true]) {
    const list = plan.trees.filter((t) => t.tone > 0.84 === tall);
    const mesh = new THREE.InstancedMesh(treeGeometry(tall), mat.solid(uniforms, { SWAY: 1 }), list.length);
    list.forEach((t, i) => {
      M.compose(new THREE.Vector3(t.x, t.y, 0), Q.setFromAxisAngle(UP, t.tone * 50), new THREE.Vector3(t.s, t.s, t.s * (0.9 + rand() * 0.3)));
      mesh.setMatrixAt(i, M);
      const c = rgb(leaf[Math.floor(t.tone * 37) % leaf.length]);
      const k = 0.85 + rand() * 0.35;
      mesh.setColorAt(i, new THREE.Color(c[0] * k, c[1] * k, c[2] * k));
    });
    add(mesh, 0);
  }
  const clothes = ['#c97f5c', '#e6d7c4', '#8a5a4a', '#d99a3e', '#6f7f6a', '#b7a794', '#c97f86', '#54504e', '#efe0c8', '#7f9a96'];
  const crowd = new THREE.InstancedMesh(personGeometry(), mat.solid(uniforms, { DANCE: 1 }), plan.people.length);
  plan.people.forEach((p, i) => {
    const s = 0.95 + rand() * 0.3;
    M.compose(new THREE.Vector3(p.x, p.y, 0), Q.setFromAxisAngle(UP, (-p.facing * Math.PI) / 180), new THREE.Vector3(s, s, s));
    crowd.setMatrixAt(i, M);
    crowd.setColorAt(i, new THREE.Color(...rgb(clothes[Math.floor(rand() * clothes.length)])));
    // Some hold up a phone light.
    if (i < 620 && i % 14 === 0) bulbs.add(p.x, p.y, 3.2, '#fff0d8', 0.8);
  });
  add(crowd, 0);

  // ── portals ──
  const portal = portalGeometry(PORTALS);
  add(new THREE.Mesh(portal.ring, mat.metal(uniforms)), 0);
  const atlas = new THREE.CanvasTexture(portalAtlas());
  atlas.flipY = false;
  atlas.colorSpace = THREE.NoColorSpace;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.anisotropy = 2;
  add(new THREE.Mesh(portal.view, mat.portalView(uniforms, atlas)), 0);

  // ── screens and beams ──
  const ledGeo = new THREE.BufferGeometry();
  const ledPos: number[] = [];
  const ledUv: number[] = [];
  for (const q of leds) {
    const uv = [[q.u0, 0], [q.u1, 0], [q.u1, 1], [q.u0, 1]];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      ledPos.push(...q.p[i]);
      ledUv.push(...uv[i]);
    }
  }
  attribute(ledGeo, 'position', ledPos, 3);
  attribute(ledGeo, 'uv', ledUv, 2);
  add(new THREE.Mesh(ledGeo, mat.led(uniforms)), 0);

  const beamGeo = new THREE.BufferGeometry();
  const bp: number[] = [];
  const bt: number[] = [];
  const bv: number[] = [];
  const bu: number[] = [];
  for (const b of beams) {
    // Two crossed blades per beam read as a cone from every side.
    for (const a of [0, Math.PI / 2]) {
      const w = b.length * 0.085;
      const [dx, dy] = [Math.cos(a) * w, Math.sin(a) * w];
      const [x, y, z] = b.at;
      const quad: [number, number, number, number, number][] = [
        [x - dx * 0.06, y - dy * 0.06, z, 0, 0], [x + dx * 0.06, y + dy * 0.06, z, 1, 0],
        [x + dx, y + dy, z + b.length, 1, 1], [x - dx, y - dy, z + b.length, 0, 1],
      ];
      for (const i of [0, 1, 2, 0, 2, 3]) {
        bp.push(quad[i][0], quad[i][1], quad[i][2]);
        bu.push(quad[i][3], quad[i][4]);
        bt.push(...rgb(b.color), 1);
        bv.push(x, y, z, b.phase);
      }
    }
  }
  attribute(beamGeo, 'position', bp, 3);
  attribute(beamGeo, 'uv', bu, 2);
  attribute(beamGeo, 'tint', bt, 4);
  attribute(beamGeo, 'pivot', bv, 4);
  add(new THREE.Mesh(beamGeo, mat.beams(uniforms)), 7);

  add(new THREE.Points(bulbGeometry(bulbs), mat.bulbs(uniforms)), 6);

  // ── route ──
  const routeMat = mat.route(uniforms);
  const route = add(new THREE.Mesh(new THREE.BufferGeometry(), routeMat), 10);
  route.visible = false;
  let routeFrom = 0;

  return {
    scene,
    uniforms,
    tick(time) {
      uniforms.uTime.value = time;
      const angle = (time / WHEEL_SECONDS) * Math.PI * 2;
      spin.rotation.y = -angle;
      for (let i = 0; i < GONDOLAS; i++) {
        const a = (i / GONDOLAS) * Math.PI * 2 + angle;
        cabins.setMatrixAt(i, M.makeTranslation(Math.cos(a) * R, 0, Math.sin(a) * R));
      }
      cabins.instanceMatrix.needsUpdate = true;
      if (route.visible) routeMat.uniforms.uGrow.value = Math.min(1, 1 - (1 - Math.min(1, (time - routeFrom) / 0.9)) ** 3);
    },
    setRoute(path, time, grow) {
      route.geometry.dispose();
      route.visible = path !== null && path.length > 1;
      if (!path || path.length < 2) return;
      const { geometry, length } = routeGeometry(path);
      route.geometry = geometry;
      routeMat.uniforms.uLength.value = length;
      routeFrom = grow ? time : time - 10;
    },
    setRouteWidth(metres) {
      routeMat.uniforms.uWidth.value = metres;
    },
    dispose() {
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh || o instanceof THREE.Points || o instanceof THREE.LineSegments)) return;
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      });
      baked.light.dispose();
      baked.ground.dispose();
      atlas.dispose();
    },
  };
}

const WARM_WINDOW = '#ffc078';

/** Rounds the corners of a path, then lays a strip of quads along it with the distance walked. */
function routeGeometry(path: XY[]): { geometry: THREE.BufferGeometry; length: number } {
  let pts = path;
  for (let k = 0; k < 2; k++) {
    const out: XY[] = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      const cut = Math.min(0.25, 5 / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1));
      if (i > 0) out.push([a[0] + (b[0] - a[0]) * cut, a[1] + (b[1] - a[1]) * cut]);
      if (i < pts.length - 2) out.push([b[0] + (a[0] - b[0]) * cut, b[1] + (a[1] - b[1]) * cut]);
    }
    out.push(pts[pts.length - 1]);
    pts = out;
  }
  const pos: number[] = [];
  const along: number[] = [];
  const nrm: number[] = [];
  const index: number[] = [];
  let s = 0;
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    if (i > 0) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    for (const side of [-1, 1]) {
      pos.push(p[0], p[1], 0.4);
      along.push(s, side, 0);
      nrm.push(-(b[1] - a[1]) / l, (b[0] - a[0]) / l);
    }
    if (i > 0) {
      const k = i * 2;
      index.push(k - 2, k - 1, k, k - 1, k + 1, k);
    }
  });
  const geometry = new THREE.BufferGeometry();
  attribute(geometry, 'position', pos, 3);
  attribute(geometry, 'along', along, 3);
  attribute(geometry, 'nrm', nrm, 2);
  geometry.setIndex(index);
  return { geometry, length: s };
}
