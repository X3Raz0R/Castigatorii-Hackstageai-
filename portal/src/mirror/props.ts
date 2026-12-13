/** Heads and things that appear in a hand. Each is built around 0,0,0, one unit in radius or height, facing +z. */
import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  CanvasTexture,
  CapsuleGeometry,
  CatmullRomCurve3,
  Color,
  CustomBlending,
  CylinderGeometry,
  DataTexture,
  DoubleSide,
  Euler,
  ExtrudeGeometry,
  Group,
  InstancedMesh,
  LatheGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  OneFactor,
  OneMinusSrcAlphaFactor,
  Path,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  RGBAFormat,
  RingGeometry,
  Scene,
  ShaderMaterial,
  Shape,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import type { Material, Texture } from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { painted, seeded } from '../worlds/kit.ts';
import { chest, custom, inkOn, mark } from './campaigns.ts';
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

const CREAM = '#efe4cf';

/** Made the first time somebody needs it, then shared by every hand. */
function once<T>(make: () => T): () => T {
  let made: T | undefined;
  return () => (made ??= make());
}

/** Adds our own lines to a standard material. Lamps on its edges stay near white, as `tamed` does for the rest. */
function reworked(m: MeshStandardMaterial, vertex: Record<string, string>, fragment: Record<string, string>, uniforms: Record<string, { value: unknown }> = {}): void {
  m.userData.own = true;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    for (const [k, v] of Object.entries(vertex)) s.vertexShader = s.vertexShader.replace(k, v);
    for (const [k, v] of Object.entries(fragment)) s.fragmentShader = s.fragmentShader.replace(k, v);
  };
  const key = JSON.stringify([vertex, fragment]);
  m.customProgramCacheKey = () => key;
}

const gold = once(() => {
  const m = new MeshPhysicalMaterial({ color: '#e0b878', metalness: 1, roughness: 0.2, envMapIntensity: 1.5 });
  // Handled metal: rubbed dull here and there, never a perfect mirror.
  reworked(
    m,
    { '#include <common>': '#include <common>\nvarying vec3 vAt;', '#include <begin_vertex>': '#include <begin_vertex>\nvAt = position;' },
    {
      '#include <common>': `#include <common>\nvarying vec3 vAt;\n${NOISE3}`,
      '#include <roughnessmap_fragment>': `float worn = fbm3(vAt * vec3(34.0, 60.0, 34.0)); float roughnessFactor = roughness + 0.2 * smoothstep(0.4, 0.75, worn); diffuseColor.rgb *= 1.0 - 0.1 * smoothstep(0.5, 0.8, worn);`,
      '#include <opaque_fragment>': 'outgoingLight = min(outgoingLight, vec3(1.1));\n#include <opaque_fragment>',
    },
  );
  return m;
});

const FLASK_R = 0.365;
/** The glass stands on a flat foot. */
const FOOT = -0.335;

/**
 * Thick glass with the perfume inside, in one drawing: each ray is bent at the surface and followed to
 * the hollow in the middle, where it meets air, perfume or the solid glass around. Real transmission
 * would make three render the whole scene once more.
 */
