/** Heads and things that appear in a hand. Each is built around 0,0,0, one unit in radius or height, facing +z. */
import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  CanvasTexture,
  CapsuleGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Group,
  InstancedMesh,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NoColorSpace,
  Object3D,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import type { Material, Texture } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { painted, seeded } from '../worlds/kit.ts';
import { chest, custom, inkOn } from './campaigns.ts';
import type { HeadKind, ItemKind } from './campaigns.ts';
import type { Head } from './people.ts';

export interface HeadProp {
  root: Group;
  /** How much bigger than the real head it must be to hide it. */
  scale: number;
  act(head: Head, t: number): void;
}

const dark = new MeshStandardMaterial({ color: '#1a1014', roughness: 0.35 });
const white = new MeshStandardMaterial({ color: '#fffaf3', roughness: 0.25 });

/** Cartoon eyes and a mouth that do what the face under them does. */
function makeFace(lidColor: string): { group: Group; act: (h: Head) => void } {
  const group = new Group();
  const lid = new MeshStandardMaterial({ color: lidColor, roughness: 0.5 });
  const covers = [-1, 1].map((k) => {
    const eye = new Group();
    const ball = new Mesh(new SphereGeometry(0.2, 28, 20), white);
    ball.scale.set(1, 1.22, 0.55);
    const pupil = new Mesh(new SphereGeometry(0.105, 20, 16), dark);
    pupil.position.set(-k * 0.02, 0.01, 0.085);
    pupil.scale.set(1, 1.15, 0.5);
    const glint = new Mesh(new SphereGeometry(0.032, 10, 8), new MeshBasicMaterial({ color: '#ffffff' }));
    glint.position.set(0.035, 0.06, 0.14);
    const cover = new Mesh(new SphereGeometry(0.212, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2), lid);
    cover.scale.set(1, 1.24, 0.62);
    eye.add(ball, pupil, glint, cover);
    const a = k * 0.36;
    eye.position.set(Math.sin(a) * 0.97, 0.16, Math.cos(a) * 0.955);
    eye.rotation.y = a * 0.8;
    group.add(eye);
    return cover;
  });
  const curve = new CatmullRomCurve3(
    [-0.26, -0.14, 0, 0.14, 0.26].map((x) => new Vector3(x, (x * x - 0.0676) * 1.9, Math.sqrt(1 - x * x - 0.09) + 0.01)),
  );
  const smile = new Mesh(new TubeGeometry(curve, 24, 0.026, 10), dark);
  smile.position.y = -0.26;
  const mouth = new Mesh(new SphereGeometry(0.2, 28, 20), dark);
  mouth.position.set(0, -0.36, 0.915);
  mouth.rotation.x = 0.35;
  const tongue = new Mesh(new SphereGeometry(0.12, 20, 14), new MeshStandardMaterial({ color: '#ff5d7d', roughness: 0.5 }));
  tongue.position.set(0, -0.07, 0.15);
  tongue.scale.set(1, 0.6, 0.6);
  mouth.add(tongue);
  group.add(smile, mouth);
  return {
    group,
    act(h) {
      covers.forEach((cover, i) => {
        const shut = Math.max(0, Math.min(1, ((i ? h.blinkR : h.blinkL) - 0.25) / 0.4));
        cover.rotation.x = -0.75 + shut * 1.45;
      });
      const open = Math.max(0, Math.min(1, (h.mouth - 0.06) / 0.5));
      mouth.visible = open > 0.06;
      smile.visible = !mouth.visible;
      mouth.scale.set(0.95 + h.smile * 0.35 - open * 0.15, 0.2 + open * 1.05, 0.35);
      smile.scale.set(1 + h.smile * 0.35, 0.55 + h.smile * 0.8, 1);
    },
  };
}

/** Where the light of the scene comes from, in world space; the mirror keeps it true to the room. */
export const sunlight = new Vector3(-0.4, 0.6, 0.7).normalize();

const UP = new Vector3(0, 1, 0);

const NOISE3 = /* glsl */ `
  float h31(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float n3(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  float fbm3(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * n3(p); p = p * 2.07 + 11.3; a *= 0.5; } return s; }
`;

interface PlanetLook {
  colors: [string, string, string, string];
  ring: string | null;
  air: string;
  lid: string;
}

const PLANETS: PlanetLook[] = [
  { colors: ['#f7d3a0', '#d9803f', '#fff0d2', '#a84a22'], ring: '#f8dcb0', air: '#ffc98a', lid: '#d98a4c' },
  { colors: ['#ff7fbb', '#c93a86', '#ffc4e0', '#8c2170'], ring: null, air: '#ff9fe0', lid: '#d9508f' },
  { colors: ['#4aa8f5', '#1f5fc4', '#b9ecff', '#153a8c'], ring: '#d6f1ff', air: '#7fd1ff', lid: '#2a74cf' },
  { colors: ['#e8683c', '#a83a20', '#ffab6b', '#6e2016'], ring: null, air: '#ff9a5c', lid: '#a83a20' },
];

