/**
 * Assembles the three.js side of the map: one scene in miniature units around
 * NIBIRU_CENTER (x east, y north, z up), about twenty draw calls.
 */
import * as THREE from 'three';
import { mulberry32 } from '../geometry';
import type { XY } from '../geometry';
import { LEAN, PLANETS, PLINTH, PLINTH_FORWARD, PLINTH_STEPS, PORTALS, STAGES, STANDS, SUNK, WHEEL, groundZ, plinthSize, scenePlan } from '../layout';
import type { PortalPlan } from '../layout';
import { drawLandmarks, paintSigns } from './landmarks';
import type { Sign } from './landmarks';
import { BAKE_HALF, BAKE_X, BAKE_Y, bakeLight } from './light';
import * as mat from './materials';
import { Mesher, rgb } from './mesher';
import type { V3 } from './mesher';
import { Bulbs, drawStage, drawStand } from './models';
import type { Beam, Led } from './models';
import { portalAtlas, portalCell } from './portalArt';
import { PEOPLE_KINDS, TREE_KINDS, peopleAtlas, spriteGeometry, treeAtlas } from './sprites';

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

const GONDOLAS = 18;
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

// ────────────────────────────── portals ──────────────────────────────

/**
 * Thick steel ring with a warm light line inside its front edge, sunk a little
 * into its base and leaning back, plus the round view it frames.
 */