const flaskGlass = once(() => {
  const m = new MeshPhysicalMaterial({
    color: '#000000',
    roughness: 0.045,
    envMapIntensity: 1.35,
    transparent: true,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
  });
  reworked(
    m,
    {
      '#include <common>': '#include <common>\nvarying vec3 vAt, vFrom, vUp; varying mat3 vOut;',
      '#include <begin_vertex>': `#include <begin_vertex>
        vAt = position;
        vFrom = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
        vUp = normalize(vec3(modelMatrix[0].y, modelMatrix[1].y, modelMatrix[2].y));
        vOut = mat3(normalize(modelMatrix[0].xyz), normalize(modelMatrix[1].xyz), normalize(modelMatrix[2].xyz));`,
    },
    {
      '#include <common>': `#include <common>
        varying vec3 vAt, vFrom, vUp; varying mat3 vOut;
        // A lamp seen through so much glass is bright, not blinding.
        vec3 dimmed(vec3 c) { return c / (1.0 + c); }`,
      '#include <opaque_fragment>': `
        #ifdef USE_ENVMAP
        #define THROUGH(way, rough) dimmed(textureLod(envMap, envMapRotation * (vOut * normalize(way)), roughnessToMip(rough)).rgb * envMapIntensity)
        #else
        #define THROUGH(way, rough) vec3(0.2)
        #endif
        vec3 nW = transformNormalByInverseViewMatrix(normal, viewMatrix);
        vec3 nL = normalize(nW * vOut);
        vec3 ray = refract(normalize(vAt - vFrom), nL, 0.66);
        // Where the ray passes the front and the back of the hollow.
        vec2 run = ray.xy / max(-ray.z, 0.25);
        vec3 pf = vec3(vAt.xy + run * (vAt.z - 0.05), 0.05), pb = vec3(vAt.xy + run * (vAt.z + 0.06), -0.06);
        const vec2 MID = vec2(0.0, 0.035);
        const float HOLLOW = 0.294;
        float rf = length(pf.xy - MID) / HOLLOW, rb = length(pb.xy - MID) / HOLLOW;
        float w = fwidth(rf) + 0.004;
        float within = smoothstep(1.0 + w, 1.0 - w, rf), behind = smoothstep(1.0 + w, 1.0 - w, rb);
        // Level with the room, whichever way the bottle leans.
        const float LEVEL = 0.196;
        float uf = dot(pf, vUp) - LEVEL, ub = dot(pb, vUp) - LEVEL;
        float e = fwidth(uf) + 0.0015;
        float wet = smoothstep(e, -e, uf), wetBack = smoothstep(e, -e, ub);
        // Light in the room falls on it as on everything else.
        vec3 lit = (irradiance + iblIrradiance) * 0.32;
        // Solid glass bends the room hard: bands of light and dark, a little green.
        vec3 solid = THROUGH(vec3(ray.xy * 2.6 - nL.xy * 0.8, ray.z), 0.16) * vec3(0.8, 0.86, 0.82);
        float side = length(vAt.xy) / ${FLASK_R.toFixed(3)};
        vec3 c = solid * solid * 0.6 + solid * 0.06;
        float a = 0.2 + 0.5 * smoothstep(0.84, 1.0, side) + 0.22 * smoothstep(-0.24, -0.335, vAt.y);
        // The perfume is a lens too: what is above shows below. Thin at its rim, deep in the middle.
        vec2 q = (pf.xy - MID) / HOLLOW;
        float deep = sqrt(max(1.0 - rf * rf, 0.0));
        vec3 through = THROUGH(vec3(-q * 1.3, -0.75), 0.45) * 0.75 + lit * (0.42 + 1.0 * smoothstep(0.5, -0.95, q.y));
        vec3 perfume = through * exp(-vec3(0.2, 1.22, 4.2) * (0.66 + 0.66 * deep));
        // Light gathers low in the perfume, away from the window.
        vec2 pool = (q - vec2(0.3, -0.6)) / vec2(0.62, 0.3);
        perfume += lit * vec3(0.95, 0.38, 0.04) * exp(-dot(pool, pool)) * 0.5;
        vec3 air = THROUGH(ray, 0.3) * 0.05;
        vec3 inner = mix(air, perfume, wet);
        float ia = mix(0.1, 0.88, wet);
        // The pump's thin tube goes down to the bottom, and looks broken where the perfume begins.
        float tube = (pf.x + pb.x) * 0.5 - 0.004 - wet * 0.007 - pf.y * 0.02, thick = 0.0065;
        float inTube = smoothstep(thick, thick * 0.7, abs(tube)) * step(-0.2, pf.y);
        inner = mix(inner, inner * mix(vec3(0.62), vec3(1.5, 1.45, 1.3), smoothstep(thick, 0.0, abs(tube + 0.0025))), inTube * 0.75);
        // Between the front and the back edge of the perfume one sees its surface.
        float top = (1.0 - wet) * wetBack * behind;
        inner = mix(inner, perfume * 0.6 + lit * vec3(0.5, 0.33, 0.16), top * 0.85);
        ia = mix(ia, 0.7, top);
        // It climbs a little up the glass: a thin dark line with light on top.
        inner *= 1.0 - 0.5 * exp(-pow((uf + 0.006) / 0.005, 2.0));
        inner += lit * vec3(1.0, 0.8, 0.5) * 0.55 * exp(-pow((uf - 0.003) / 0.0035, 2.0));
        c = mix(c, inner, within);
        a = mix(a, ia, within);
        // The wall of the hollow turns away from us: dark outside, bright inside.
        float wall = exp(-pow((rf - 1.012) / 0.02, 2.0));
        c = mix(c, lit * vec3(0.16, 0.13, 0.1), wall * 0.55);
        a = max(a, wall * 0.6);
        float gleam = exp(-pow((rf - 0.972) / 0.014, 2.0)) * (0.25 + 0.75 * max(dot(normalize(q), vec2(0.55, -0.83)), 0.0));
        c += lit * mix(vec3(0.7), vec3(1.0, 0.62, 0.22), wet) * gleam * 0.8;
        outgoingLight = min(c * mix(1.0, 0.72, smoothstep(0.9, 1.0, side)) + totalSpecular, vec3(1.1));
        diffuseColor.a = clamp(a + dot(totalSpecular, vec3(0.2)), 0.0, 1.0);
        #include <opaque_fragment>`,
    },
  );
  return m;
});