const RING_IN = 1.32;
const RING_OUT = 2.05;
const RING_GLSL = /* glsl */ `
  float ringDensity(float r) {
    float k = (r - ${RING_IN.toFixed(2)}) / ${(RING_OUT - RING_IN).toFixed(2)};
    if (k < 0.0 || k > 1.0) return 0.0;
    // Far too thin to draw: let the lines melt together.
    float d = 0.66 + 0.34 * sin(k * 47.0 + sin(k * 19.0) * 2.0) * smoothstep(0.05, 0.015, fwidth(k));
    d *= 1.0 - 0.9 * smoothstep(0.03, 0.0, abs(k - 0.62));
    return d * smoothstep(0.0, 0.05, k) * smoothstep(1.0, 0.9, k) * mix(0.95, 0.6, k);
  }
`;
const CLIP_VERTEX = `
  #include <begin_vertex>
  #include <project_vertex>
  #include <clipping_planes_vertex>`;

/** Clouds that drift, or ground with craters. The graphics card paints them, so they move and stay sharp at any size. */
function planet(slot: number): HeadProp {
  const look = PLANETS[slot % 4];
  const root = new Group();
  const ringTilt = new Euler(-1.2, 0.2, 0);
  const ringUp = new Vector3(0, 0, 1).applyEuler(ringTilt);
  const uniforms = {
    tones: { value: look.colors.map((c) => new Color(c)) },
    air: { value: new Color(look.air) },
    now: { value: 0 },
    seed: { value: slot * 7 },
    ringUp: { value: new Vector3() },
    sunAt: { value: new Vector3(0, 0, 1) },
  };
  const skin = new MeshPhysicalMaterial({ roughness: 0.6, clearcoat: 0.25, clearcoatRoughness: 0.45, envMapIntensity: 0.7 });
  skin.defines = { ...skin.defines, RINGED: look.ring ? 1 : 0 };
  skin.userData.own = true;
  skin.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vAt; uniform vec3 tones[4]; uniform vec3 air, ringUp, sunAt; uniform float now, seed;
        ${NOISE3} ${RING_GLSL}
        // x: height, y: how deep inside a crater.
        vec2 crater(vec3 p) {
          vec3 i = floor(p); float h = 0.0, deep = 0.0;
          for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
            vec3 c = i + vec3(x, y, z);
            float r = 0.14 + 0.4 * h31(c + 3.1) * h31(c + 8.7);
            vec3 o = c + 0.25 + 0.5 * vec3(h31(c), h31(c + 17.0), h31(c + 31.0));
            float d = length(p - o) / r;
            h += r * (0.4 * exp(-14.0 * (d - 1.0) * (d - 1.0)) - 0.8 * smoothstep(1.0, 0.5, d));
            deep = max(deep, smoothstep(1.0, 0.75, d));
          }
          return vec2(h, deep);
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `vec3 P = normalize(vAt);
        float relief = 0.0;
        vec3 tint;
        #if RINGED == 1
          float curl = fbm3(P * vec3(2.6, 7.0, 2.6) + vec3(seed + now * 0.03, 0.0, now * 0.02));
          float fine = fbm3(P * vec3(5.0, 26.0, 5.0) + vec3(now * 0.05, seed, 0.0) + curl * 2.2);
          float storm = length((P - normalize(vec3(0.62, -0.34, 0.7))) * vec3(1.0, 1.9, 1.0));
          float band = P.y * 4.6 + (curl - 0.5) * 1.25 + exp(-storm * 9.0) * 1.3 + seed;
          float k = n3(vec3(band * 1.35, 0.5, 2.0));
          tint = mix(tones[0], tones[1], smoothstep(0.3, 0.72, k));
          tint = mix(tint, tones[2], smoothstep(0.5, 0.85, n3(vec3(band * 2.3 + 9.0, 1.5, 4.0))) * 0.8);
          tint = mix(tint, tones[3], smoothstep(0.52, 0.8, fine) * 0.5 * smoothstep(0.35, 0.7, k));
          tint = mix(tint, tones[3], smoothstep(0.2, 0.1, storm) * 0.75);
          tint = mix(tint, tones[2], smoothstep(0.07, 0.0, abs(storm - 0.21)) * 0.5);
        #else
          float land = fbm3(P * 2.1 + seed);
          vec2 pit = crater(P * 2.3 + 0.3 * land + seed) + 0.5 * crater(P * 5.2 + 4.0);
          float grain = fbm3(P * 9.0 + seed);
          tint = mix(tones[1], tones[0], smoothstep(0.32, 0.6, land));
          tint = mix(tint, tones[2], smoothstep(0.55, 0.78, land + grain * 0.25 - 0.1));
          tint = mix(tint, tones[3], clamp(pit.y, 0.0, 1.0) * 0.42);
          tint *= 0.86 + grain * 0.3;
          relief = pit.x * 0.22 + grain * 0.03;
        #endif
        diffuseColor.rgb = tint;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec3 ax = dFdx(-vViewPosition), ay = dFdy(-vViewPosition);
          vec3 r1 = cross(ay, normal), r2 = cross(normal, ax);
          float det = dot(ax, r1);
          float unit = length(ax) / max(length(dFdx(vAt)), 1e-6);
          normal = normalize(abs(det) * normal - sign(det) * unit * (dFdx(relief) * r1 + dFdy(relief) * r2));
        }`,
      )
      .replace(
        '#include <opaque_fragment>',
        `#if RINGED == 1
          // The ring's shadow lies across the clouds.
          float down = dot(sunAt, ringUp);
          float along = -dot(P, ringUp) / (abs(down) < 0.05 ? 0.05 : down);
          if (along > 0.0) outgoingLight *= 1.0 - 0.5 * ringDensity(length(P + sunAt * along));
        #endif
        float rimAir = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 2.6);
        float day = smoothstep(-0.45, 0.7, dot(P, sunAt));
        outgoingLight *= mix(0.55, 1.06, day);
        outgoingLight = min(outgoingLight + air * rimAir * (0.1 + 0.7 * day), vec3(1.15));
        #include <opaque_fragment>`,
      );
  };
  const ball = new Mesh(new SphereGeometry(1, 72, 54), skin);
  const face = makeFace(look.lid);
  root.add(ball, face.group);
  const ringSun = { value: new Vector3() };
  let moon: Mesh | null = null;
  if (look.ring) {
    const ring = new Mesh(
      new RingGeometry(RING_IN, RING_OUT, 160, 1),
      new ShaderMaterial({
        transparent: true,
        side: DoubleSide,
        depthWrite: false,
        clipping: true,
        uniforms: { tint: { value: new Color(look.ring) }, sun: ringSun },
        vertexShader: `#include <clipping_planes_pars_vertex>
          varying vec3 at; void main() { at = position; ${CLIP_VERTEX}
          }`,
        fragmentShader: `#include <clipping_planes_pars_fragment>
          varying vec3 at; uniform vec3 tint, sun; ${RING_GLSL}
          void main() {
            #include <clipping_planes_fragment>
            float d = ringDensity(length(at));
            // The planet's own shadow on its ring.
            float b = dot(at, sun);
            float miss = sqrt(max(dot(at, at) - b * b, 0.0));
            float lit = b > 0.0 ? 1.0 : smoothstep(0.86, 1.08, miss);
            gl_FragColor = vec4(tint * mix(0.12, 0.95, lit) * (0.7 + 0.45 * d), d * mix(0.85, 1.0, d));
          }`,
      }),
    );
    ring.rotation.copy(ringTilt);
    root.add(ring);
  } else {
    moon = new Mesh(new SphereGeometry(0.15, 32, 24), new MeshStandardMaterial({ color: '#f3e6dc', roughness: 0.75 }));
    root.add(moon);
  }
  const unring = new Quaternion().setFromEuler(ringTilt).invert();
  const back = new Quaternion();
  const local = new Vector3();
  return {
    root,
    scale: 1.2,
    act(h, t) {
      ball.rotation.y = t * 0.16;
      uniforms.now.value = t;
      local.copy(sunlight).applyQuaternion(back.copy(root.quaternion).invert());
      ringSun.value.copy(local).applyQuaternion(unring);
      uniforms.sunAt.value.copy(local).applyAxisAngle(UP, -ball.rotation.y);
      uniforms.ringUp.value.copy(ringUp).applyAxisAngle(UP, -ball.rotation.y);
      // A small moon keeps going round, behind and in front.
      moon?.position.set(Math.cos(t * 0.9) * 1.42, 0.3 + Math.sin(t * 0.9 + 0.8) * 0.34, Math.sin(t * 0.9) * 1.42);
      face.act(h);
    },
  };
}