function portalGeometry(portals: readonly PortalPlan[], bulbs: Bulbs): { ring: THREE.BufferGeometry; view: THREE.BufferGeometry; glow: Mesher } {
  const ring = new Mesher();
  const glow = new Mesher();
  const view = { position: [] as number[], normal: [] as number[], uv: [] as number[], cell: [] as number[], side: [] as number[] };
  const SEG = 72;
  const [cosL, sinL] = [Math.cos(LEAN), Math.sin(LEAN)];
  // Section in (radial, axial) units of the radius: flat face, chamfered edges.
  const corner: [number, number][] = [[1, -0.2], [1, 0.12], [0.97, 0.16], [0.832, 0.16], [0.8, 0.12], [0.8, -0.2]];
  const faces = corner.map((p, k) => {
    const q = corner[(k + 1) % corner.length];
    const [dr, dy] = [q[0] - p[0], q[1] - p[1]];
    const l = Math.hypot(dr, dy);
    return { p, q, n: [dy / l, -dr / l] as [number, number] };
  });
  for (const p of portals) {
    const R = p.radius;
    const lift = R * (1 - SUNK);
    /** (across, forward, up from the ring's middle) in ring space → local frame, leaned back around the foot. */
    const lean = (x: number, y: number, z: number): V3 => [x, y * cosL - (z + lift) * sinL, PLINTH + (z + lift) * cosL + y * sinL];
    const turn = (n: V3): V3 => [n[0], n[1] * cosL - n[2] * sinL, n[2] * cosL + n[1] * sinL];
    const θ = (p.facing * Math.PI) / 180;
    const out = ([x, y, z]: V3): V3 => [p.x + x * Math.cos(θ) + y * Math.sin(θ), p.y - x * Math.sin(θ) + y * Math.cos(θ), z];
    ring.at(p.x, p.y, 0, p.facing, () => {
      for (let i = 0; i < SEG; i++) {
        const [a0, a1] = [(i / SEG) * Math.PI * 2, ((i + 1) / SEG) * Math.PI * 2];
        const at = (a: number, [r, y]: [number, number]): V3 => lean(Math.cos(a) * r * R, y * R, Math.sin(a) * r * R);
        const normal = (a: number, [nr, ny]: [number, number]): V3 => turn([Math.cos(a) * nr, ny, Math.sin(a) * nr]);
        for (const f of faces) {
          const [A, B, C, D] = [at(a0, f.p), at(a1, f.p), at(a1, f.q), at(a0, f.q)];
          const [n0, n1] = [normal(a0, f.n), normal(a1, f.n)];
          // Where on the ring this is, for the brushing: radius, then the angle as a direction.
          const tag = (a: number, [r, y]: [number, number]): V3 => [(r - 0.8) * 4 + (y + 0.2) * 0.4, Math.cos(a) / 2 + 0.5, Math.sin(a) / 2 + 0.5];
          const [tA, tB, tC, tD] = [tag(a0, f.p), tag(a1, f.p), tag(a1, f.q), tag(a0, f.q)];
          ring.smooth([A, C, B], [n0, n1, n1], [tA, tC, tB]);
          ring.smooth([A, D, C], [n0, n0, n1], [tA, tD, tC]);
        }
      }
    });
    glow.at(p.x, p.y, 0, p.facing, () => {
      for (let i = 0; i < SEG; i++) {
        const [a0, a1] = [(i / SEG) * Math.PI * 2, ((i + 1) / SEG) * Math.PI * 2];
        const at = (a: number, r: number, y: number): V3 => lean(Math.cos(a) * r * R, y * R, Math.sin(a) * r * R);
        glow.quad(at(a1, 0.846, 0.165), at(a0, 0.846, 0.165), at(a0, 0.796, 0.165), at(a1, 0.796, 0.165), '#ffe6b0', 1);
        // Its halo on the metal and on the view.
        if (i % 2 === 0) bulbs.add(...out(at(a0, 0.82, 0.2)), '#4a2c12', Math.max(4.7, R * 0.3));
        glow.quad(at(a1, 0.796, 0.165), at(a0, 0.796, 0.165), at(a0, 0.79, 0.02), at(a1, 0.79, 0.02), '#f0a04a', 1);
      }
      // Stepped base.
      for (let k = 0; k < PLINTH_STEPS; k++) {
        const [w, d] = plinthSize(k);
        const [z0, z1] = [(PLINTH / PLINTH_STEPS) * k, (PLINTH / PLINTH_STEPS) * (k + 1)];
        const rim = (i: number, z: number): V3 => [Math.cos((i / 64) * Math.PI * 2) * w * R, (Math.sin((i / 64) * Math.PI * 2) * d + PLINTH_FORWARD) * R, z];
        for (let i = 0; i < 64; i++) {
          glow.quad(rim(i, z0), rim(i + 1, z0), rim(i + 1, z1), rim(i, z1), '#6b5a4e');
          glow.tri([0, PLINTH_FORWARD * R, z1], rim(i, z1), rim(i + 1, z1), k === PLINTH_STEPS - 1 ? '#8d7f74' : '#82746a');
        }
      }
    });
    const dir = ([x, y, z]: V3): V3 => [x * Math.cos(θ) + y * Math.sin(θ), -x * Math.sin(θ) + y * Math.cos(θ), z];
    const n = dir(turn([0, 1, 0]));
    // Seen from the front, the ring's own right (+x) is on the left.
    const side = dir([-1, 0, 0]);
    const cell = portalCell(p.id);
    const push = (lx: number, lz: number): void => {
      view.position.push(...out(lean(lx * R * 0.81, 0, lz * R * 0.81)));
      view.normal.push(...n);
      view.uv.push(0.5 - lx / 2, 0.5 + lz / 2);
      view.cell.push(...cell);
      view.side.push(...side);
    };
    for (let i = 0; i < SEG; i++) {
      const [a, b] = [(i / SEG) * Math.PI * 2, ((i + 1) / SEG) * Math.PI * 2];
      push(0, 0);
      push(Math.cos(a), Math.sin(a));
      push(Math.cos(b), Math.sin(b));
    }
  }
  const g = new THREE.BufferGeometry();
  attribute(g, 'position', view.position, 3);
  attribute(g, 'normal', view.normal, 3);
  attribute(g, 'uv', view.uv, 2);
  attribute(g, 'cell', view.cell, 2);
  attribute(g, 'side', view.side, 3);
  return { ring: ring.geometry(), view: g, glow };
}

// ─────────────────────────────── planets ─────────────────────────────