const flaskShape = once(() => {
  // Nearly flat faces with a round edge, so the front catches long soft reflections.
  const half: Turned = [[0, 0.122], [0.1, 0.12], [0.2, 0.114], [0.28, 0.103], [0.325, 0.09], [0.347, 0.074], [0.36, 0.05], [FLASK_R, 0.02]];
  const shape = new LatheGeometry([...half.map(([x, y]): [number, number] => [x, -y]), ...half.reverse()].map(([x, y]) => new Vector2(x, y)), 128).rotateX(Math.PI / 2);
  const p = shape.attributes.position;
  const n = shape.attributes.normal;
  const v = new Vector3();
  const down = new Vector3(0, -1, 0);
  for (let i = 0; i < p.count; i++) {
    const over = (p.getY(i) - FOOT) / 0.007;
    if (over > 6) continue;
    p.setY(i, FOOT + 0.007 * Math.log1p(Math.exp(over)));
    v.fromBufferAttribute(n, i).lerp(down, 0.8 / (1 + Math.exp(over))).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return shape;
});

/** Small gold print, as on real bottles. */
const kepraPrint = once(() => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1024;
  const map = new CanvasTexture(canvas);
  map.colorSpace = 'srgb';
  map.anisotropy = 8;
  const paint = (): void => {
    const g = canvas.getContext('2d')!;
    g.setTransform(2, 0, 0, 2, 0, 0);
    g.clearRect(0, 0, 512, 512);
    g.strokeStyle = CREAM;
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(256, 120, 92, 20, -0.3, 0, Math.PI * 2);
    g.stroke();
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.arc(256, 120, 45, 0, Math.PI * 2);
    g.fill();
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = CREAM;
    g.beginPath();
    g.arc(256, 120, 38, 0, Math.PI * 2);
    g.fill();
    g.letterSpacing = '14px';
    chest(g, 'KEPRA', 250, 440, CREAM, 600, 96);
    g.letterSpacing = '6px';
    chest(g, 'EAU DE PARFUM', 330, 330, CREAM, 400, 30);
    g.letterSpacing = '2px';
    chest(g, '50 ml  ·  1.7 fl.oz', 440, 200, CREAM, 400, 18);
    g.letterSpacing = '0px';
    map.needsUpdate = true;
  };
  paint();
  // Lit like the rest, so it is never brighter than the room.
  const material = new MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.45, color: '#fff6e6' });
  return { material, paint };
});