/** Crosses of light that flash on a mirror ball. */
function twinkles(tint: Color, now: { value: number }): Mesh {
  const mesh = new Mesh(
    new PlaneGeometry(2.9, 2.9),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: false,
      blending: AdditiveBlending,
      clipping: true,
      uniforms: { now, tint: { value: tint } },
      vertexShader: `#include <clipping_planes_pars_vertex>
        varying vec2 at; void main() { at = position.xy; ${CLIP_VERTEX}
        }`,
      fragmentShader: `#include <clipping_planes_pars_fragment>
        varying vec2 at; uniform float now; uniform vec3 tint;
        float h(float n) { return fract(sin(n * 91.7) * 43758.5); }
        void main() {
          #include <clipping_planes_fragment>
          vec3 c = vec3(0.0);
          for (int i = 0; i < 6; i++) {
            float n = float(i), beat = now * 0.8 + n * 0.37, k = floor(beat), f = fract(beat);
            float a = h(k * 7.1 + n) * 6.283, r = sqrt(h(k * 3.3 + n + 5.0)) * 0.92;
            vec2 d = abs(at - vec2(cos(a), sin(a)) * r);
            float on = sin(f * 3.1416);
            on *= on;
            float s = exp(-d.y * 75.0 - d.x * 11.0) + exp(-d.x * 75.0 - d.y * 8.0);
            c += (s * 1.1 + exp(-dot(d, d) * 700.0) * 1.8) * on * mix(vec3(1.0), tint, 0.4);
          }
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  mesh.position.z = 1.05;
  mesh.renderOrder = 6;
  return mesh;
}

const DISCO = ['#ff5fb8', '#5fc8ff', '#ffc94a', '#a67bff'];

function disco(slot: number): HeadProp {
  const root = new Group();
  const core = new Mesh(new SphereGeometry(0.97, 32, 24), new MeshStandardMaterial({ color: '#0d0912', roughness: 0.8 }));
  const rows = 24;
  const tiles: [number, number][] = [];
  for (let r = 0; r < rows; r++) {
    const lat = ((r + 0.5) / rows - 0.5) * Math.PI;
    const n = Math.max(4, Math.round(rows * 2 * Math.cos(lat)));
    for (let i = 0; i < n; i++) tiles.push([lat, (i / n) * Math.PI * 2]);
  }
  const size = (Math.PI / rows) * 0.94;
  const mesh = new InstancedMesh(new BoxGeometry(size, size, 0.03), new MeshStandardMaterial({ metalness: 1, roughness: 0.06, envMapIntensity: 1.5 }), tiles.length);
  // The mirror gives it a room full of lamps to reflect.
  mesh.userData.party = true;
  const o = new Object3D();
  const rnd = seeded(5 + slot);
  const tint = new Color(DISCO[slot % 4]);
  tiles.forEach(([lat, lon], i) => {
    o.position.set(Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon));
    o.lookAt(o.position.clone().multiplyScalar(2));
    o.rotateX((rnd() - 0.5) * 0.1);
    o.rotateY((rnd() - 0.5) * 0.1);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    mesh.setColorAt(i, new Color('#ffffff').lerp(tint, rnd() * 0.45));
  });
  const ball = new Group();
  ball.add(core, mesh);
  const glasses = new Group();
  const lens = new MeshPhysicalMaterial({ color: '#120812', roughness: 0.04, clearcoat: 1, envMapIntensity: 1.6 });
  const rim = new MeshPhysicalMaterial({ color: tint, roughness: 0.25, clearcoat: 1 });
  for (const k of [-1, 1]) {
    const g = new Group();
    const pane = new Mesh(new SphereGeometry(0.6, 32, 16, 0, Math.PI * 2, 0, 0.52), lens);
    pane.rotation.x = Math.PI / 2;
    pane.position.z = -0.5;
    const arm = new Mesh(new CapsuleGeometry(0.035, 0.5, 6, 12), rim);
    arm.rotation.x = Math.PI / 2;
    arm.position.set(k * 0.31, 0.06, -0.28);
    g.add(pane, new Mesh(new TorusGeometry(0.3, 0.055, 16, 56), rim), arm);
    g.position.set(k * 0.37, 0.14, 1.05);
    g.rotation.y = k * 0.28;
    glasses.add(g);
  }
  const bridge = new Mesh(new CapsuleGeometry(0.04, 0.1, 6, 12), rim);
  bridge.rotation.z = Math.PI / 2;
  bridge.position.set(0, 0.2, 1.12);
  glasses.add(bridge);
  const now = { value: 0 };
  const flash = twinkles(tint, now);
  root.add(ball, glasses, flash);
  return {
    root,
    scale: 1.18,
    act(_h, t) {
      ball.rotation.y = t * 0.55;
      now.value = t + slot * 3.7;
      // The crosses always face the viewer.
      flash.quaternion.copy(root.quaternion).invert();
    },
  };
}

type Turned = [number, number][];
const turned = (pts: Turned, m: Material, parts = 72): Mesh => new Mesh(new LatheGeometry(pts.map(([x, y]) => new Vector2(x, y)), parts), m);

/** Half the angle of the helmet's opening: your own face stays in it. */
const OPEN = 0.9;
/** The opening's radius, for a helmet of radius 1. */
export const HELMET_OPENING = Math.sin(OPEN);

function helmet(slot: number): HeadProp {
  const root = new Group();
  const color = ['#ff6a3d', '#3d7bff', '#ffb400', '#23b08a'][slot % 4];
  const shell = new MeshPhysicalMaterial({ color: '#f2efe9', roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08 });
  const trim = new MeshPhysicalMaterial({ color, roughness: 0.3, clearcoat: 0.8 });
  const rubber = new MeshStandardMaterial({ color: '#1b1718', roughness: 0.55 });
  const body = new Mesh(new SphereGeometry(1, 72, 48, 0, Math.PI * 2, OPEN, Math.PI - OPEN), shell);
  const r = HELMET_OPENING;
  const seal = new Mesh(new TorusGeometry(r - 0.005, 0.06, 18, 88), rubber);
  seal.position.z = Math.cos(OPEN) + 0.005;
  const frame = new Mesh(new TorusGeometry(r + 0.065, 0.055, 18, 88), trim);
  frame.position.z = Math.cos(OPEN) - 0.04;
  // Two stripes from the brow to the back of the head.
  for (const x of [-0.16, 0.16]) {
    const pts = Array.from({ length: 24 }, (_, i) => {
      const a = OPEN + 0.1 + (i / 23) * 1.2;
      const k = Math.sqrt(1 - x * x) + 0.002;
      return new Vector3(x, Math.sin(a) * k, Math.cos(a) * k);
    });
    root.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(pts), 48, 0.03, 10), trim));
  }
  const glass = new Mesh(
    new SphereGeometry(0.985, 64, 40, 0, Math.PI * 2, 0, OPEN),
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      clipping: true,
      vertexShader: `#include <clipping_planes_pars_vertex>
        varying vec3 n, v; void main() { ${CLIP_VERTEX}
        n = normalMatrix * normal; v = -mvPosition.xyz; }`,
      fragmentShader: `#include <clipping_planes_pars_fragment>
        varying vec3 n, v;
        float box(vec2 p, vec2 c, vec2 s) { vec2 d = abs(p - c) - s; return smoothstep(0.035, 0.0, max(d.x, d.y)); }
        void main() {
          #include <clipping_planes_fragment>
          vec3 N = normalize(n);
          float f = pow(1.0 - abs(dot(N, normalize(v))), 2.2);
          // A bent window, and a thin strip opposite to it.
          vec2 p = N.xy;
          vec2 q = vec2(atan(p.y, p.x), length(p));
          float win = box(q, vec2(2.25, 0.61), vec2(0.36, 0.055)) * smoothstep(0.0, 0.025, abs(q.x - 2.3));
          float low = box(q, vec2(-0.8, 0.68), vec2(0.5, 0.018)) * 0.6;
          float gold = smoothstep(-0.1, 0.8, p.y) * 0.22;
          float shine = clamp(win * 0.85 + low, 0.0, 0.9);
          vec3 c = mix(mix(vec3(0.9, 0.55, 0.25), vec3(1.0, 0.86, 0.7), f), vec3(1.0, 0.98, 0.94), shine);
          gl_FragColor = vec4(c, max(clamp(f * 0.75 + gold, 0.0, 0.8), shine));
        }`,
    }),
  );
  body.rotation.x = glass.rotation.x = Math.PI / 2;
  // Through the opening only the person shows, not the helmet's own far side or a neighbour.
  const hollow = new Mesh(new SphereGeometry(0.95, 48, 32, 0, Math.PI * 2, OPEN, Math.PI - OPEN), new MeshBasicMaterial({ colorWrite: false, side: BackSide }));
  hollow.rotation.x = Math.PI / 2;
  hollow.renderOrder = -5;
  const collar = new Group();
  collar.scale.set(0.84, 0.95, 0.84);
  root.add(hollow, collar);
  collar.add(
    turned([[0, -1.2], [0.8, -1.2], [0.84, -1.16], [0.84, -1.06], [0.8, -1.02], [0, -1.02]], shell),
    turned([[0.78, -1.02], [0.8, -0.99], [0.78, -0.93], [0.66, -0.9]], trim),
    turned([[0.7, -0.93], [0.66, -0.84], [0.5, -0.78]], rubber),
  );
  for (const k of [-1, 1]) {
    const ear = new Group();
    const dot = new Mesh(new CylinderGeometry(0.09, 0.09, 0.03, 32), shell);
    dot.position.y = 0.18;
    ear.add(turned([[0.29, -0.1], [0.29, 0.05], [0.26, 0.09], [0.2, 0.1], [0.19, 0.14], [0.16, 0.17], [0, 0.17]], trim, 48), dot);
    ear.rotation.z = -k * (Math.PI / 2);
    ear.position.set(k * 0.96, -0.04, -0.08);
    root.add(ear);
  }
  const aerial = new Mesh(new CylinderGeometry(0.014, 0.022, 0.62, 10), rubber);
  aerial.position.set(1.06, 0.36, -0.08);
  const lamp = new MeshBasicMaterial();
  const bulb = new Mesh(new SphereGeometry(0.055, 16, 12), lamp);
  bulb.position.set(1.06, 0.7, -0.08);
  root.add(body, frame, seal, glass, aerial, bulb);
  const bright = new Color('#ff6a45').multiplyScalar(2);
  const dull = new Color('#5b2418');
  return {
    root,
    scale: 1.26,
    act(_h, t) {
      // The collar rests on the shoulders, whatever the head does.
      collar.quaternion.copy(root.quaternion).invert();
      lamp.color.copy(Math.sin(t * 3 + slot) > 0.2 ? bright : dull);
    },
  };
}

/** An old television that shows your own face, live. */
function tv(slot: number, film: { value: Texture | null }): HeadProp {
  const root = new Group();
  const wood = new MeshPhysicalMaterial({ color: ['#ff7a45', '#3fb6a8', '#f2c14e', '#e0567f'][slot % 4], roughness: 0.35, clearcoat: 0.6 });
  const grey = new MeshStandardMaterial({ color: '#2a2527', roughness: 0.5 });
  const metal = new MeshStandardMaterial({ color: '#e9e2d8', metalness: 0.9, roughness: 0.25 });
  const bezel = new Mesh(new RoundedBoxGeometry(1.9, 1.72, 0.16, 8, 0.2), grey);
  bezel.position.set(-0.2, 0, 0.64);
  const glass = new PlaneGeometry(1.64, 1.46, 24, 24);
  const pos = glass.getAttribute('position');
  for (let i = 0; i < pos.count; i++) pos.setZ(i, 0.12 * (1 - (pos.getX(i) / 0.82) ** 2) * (1 - (pos.getY(i) / 0.73) ** 2));
  const uniforms = { film, crop: { value: new Vector3(0, 0, 0.3) }, now: { value: 0 } };
  const mat = new MeshBasicMaterial();
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vTv;').replace('#include <uv_vertex>', 'vTv = uv;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vTv; uniform sampler2D film; uniform vec3 crop; uniform float now;')
      .replace(
        '#include <map_fragment>',
        `vec2 q = (vTv - 0.5) * 2.0;
        float edge = smoothstep(1.0, 0.9, max(abs(q.x), abs(q.y)));
        vec2 at = crop.xy + q * vec2(1.12, 1.0) * crop.z;
        vec2 fuv = vec2(0.5 - at.x * 0.5, 0.5 - at.y * 0.5);
        fuv.x += step(0.985, fract(sin(floor(now * 9.0) * 91.7) * 437.5)) * 0.05 * sin(vTv.y * 40.0);
        vec3 c = vec3(texture2D(film, fuv + vec2(0.004, 0.0)).r, texture2D(film, fuv).g, texture2D(film, fuv - vec2(0.004, 0.0)).b);
        c *= 0.82 + 0.18 * sin(vTv.y * 420.0);
        c *= 0.9 + 0.16 * smoothstep(0.0, 0.08, abs(fract(vTv.y + now * 0.13) - 0.5));
        diffuseColor.rgb = c * 1.25 * edge + vec3(0.01, 0.015, 0.02) + 0.14 * smoothstep(0.5, 0.0, length(q - vec2(-0.55, 0.6)));`,
      );
  };
  const screen = new Mesh(glass, mat);
  screen.position.set(-0.2, 0, 0.725);
  const tag = new Mesh(
    new PlaneGeometry(0.62, 0.155),
    new MeshBasicMaterial({
      transparent: true,
      depthWrite: false,
      map: painted(512, 128, (g) => {
        g.fillStyle = '#e3263c';
        g.beginPath();
        g.roundRect(4, 4, 504, 120, 26);
        g.fill();
        g.fillStyle = '#ffffff';
        g.font = "800 72px 'Inter Variable', sans-serif";
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('ÎN DIRECT', 256, 68);
      }),
    }),
  );
  tag.position.set(-0.58, 0.5, 0.86);
  tag.renderOrder = 2;
  root.add(new Mesh(new RoundedBoxGeometry(2.5, 2.1, 1.3, 8, 0.28), wood), bezel, screen, tag);
  for (const y of [0.55, 0.12]) {
    const knob = new Mesh(new CylinderGeometry(0.13, 0.15, 0.14, 28), metal);
    knob.rotation.x = Math.PI / 2;
    knob.position.set(1.0, y, 0.7);
    root.add(knob);
  }
  for (let i = 0; i < 5; i++) {
    const slit = new Mesh(new CapsuleGeometry(0.018, 0.24, 4, 8), grey);
    slit.rotation.z = Math.PI / 2;
    slit.position.set(1.0, -0.28 - i * 0.1, 0.66);
    root.add(slit);
  }
  for (const k of [-1, 1]) {
    const rod = new Mesh(new CylinderGeometry(0.018, 0.024, 1.05, 8), metal);
    rod.position.set(k * 0.34, 1.48, 0);
    rod.rotation.z = -k * 0.55;
    const tip = new Mesh(new SphereGeometry(0.055, 14, 10), metal);
    tip.position.set(k * 0.61, 1.93, 0);
    root.add(rod, tip);
  }
  return {
    root,
    scale: 1.02,
    act(h, t) {
      uniforms.crop.value.set(h.x, h.y - h.r * 0.12, h.r * 1.02);
      uniforms.now.value = t + slot;
    },
  };
}

/** Lamps mirrored on an edge are so bright that the edge turns into steps: keep them near white. */
function tamed(root: Group): Group {
  root.traverse((o) => {
    const m = (o as Mesh).material;
    if (!(m instanceof MeshStandardMaterial) || m.userData.own) return;
    m.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = min(outgoingLight, vec3(1.2));\n#include <opaque_fragment>');
    };
  });
  return root;
}

function build(kind: HeadKind, slot: number, film: { value: Texture | null }): HeadProp | null {
  if (kind === 'planet') return planet(slot);
  if (kind === 'disco') return disco(slot);
  if (kind === 'helmet') return helmet(slot);
  if (kind === 'tv') return tv(slot, film);
  return null;
}

export function makeHead(kind: HeadKind, slot: number, film: { value: Texture | null }): HeadProp | null {
  const head = build(kind, slot, film);
  if (head) tamed(head.root);
  return head;
}

// ── things in the hand: about one unit tall, held a third of the way up ──

const CREAM = '#fff3dc';

function perfume(): Group {
  const root = new Group();
  // Thick clear glass that bends what is behind it.
  const glass = new MeshPhysicalMaterial({
    color: '#fff6ea',
    roughness: 0,
    transmission: 1,
    thickness: 0.16,
    ior: 1.5,
    attenuationColor: '#ffc98a',
    attenuationDistance: 0.9,
    envMapIntensity: 1.5,
  });
  const gold = new MeshPhysicalMaterial({ color: '#f2c279', metalness: 1, roughness: 0.16, envMapIntensity: 1.7 });
  const edge = Array.from({ length: 15 }, (_, i): [number, number] => {
    const a = (i / 14) * Math.PI;
    return [0.385 + Math.sin(a) * 0.06, -Math.cos(a) * 0.125];
  });
  const flask = turned([[0, -0.125], ...edge, [0, 0.125]], glass, 96);
  // The liquid stays level while the bottle leans.
  const level = { value: 0 };
  const juice = turned(
    [[0, -0.07], [0.33, -0.07], [0.352, -0.05], [0.36, 0], [0.352, 0.05], [0.33, 0.07], [0, 0.07]],
    new ShaderMaterial({
      side: DoubleSide,
      clipping: true,
      uniforms: { level },
      vertexShader: `#include <clipping_planes_pars_vertex>
        varying vec3 at; varying float up; uniform float level;
        void main() { ${CLIP_VERTEX}
          at = vec3(position.x, -position.z, position.y);
          up = (modelMatrix * vec4(position, 0.0)).y - level; }`,
      fragmentShader: `#include <clipping_planes_pars_fragment>
        varying vec3 at; varying float up;
        void main() {
          #include <clipping_planes_fragment>
          if (up > 0.0) discard;
          float r = length(at.xy) / 0.36;
          // Light falls in from the upper left and gathers at the lower right.
          float pool = smoothstep(0.8, 0.0, length(at.xy / 0.36 - vec2(0.36, -0.5)));
          vec3 c = mix(vec3(0.95, 0.3, 0.035), vec3(0.28, 0.05, 0.006), smoothstep(0.1, 1.0, r));
          c += vec3(1.0, 0.5, 0.1) * pool * 0.85;
          c += vec3(1.0, 0.6, 0.22) * smoothstep(0.9, 1.0, r) * smoothstep(0.2, 0.9, dot(at.xy / max(r, 0.01) / 0.36, vec2(0.5, -0.8))) * 0.7;
          if (!gl_FrontFacing) c = vec3(1.0, 0.62, 0.2);
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
    96,
  );
  juice.onBeforeRender = () => void (level.value = root.scale.y * 0.21);
  flask.rotation.x = juice.rotation.x = Math.PI / 2;
  const ring = new Mesh(new TorusGeometry(0.452, 0.03, 20, 96), gold);
  const neck = turned([[0.1, 0.43], [0.105, 0.46], [0.085, 0.475], [0.085, 0.53], [0.11, 0.54], [0.11, 0.56], [0, 0.56]], gold, 48);
  // The stopper is a planet with its ring.
  const ball = new Mesh(new SphereGeometry(0.125, 48, 36), new MeshPhysicalMaterial({ color: '#2a0d08', roughness: 0.12, clearcoat: 1, envMapIntensity: 1.6 }));
  const orbit = new Mesh(new TorusGeometry(0.195, 0.014, 12, 72), gold);
  ball.position.y = orbit.position.y = 0.665;
  orbit.rotation.set(Math.PI / 2 - 0.32, 0.22, 0);
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const map = new CanvasTexture(canvas);
  map.colorSpace = 'srgb';
  map.anisotropy = 8;
  const paint = (): void => {
    const g = canvas.getContext('2d')!;
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.clearRect(0, 0, 512, 256);
    g.shadowColor = 'rgba(60,14,0,.7)';
    g.shadowBlur = 14;
    chest(g, 'KEPRA', 128, 470, CREAM, 700, 130);
    map.needsUpdate = true;
  };
  paint();
  root.userData.paint = paint;
  const label = new Mesh(new PlaneGeometry(0.76, 0.38), new MeshBasicMaterial({ transparent: true, depthWrite: false, map }));
  label.position.set(0, 0.01, 0.135);
  label.renderOrder = 3;
  root.add(juice, flask, ring, neck, ball, orbit, label);
  root.userData.mouth = 0.52;
  return root;
}

/** Cold drops on metal, as a picture of slopes: each one bends the light like a small lens. */
function drops(): CanvasTexture {
  const [w, h] = [1024, 512];
  const t = painted(w, h, (g) => {
    const img = g.createImageData(w, h);
    const px = img.data;
    for (let i = 0; i < px.length; i += 4) px.set([128, 128, 255, 255], i);
    const rnd = seeded(11);
    for (let n = 0; n < 520; n++) {
      const r = 2.5 + rnd() ** 4 * 15;
      const cx = rnd() * w;
      const cy = rnd() * h;
      const long = r * (1 + rnd() * 0.35);
      for (let y = Math.floor(-long); y <= long; y++) {
        const py = Math.floor(cy + y);
        if (py < 0 || py >= h) continue;
        for (let x = Math.floor(-r); x <= r; x++) {
          const u = x / r;
          const v = y / long;
          const d = Math.hypot(u, v);
          if (d > 1) continue;
          const slope = (Math.sqrt(d) * 112);
          px.set([128 + u * slope, 128 - v * slope, 128 + Math.sqrt(1 - d * d * d * 0.76) * 127], (py * w + ((Math.floor(cx + x) + w) % w)) * 4);
        }
      }
    }
    g.putImageData(img, 0, 0);
  });
  t.colorSpace = NoColorSpace;
  return t;
}

function can(): Group {
  const root = new Group();
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 1280;
  const map = new CanvasTexture(canvas);
  map.colorSpace = 'srgb';
  map.anisotropy = 8;
  const paint = (own: boolean): void => {
    const g = canvas.getContext('2d')!;
    const ink = own ? inkOn(custom.color) : CREAM;
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.fillStyle = own ? custom.color : '#e8360a';
    g.fillRect(0, 0, 1024, 640);
    // The same label on both sides.
    for (const x of [0, 512]) {
      g.save();
      g.translate(x, 0);
      g.beginPath();
      g.rect(0, 0, 512, 640);
      g.clip();
      // Half a planet and its ring, cut by the can's edge.
      g.globalAlpha = own ? 0.14 : 1;
      g.fillStyle = own ? ink : '#7a1230';
      g.beginPath();
      g.arc(256, 740, 250, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = own ? 0.5 : 1;
      g.strokeStyle = own ? ink : '#ffb300';
      g.lineWidth = 14;
      g.beginPath();
      g.ellipse(256, 590, 300, 40, -0.12, 0, Math.PI * 2);
      g.stroke();
      g.globalAlpha = 1;
      if (own && custom.logo) {
        const { width, height } = custom.logo;
        const k = Math.min(250 / width, 300 / height);
        g.drawImage(custom.logo, 256 - (width * k) / 2, 270 - (height * k) / 2, width * k, height * k);
      } else {
        // The name runs up the can, as large as the can allows.
        g.translate(256, 275);
        g.rotate(-Math.PI / 2);
        g.translate(-256, 0);
        chest(g, own ? custom.name : 'orbita', 0, 480, ink, 900, 190);
      }
      g.restore();
    }
    map.needsUpdate = true;
  };
  paint(false);
  root.userData.paint = paint;
  const steel = new MeshPhysicalMaterial({ color: '#e4e2de', metalness: 1, roughness: 0.2, envMapIntensity: 1.5, side: DoubleSide });
  const wet = drops();
  const wall = new Mesh(
    new CylinderGeometry(0.27, 0.27, 0.84, 96, 1, true),
    new MeshPhysicalMaterial({
      map,
      metalness: 0.55,
      roughness: 0.3,
      normalMap: wet,
      normalScale: new Vector2(0.35, 0.35),
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      clearcoatNormalMap: wet,
      clearcoatNormalScale: new Vector2(0.9, 0.9),
      envMapIntensity: 1.5,
    }),
  );
  wall.rotation.y = -Math.PI / 2; // a label in front
  const lid = turned([[0.27, 0.42], [0.266, 0.44], [0.23, 0.495], [0.229, 0.512], [0.222, 0.518], [0.214, 0.512], [0.206, 0.49], [0.19, 0.487], [0, 0.49]], steel, 96);
  const foot = turned([[0, -0.46], [0.18, -0.47], [0.2, -0.49], [0.215, -0.485], [0.262, -0.44], [0.27, -0.42]], steel, 96);
  const tab = new Mesh(new TorusGeometry(0.055, 0.016, 10, 28), steel);
  tab.rotation.x = Math.PI / 2;
  tab.position.set(0, 0.512, 0.05);
  root.add(wall, lid, foot, tab);
  root.userData.mouth = 0.5;
  return root;
}

export function makeItem(kind: ItemKind): Group | null {
  return kind === 'perfume' ? tamed(perfume()) : kind === 'can' ? tamed(can()) : null;
}

/** What metal and glass reflect. A photographer's table: tall soft lights with dark in between. Or a dance floor full of lamps. */
export function studio(party: boolean): Scene {
  const scene = new Scene();
  scene.add(new Mesh(new SphereGeometry(10, 24, 16), new MeshBasicMaterial({ color: party ? '#241a30' : '#2b2727', side: BackSide })));
  const lamp = (color: string, power: number, w: number, h: number, lat: number, lon: number): void => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: DoubleSide }));
    m.position.set(Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)).multiplyScalar(8);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  if (party) {
    const rnd = seeded(21);
    for (let i = 0; i < 90; i++) {
      const s = 0.5 + rnd() ** 2 * 2;
      lamp(['#ffffff', '#ff4fb0', '#58c4ff', '#ffc24a', '#9a6bff', '#ffffff'][i % 6], 2 + rnd() * 9, s, s, Math.asin(rnd() * 2 - 1), rnd() * Math.PI * 2);
    }
    return scene;
  }
  lamp('#fff4e6', 9, 2.6, 9, 0.15, -1.05);
  lamp('#ffffff', 5.5, 1.1, 9, 0.1, 1.15);
  lamp('#fff8f0', 5, 8, 4, 1.25, 0);
  lamp('#ffd9b8', 1.3, 12, 4, -0.9, 0.3);
  lamp('#ffffff', 4, 2, 8, 0.1, Math.PI);
  return scene;
}