function planetGeometry(bulbs: Bulbs): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const kind: number[] = [];
  for (const p of PLANETS) {
    const ball = new THREE.SphereGeometry(p.r, 36, 22).toNonIndexed();
    const [a, n] = [ball.getAttribute('position'), ball.getAttribute('normal')];
    for (let i = 0; i < a.count; i++) {
      // three's spheres stand on y; ours on z.
      pos.push(p.x + a.getX(i), p.y - a.getZ(i), p.r * 0.95 + a.getY(i));
      nor.push(n.getX(i), -n.getZ(i), n.getY(i));
      kind.push(p.kind);
    }
    for (const a of [1.1, 1.9, 2.7]) bulbs.add(p.x + Math.cos(a) * p.r * 0.62, p.y + Math.sin(a) * p.r * 0.62, 0.4, '#8a5514', 1 + p.r);
  }
  const g = new THREE.BufferGeometry();
  attribute(g, 'position', pos, 3);
  attribute(g, 'normal', nor, 3);
  attribute(g, 'kind', kind, 1);
  return g;
}

// ──────────────────────────────── world ──────────────────────────────

/** `onChange`: a picture arrived late and the scene should be drawn again. */
export function buildWorld(onChange: () => void): World {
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
  const square = new THREE.PlaneGeometry(BAKE_HALF * 2, BAKE_HALF * 2).translate(BAKE_X, BAKE_Y, 0);
  add(new THREE.Mesh(square, mat.groundLight(uniforms, baked.ground)), 1);
  const fade = new THREE.RingGeometry(mat.FADE_AT.r * 0.58, 2600, 48, 1).translate(mat.FADE_AT.x, mat.FADE_AT.y, 0);
  add(new THREE.Mesh(fade, mat.groundFade(uniforms)), 2);
  // A strip along the coast, from just inland out to sea.
  const water = new THREE.PlaneGeometry(400, 1100).translate(330, 0, 0.05).rotateZ(Math.atan2(0.724, 0.69) - Math.PI / 2);
  add(new THREE.Mesh(water, mat.sea(uniforms)), 0);

  // ── everything that stands still, in one mesh ──
  const still = new Mesher();
  const bulbs = new Bulbs();
  const leds: Led[] = [];
  const signs: Sign[] = [];
  const beams: Beam[] = [];
  for (const b of STANDS) drawStand(still, bulbs, b);
  for (const s of STAGES) drawStage(still, bulbs, leds, beams, s);

  const wires: number[] = [];
  drawLandmarks(still, bulbs, signs, wires, plan);
  for (const g of plan.garlands) {
    const len = Math.hypot(g.b[0] - g.a[0], g.b[1] - g.a[1]);
    const n = Math.max(4, Math.round(len / 1.05));
    let previous: V3 | null = null;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const sag = len * 0.11 * 4 * t * (1 - t);
      const at: V3 = [g.a[0] + (g.b[0] - g.a[0]) * t, g.a[1] + (g.b[1] - g.a[1]) * t, g.za + (g.zb - g.za) * t - sag];
      if (previous) wires.push(...previous, ...at);
      previous = at;
      if (i > 0 && i < n) bulbs.add(at[0], at[1], at[2] - 0.1, i % 5 === 0 ? '#ffd9a0' : '#ffb24d', 1.25);
    }
  }
  for (const p of plan.posts) {
    still.box(p.x, p.y, 0, 0.2, 0.2, p.h, '#4a3626');
    bulbs.add(p.x, p.y, p.h + 0.3, '#ffcf86', 2.2);
  }

  // ── Ferris wheel: legs stand still, the rest turns ──
  const wheel = new THREE.Group();
  wheel.position.set(WHEEL.x, WHEEL.y, WHEEL.hub);
  wheel.rotation.z = (-WHEEL.facing * Math.PI) / 180;
  add(wheel, 0);
  const R = WHEEL.radius;
  const IVORY = '#ffc56c';
  still.at(WHEEL.x, WHEEL.y, 0, WHEEL.facing, () => {
    for (const y of [-2, 2]) {
      for (const x of [-6.4, 6.4]) still.bar([x, y * 1.5, 0], [0, y, WHEEL.hub], 0.62, IVORY, 0.8);
      still.bar([-3.3, y * 1.25, WHEEL.hub * 0.48], [3.3, y * 1.25, WHEEL.hub * 0.48], 0.3, IVORY, 0.7);
    }
    still.bar([0, -2.6, WHEEL.hub], [0, 2.6, WHEEL.hub], 1, IVORY, 0.9);
    // Deck and its fence.
    still.box(0, 0, 0, 17, 9, 0.7, '#6a4a30', 0.05, '#b98552');
    for (const [x, y, w, d] of [[0, 4.5, 17, 0.2], [0, -4.5, 17, 0.2], [8.5, 0, 0.2, 9], [-8.5, 0, 0.2, 9]]) still.box(x, y, 0.7, w, d, 0.9, '#8a5c36', 0.1);
  });
  const spin = new THREE.Group();
  wheel.add(spin);
  {
    const m = new Mesher();
    const b = new Bulbs();
    const at = (a: number, r: number, y: number): V3 => [Math.cos(a) * r, y, Math.sin(a) * r];
    const N = 54;
    for (const y of [-1.1, 1.1]) {
      for (let i = 0; i < N; i++) {
        const [a0, a1] = [(i / N) * Math.PI * 2, ((i + 1) / N) * Math.PI * 2];
        m.bar(at(a0, R, y), at(a1, R, y), 0.3, IVORY, 0.9);
        m.bar(at(a0, R * 0.87, y), at(a1, R * 0.87, y), 0.2, IVORY, 0.75, 3);
        b.add(...at(a0, R + 0.1, y), i % 3 ? '#8fb8ff' : '#ffe6c0', 1.45);
      }
    }
    for (let i = 0; i < GONDOLAS; i++) {
      const a = (i / GONDOLAS) * Math.PI * 2;
      for (const y of [-1.1, 1.1]) m.bar(at(a, 0.8, y * 0.8), at(a, R, y), 0.2, IVORY, 0.85, 3);
      m.bar(at(a, R, -1.1), at(a, R, 1.1), 0.2, IVORY, 0.8, 3);
      for (let k = 1; k < 8; k++) b.add(...at(a, (k / 8) * R, 1.1), '#ffc060', 1);
    }
    b.add(0, 1.8, 0, '#fff0d0', 3);
    add(new THREE.Mesh(m.geometry(), mat.solid(uniforms)), 0, spin);
    add(new THREE.Points(bulbGeometry(b), mat.bulbs(uniforms)), 6, spin);
  }
  const cabin = new Mesher();
  cabin.box(0, 0, -1.7, 1.5, 1.4, 0.7, '#f4e2c4', 0.45);
  cabin.box(0, 0, -1, 1.2, 1.2, 0.5, '#ffd48c', 0.95);
  cabin.box(0, 0, -0.5, 1.6, 1.5, 0.22, '#f4e2c4', 0.45);
  const cabins = add(new THREE.InstancedMesh(cabin.geometry(), mat.solid(uniforms), GONDOLAS), 0, wheel);

  const portal = portalGeometry(PORTALS, bulbs);
  add(new THREE.Mesh(portal.glow.geometry(), mat.solid(uniforms)), 0);
  add(new THREE.Mesh(still.geometry(), mat.solid(uniforms)), 0);
  const wireGeo = new THREE.BufferGeometry();
  attribute(wireGeo, 'position', wires, 3);
  add(new THREE.LineSegments(wireGeo, new THREE.ShaderMaterial({
    vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'void main(){ gl_FragColor = vec4(0.46, 0.31, 0.19, 1.0); }',
  })), 0);

  // ── trees and people ──
  const M = new THREE.Matrix4();
  const rand = mulberry32(99);
  const leaf = ['#66722f', '#737a36', '#55662c', '#7f7f38', '#5f6c2c', '#8b8238'];
  const pictures = [treeAtlas(), peopleAtlas()];
  add(new THREE.Mesh(spriteGeometry(plan.trees.map((t) => {
    const c = rgb(leaf[Math.floor(t.tone * 37) % leaf.length]);
    const k = 0.85 + rand() * 0.3;
    return { x: t.x, y: t.y, size: t.s * 5.2, kind: Math.floor(t.tone * 97) % TREE_KINDS, color: [c[0] * k, c[1] * k, c[2] * k] as const, extra: Math.floor(t.tone * 53) % 2 };
  })), mat.trees(uniforms, pictures[0])), 0);
  const clothes = ['#c97f5c', '#e6d7c4', '#8a5a4a', '#d99a3e', '#6f7f6a', '#b7a794', '#a8655f', '#54504e', '#efe0c8', '#5f7a7c', '#3f3b40', '#f0e6d6'];
  add(new THREE.Mesh(spriteGeometry(plan.people.map((p, i) => {
    // Some in the crowd hold up a phone light.
    if (p.dances && i % 23 === 0) bulbs.add(p.x, p.y, 2.4, '#fff0d8', 0.5);
    return { x: p.x, y: p.y, size: 1.75 + rand() * 0.4, lift: groundZ(p.x, p.y), kind: p.dances ? Math.floor(rand() * PEOPLE_KINDS) : Math.floor(rand() * 4) * 2, color: rgb(clothes[Math.floor(rand() * clothes.length)]), extra: p.dances ? 1 : 0 };
  })), mat.people(uniforms, pictures[1])), 0);

  // ── portals and planets ──
  add(new THREE.Mesh(portal.ring, mat.metal(uniforms)), 0);
  const atlas = new THREE.CanvasTexture(portalAtlas(() => {
    atlas.needsUpdate = true;
    onChange();
  }));
  atlas.flipY = false;
  atlas.colorSpace = THREE.NoColorSpace;
  atlas.minFilter = THREE.LinearMipmapLinearFilter;
  atlas.anisotropy = 4;
  add(new THREE.Mesh(portal.view, mat.portalView(uniforms, atlas)), 0);
  add(new THREE.Mesh(planetGeometry(bulbs), mat.planets(uniforms)), 0);

  // ── screens and beams ──
  const ledGeo = new THREE.BufferGeometry();
  const ledPos: number[] = [];
  const ledUv: number[] = [];
  const ledHue: number[] = [];
  for (const q of leds) {
    for (let i = 1; i < q.p.length - 1; i++) {
      for (const k of [0, i, i + 1]) {
        ledPos.push(...q.p[k]);
        ledUv.push(...q.uv[k]);
        ledHue.push(q.hue);
      }
    }
  }
  attribute(ledGeo, 'position', ledPos, 3);
  attribute(ledGeo, 'uv', ledUv, 2);
  attribute(ledGeo, 'hue', ledHue, 1);
  add(new THREE.Mesh(ledGeo, mat.led(uniforms)), 0);

  const signGeo = new THREE.BufferGeometry();
  const signPos: number[] = [];
  const signUv: number[] = [];
  for (const q of signs) {
    const uv = [[0, q.row + 1], [1, q.row + 1], [1, q.row], [0, q.row]];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      signPos.push(...q.p[i]);
      signUv.push(...uv[i]);
    }
  }
  attribute(signGeo, 'position', signPos, 3);
  attribute(signGeo, 'uv', signUv, 2);
  const writing = new THREE.CanvasTexture(paintSigns());
  writing.flipY = false;
  writing.colorSpace = THREE.NoColorSpace;
  writing.anisotropy = 4;
  pictures.push(writing);
  add(new THREE.Mesh(signGeo, mat.signs(uniforms, writing)), 0);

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
      for (const t of pictures) t.dispose();
    },
  };
}

/** Rounds the corners of a path, then lays a strip of quads along it with the distance walked. */
function routeGeometry(path: XY[]): { geometry: THREE.BufferGeometry; length: number } {
  let pts = path;
  for (let k = 0; k < 2; k++) {
    const out: XY[] = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      const cut = Math.min(0.25, 3 / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1));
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