const perfumeShapes = once(() => {
  const spin = (pts: Turned, parts = 64): LatheGeometry => new LatheGeometry(pts.map(([x, y]) => new Vector2(x, y)), parts);
  return {
    // A pressed collar, then the pump under the stopper.
    neck: spin([[0.1, -0.004], [0.104, 0.004], [0.104, 0.016], [0.099, 0.022], [0.078, 0.026], [0.0755, 0.031], [0.0755, 0.078], [0.078, 0.082], [0.078, 0.092], [0.072, 0.098], [0.03, 0.1], [0.026, 0.104], [0.026, 0.125]]),
    ball: new SphereGeometry(0.088, 48, 32),
    orbit: new TorusGeometry(0.138, 0.0085, 10, 72),
    print: new PlaneGeometry(0.34, 0.34),
    lacquer: new MeshPhysicalMaterial({ color: '#1c0b08', roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.07 }),
  };
});

function perfume(): Group {
  const root = new Group();
  const s = perfumeShapes();
  const print = kepraPrint();
  const flask = new Mesh(flaskShape(), flaskGlass());
  // Glass is drawn after what stands behind it.
  flask.renderOrder = 2;
  flask.position.y = -0.14;
  const neck = new Mesh(s.neck, gold());
  neck.position.y = 0.22;
  const ball = new Mesh(s.ball, s.lacquer);
  const orbit = new Mesh(s.orbit, gold());
  ball.position.y = orbit.position.y = 0.408;
  orbit.rotation.set(Math.PI / 2 - 0.3, 0.24, 0);
  const label = new Mesh(s.print, print.material);
  label.position.set(0, -0.13, 0.124);
  label.renderOrder = 3;
  root.add(flask, neck, ball, orbit, label);
  root.userData.paint = print.paint;
  root.userData.mouth = 0.33;
  return root;
}

/** The can's print, as tall as the ink goes. Half a litre: 66 mm wide, 168 tall. */
const CAN_R = 0.196;
const INK_LOW = -0.472;
const INK_HIGH = 0.462;

/**
 * Cold water on the can. Red and green: how the surface leans; blue: under a drop; alpha: how misty.
 * Fine beads everywhere, more below; some grew, ran down and took the mist with them.
 */
const condensation = once(() => {
  const [w, h] = [1024, 768];
  const px = new Uint8Array(w * h * 4);
  const rnd = seeded(11);
  const brushed = Array.from({ length: w }, () => 128 + (rnd() - 0.5) * 9);
  const blur = Array.from({ length: 24 }, () => rnd());
  for (let y = 0; y < h; y++) {
    const low = 1 - y / h;
    for (let x = 0; x < w; x++) {
      // Patches where warm fingers or air kept the mist away.
      const patch = blur[Math.floor((x / w) * 6) + 6 * Math.floor((y / h) * 4)] * 0.12 + 0.5 + 0.5 * Math.sin(x * 0.0184 + Math.sin(y * 0.017) * 1.6) * Math.sin(y * 0.013 + 1);
      px.set([brushed[x], 128, 0, 255 * Math.min(1, (0.2 + 0.65 * low) * (0.65 + 0.35 * patch))], (y * w + x) * 4);
    }
  }
  const drop = (cx: number, cy: number, r: number, tall: number): void => {
    for (let y = Math.floor(-r * tall); y <= r * tall; y++) {
      const py = Math.floor(cy + y);
      if (py < 0 || py >= h) continue;
      for (let x = Math.floor(-r); x <= r; x++) {
        const u = x / r;
        // Heavy at the bottom, pulled thin at the top.
        const v = y / (r * tall);
        const d = Math.hypot(u * (tall > 1.2 ? 1 + 0.45 * Math.max(v, 0) : 1), v);
        if (d > 1) continue;
        const i = (py * w + ((Math.floor(cx + x) + w) % w)) * 4;
        const lean = d ** 1.3 * 120;
        px.set([128 + (u / Math.max(d, 0.01)) * lean, 128 + (v / Math.max(d, 0.01)) * lean, 255 * Math.min(1, (1 - d) * r * 0.9 + 0.25), 0], i);
      }
    }
  };
  // Below there is more of it: the cold drink stands there.
  const deep = (): number => (rnd() < 0.62 ? rnd() * 0.55 : rnd()) * h;
  for (let n = 0; n < 8200; n++) drop(rnd() * w, deep(), 0.8 + rnd() ** 2 * 1.5, 1);
  for (let n = 0; n < 900; n++) drop(rnd() * w, deep(), 2 + rnd() ** 2 * 2.6, 1 + rnd() * 0.15);
  for (let n = 0; n < 95; n++) drop(rnd() * w, deep(), 4 + rnd() ** 2 * 3.6, 1 + rnd() * 0.35);
  for (let n = 0; n < 15; n++) {
    let x = ((n + rnd() * 0.8) / 15) * w;
    const from = h * (0.35 + rnd() * 0.6);
    const to = Math.max(14, from - h * (0.15 + rnd() * 0.5));
    const wide = 2.2 + rnd() * 2;
    let drift = 0;
    for (let y = from; y > to; y--) {
      drift = drift * 0.94 + (rnd() - 0.5) * 0.12;
      x += drift;
      for (let k = -wide; k <= wide; k++) {
        // A wet track: clear, smooth, a little raised at its sides.
        px.set([128 + (k / wide) * 14, 128, 18, 0], (Math.floor(y) * w + ((Math.floor(x + k) + w) % w)) * 4);
      }
      if (rnd() < 0.035) drop(x, y, 1.2 + rnd() * 1.6, 1.2);
    }
    drop(x, to, wide + 1.8 + rnd() * 2, 1.45);
  }
  const t = new DataTexture(px, w, h, RGBAFormat);
  t.wrapS = RepeatWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
});

const LABEL_W = 1024;
const LABEL_H = 768;

/** What stands in small print on the side of every can. */
function smallPrint(g: CanvasRenderingContext2D, x: number, ink: string, maker: string): void {
  const lines = (text: string[], y: number, size: number, step: number, weight = 400): void => {
    g.font = `${weight} ${size}px 'Inter Variable', sans-serif`;
    text.forEach((t, i) => g.fillText(t, x - 62, y + i * step));
  };
  g.fillStyle = ink;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.globalAlpha = 0.9;
  lines(['BĂUTURĂ RĂCORITOARE', 'CARBOGAZOASĂ'], 190, 10, 13, 700);
  lines(['Ingrediente: apă, zahăr,', 'dioxid de carbon, colorant:', 'caramel, acidifiant: acid', 'citric, arome naturale,', 'cofeină (max. 150 mg/l).', 'A se păstra la loc răcoros.', 'A se consuma rece.', `Produs pentru ${maker}`], 226, 8.5, 11.5);
  g.globalAlpha = 1;
  g.fillStyle = '#e9e6df';
  g.fillRect(x - 62, 336, 124, 78);
  const rnd = seeded(5);
  g.fillStyle = '#15120f';
  for (let at = x - 54; at < x + 52; ) {
    const bar = 1 + Math.floor(rnd() * 3);
    g.fillRect(at, 343, bar, 54);
    at += bar + 1 + Math.floor(rnd() * 3);
  }
  g.font = "500 9px 'Inter Variable', sans-serif";
  g.textAlign = 'center';
  g.fillText('0 594 000 500 016', x, 406);
  // Returned for the deposit, emptied, pressed.
  g.strokeStyle = g.fillStyle = ink;
  g.lineWidth = 2.5;
  g.beginPath();
  g.arc(x - 44, 446, 15, 0.5, Math.PI * 2 - 0.4);
  g.stroke();
  g.font = "700 10px 'Inter Variable', sans-serif";
  g.fillText('Al', x - 44, 447);
  g.font = "700 17px 'Inter Variable', sans-serif";
  g.fillText('500 ml  ℮', x + 22, 447);
}

/** The whole print, unrolled. The front stands at a quarter, the back at three quarters, small print between. */
function drawLabel(g: CanvasRenderingContext2D, own: boolean): void {
  const ink = own ? inkOn(custom.color) : CREAM;
  g.setTransform(2, 0, 0, 2, 0, 0);
  g.fillStyle = own ? custom.color : '#c23a12';
  g.fillRect(0, 0, LABEL_W, LABEL_H);
  // Two thin lines under the shoulder and one at the foot run all the way round.
  g.fillStyle = own ? ink : '#d9972e';
  g.globalAlpha = own ? 0.75 : 1;
  g.fillRect(0, 84, LABEL_W, 5);
  g.fillRect(0, 94, LABEL_W, 1.6);
  g.globalAlpha = 1;
  for (const x of [0, 512]) {
    g.save();
    g.translate(x, 0);
    g.beginPath();
    g.rect(0, 0, 512, LABEL_H);
    g.clip();
    // Half a planet and its ring, cut by the can's edge.
    g.globalAlpha = own ? 0.16 : 1;
    g.fillStyle = own ? ink : '#571024';
    g.beginPath();
    g.arc(256, 858, 258, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = own ? 0.7 : 1;
    g.strokeStyle = own ? ink : '#d9972e';
    for (const [line, up] of [[9, 0], [2, -13]]) {
      g.lineWidth = line;
      g.beginPath();
      // Behind the planet the ring goes out of sight.
      g.ellipse(256, 676 + up, 236, 34, -0.12, -0.35, Math.PI + 0.35);
      g.stroke();
    }
    g.globalAlpha = 1;
    if (own && custom.logo) {
      const { width, height } = custom.logo;
      // A wide mark runs up the can, as the name does; a square one stands.
      const up = width > height * 1.6;
      const k = up ? Math.min(430 / width, 210 / height) : Math.min(250 / width, 330 / height);
      g.save();
      g.translate(256, 350);
      if (up) g.rotate(-Math.PI / 2);
      g.drawImage(mark(ink)!, (-width * k) / 2, (-height * k) / 2, width * k, height * k);
      g.restore();
    } else {
      // The name runs up the can, as large as the can allows.
      g.save();
      g.translate(262, 356);
      g.rotate(-Math.PI / 2);
      g.translate(-256, 0);
      chest(g, own ? custom.name : 'orbita', 0, 470, ink, 900, 178);
      g.restore();
    }
    if (!own) {
      g.letterSpacing = '9px';
      chest(g, 'COLA', 648, 130, CREAM, 700, 30);
      g.letterSpacing = '0px';
    }
    g.letterSpacing = '1.5px';
    chest(g, '500 ml', 736, 80, ink, 600, 13);
    g.letterSpacing = '0px';
    g.restore();
  }
  const maker = own ? custom.name.slice(0, 18) : 'Orbita Cola SRL';
  // The side at the seam is drawn in two halves.
  for (const x of [0, 512, 1024]) smallPrint(g, x, ink, maker);
}

/** One print for every can of a kind: raising a hand must not send a new picture to the graphics card. */
function printed(own: boolean): { material: MeshPhysicalMaterial; paint: () => void } {
  const canvas = document.createElement('canvas');
  canvas.width = LABEL_W * 2;
  canvas.height = LABEL_H * 2;
  const map = new CanvasTexture(canvas);
  map.colorSpace = 'srgb';
  map.anisotropy = 8;
  map.wrapS = RepeatWrapping;
  const material = new MeshPhysicalMaterial({ map, metalness: 0.82, roughness: 0.36, clearcoat: 0.55, clearcoatRoughness: 0.16, envMapIntensity: 1.25 });
  reworked(
    material,
    {
      '#include <common>': '#include <common>\nvarying vec3 vRound;',
      '#include <defaultnormal_vertex>': '#include <defaultnormal_vertex>\nvRound = normalMatrix * vec3(objectNormal.z, 0.0, -objectNormal.x);',
    },
    {
      '#include <common>': '#include <common>\nvarying vec3 vRound; uniform sampler2D water;',
      '#include <map_fragment>': `#include <map_fragment>
        vec4 cold = texture2D(water, vMapUv);
        vec2 tilt = (cold.rg * 255.0 - 128.0) / 127.0;
        float bead = cold.b, mist = cold.a;
        // Seen from the side a drop is a speck: smooth there, or the can's edge glitters.
        float facing = smoothstep(0.15, 0.6, dot(normalize(vNormal), normalize(vViewPosition)));
        tilt *= facing; bead *= facing;
        // Strong colours are ink through which the metal shines, pale ones are solid white paint under them.
        float pale = smoothstep(0.34, 0.62, dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)));
        // A drop is a small lens: it turns the light over, dark above and bright below, and darkens the ink under it.
        diffuseColor.rgb *= 1.0 - bead * (0.16 + 0.75 * tilt.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)) * 0.8 + 0.1), mist * 0.16);`,
      '#include <roughnessmap_fragment>': 'float roughnessFactor = mix(mix(roughness, 0.55, mist * 0.7), 0.3, bead);',
      '#include <metalnessmap_fragment>': 'float metalnessFactor = metalness * (1.0 - 0.95 * pale) * (1.0 - 0.3 * mist);',
      '#include <clearcoat_normal_fragment_begin>': `vec3 roundWay = normalize(vRound);
        normal = normalize(normal + (roundWay * tilt.x + cross(normal, roundWay) * tilt.y) * mix(0.8, 0.45, bead));
        vec3 clearcoatNormal = normalize(nonPerturbedNormal + (roundWay * tilt.x + cross(nonPerturbedNormal, roundWay) * tilt.y) * bead * 1.1);`,
      '#include <lights_physical_fragment>': `#include <lights_physical_fragment>
        material.clearcoat = mix(clearcoat * (1.0 - 0.55 * mist), 1.0, bead);
        material.clearcoatRoughness = mix(mix(clearcoatRoughness, 0.5, mist), 0.05, bead);`,
      '#include <opaque_fragment>': 'outgoingLight = min(outgoingLight, vec3(1.1));\n#include <opaque_fragment>',
    },
    { water: { value: condensation() } },
  );
  let drawn = '';
  let logo: ImageBitmap | null = null;
  return {
    material,
    paint: () => {
      // Drawn again only when the brand changed or the letters came.
      const now = `${document.fonts.check("900 40px 'Unbounded Variable'")}${own ? custom.name + custom.color : ''}`;
      if (now === drawn && (!own || logo === custom.logo)) return;
      drawn = now;
      logo = custom.logo;
      drawLabel(canvas.getContext('2d')!, own);
      map.needsUpdate = true;
    },
  };
}
const orbitaPrint = once(() => printed(false));
const ownPrint = once(() => printed(true));

const canShapes = once(() => {
  const spin = (pts: Turned, parts = 96): LatheGeometry => new LatheGeometry(pts.map(([x, y]) => new Vector2(x, y)), parts);
  // Straight wall, then an S into the narrow neck; the foot draws in the same way.
  const wall: Turned = [[0.157, INK_LOW], [0.167, -0.463], [0.179, -0.447], [0.189, -0.428], [0.1945, -0.41], [CAN_R, -0.39], [CAN_R, -0.2], [CAN_R, 0.1], [CAN_R, 0.375], [0.1945, 0.388], [0.19, 0.402], [0.182, 0.418], [0.173, 0.434], [0.166, 0.447], [0.162, INK_HIGH]];
  const print = spin(wall);
  // The picture is laid on by height, not by how many rings the shape has.
  const uv = print.attributes.uv;
  const at = print.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setY(i, (at.getY(i) - INK_LOW) / (INK_HIGH - INK_LOW));
  const lid = spin([[0.162, INK_HIGH], [0.1605, 0.47], [0.161, 0.474], [0.1655, 0.477], [0.1675, 0.482], [0.1675, 0.489], [0.1645, 0.494], [0.16, 0.4955], [0.1555, 0.493], [0.153, 0.487], [0.1505, 0.468], [0.147, 0.461], [0.142, 0.4605], [0.139, 0.465], [0.1375, 0.476], [0.134, 0.48], [0.128, 0.4795], [0.124, 0.477], [0, 0.477]]);
  const foot = spin([[0, -0.43], [0.06, -0.435], [0.105, -0.452], [0.131, -0.48], [0.137, -0.494], [0.142, -0.4985], [0.147, -0.496], [0.1505, -0.487], [0.157, INK_LOW]]);
  // The tab: a long loop with a hole for the finger, riveted at its nose.
  const loop = new Shape();
  loop.absellipse(0, -0.03, 0.034, 0.033, Math.PI, Math.PI * 2, false, 0);
  loop.absellipse(0, 0.034, 0.03, 0.03, 0, Math.PI, false, 0);
  const hole = new Path();
  hole.absellipse(0, 0.034, 0.018, 0.017, 0, Math.PI * 2, false, 0);
  loop.holes.push(hole);
  const tab = new ExtrudeGeometry(loop, { depth: 0.003, bevelEnabled: true, bevelThickness: 0.0025, bevelSize: 0.0025, bevelSegments: 3, curveSegments: 20 }).rotateX(-Math.PI / 2);
  const score = new TorusGeometry(0.05, 0.0016, 6, 48).rotateX(Math.PI / 2).scale(0.88, 1, 1.12);
  const rivet = new SphereGeometry(0.013, 20, 12).scale(1, 0.5, 1);
  return { print, lid, foot, tab, score, rivet };
});

const aluminium = once(() => new MeshStandardMaterial({ color: '#c3c4c6', metalness: 1, roughness: 0.27, envMapIntensity: 1.25, side: DoubleSide }));
const groove = once(() => new MeshStandardMaterial({ color: '#4c4d50', metalness: 1, roughness: 0.5 }));

function can(): Group {
  const root = new Group();
  const s = canShapes();
  const wall = new Mesh(s.print, orbitaPrint().material);
  root.userData.paint = (own: boolean): void => {
    const print = own ? ownPrint() : orbitaPrint();
    print.paint();
    wall.material = print.material;
  };
  root.userData.paint(false);
  wall.rotation.y = -Math.PI / 2; // a label in front
  const metal = aluminium();
  const tab = new Mesh(s.tab, metal);
  tab.position.set(0, 0.485, -0.028);
  tab.rotation.x = -0.05;
  const rivet = new Mesh(s.rivet, metal);
  rivet.position.set(0, 0.49, 0.004);
  const score = new Mesh(s.score, groove());
  score.position.set(0, 0.4775, 0.062);
  root.add(wall, new Mesh(s.lid, metal), new Mesh(s.foot, metal), tab, rivet, score);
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
  // A room: light from a window, a ceiling, something bright far behind. Soft edges, or every can looks like a drawing.
  const soft = painted(64, 64, (g) => {
    const img = g.createImageData(64, 64);
    const edge = (v: number): number => Math.min(1, Math.max(0, (1 - Math.abs(v / 31.5 - 1)) * 2.6)) ** 1.6;
    for (let i = 0; i < 4096; i++) img.data.fill(255 * edge(i % 64) * edge(i >> 6), i * 4, i * 4 + 3).fill(255, i * 4 + 3, i * 4 + 4);
    g.putImageData(img, 0, 0);
  });
  const softer = (...a: Parameters<typeof lamp>): void => {
    lamp(...a);
    const m = (scene.children.at(-1) as Mesh<PlaneGeometry, MeshBasicMaterial>).material;
    m.map = soft;
    m.blending = AdditiveBlending;
    m.depthWrite = false;
    m.transparent = true;
  };
  softer('#fff3e4', 6.5, 5.4, 10, 0.2, -1.15);
  softer('#f4f6ff', 3.4, 2.6, 9, 0.12, 1.3);
  softer('#fff6ec', 3.6, 9, 5, 1.2, 0);
  softer('#ffd9b8', 0.9, 12, 5, -0.9, 0.3);
  softer('#ffffff', 3, 4, 9, 0.15, Math.PI);
  return scene;
}
