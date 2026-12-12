/** Heads and things that appear in a hand. Each is built around 0,0,0, one unit in radius or height, facing +z. */
import {
  BoxGeometry,
  CanvasTexture,
  CapsuleGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import type { Texture } from 'three';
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

const PLANETS = [
  { base: ['#f6c48f', '#e79a5c', '#fbe3bd', '#d9803f', '#f6c48f', '#c96f35'], ring: '#f3d3a4', lid: '#d98a4c' },
  { base: ['#ff8fc2', '#ffb7d8', '#f0609f', '#ffd0e4', '#ff8fc2', '#d9468a'], ring: null, lid: '#e0588f' },
  { base: ['#58b7ff', '#a8e4ff', '#2f7fe0', '#7fd1ff', '#2f7fe0', '#1c5cb8'], ring: '#d6f1ff', lid: '#2a74cf' },
  { base: ['#e2603a', '#b93d22', '#f08a55', '#c94a2a', '#e2603a', '#8f2c18'], ring: null, lid: '#a83a20' },
];

function planet(slot: number): HeadProp {
  const look = PLANETS[slot % 4];
  const root = new Group();
  const rnd = seeded(40 + slot);
  const skin = painted(1024, 512, (g) => {
    for (let y = 0; y < 512; y++) {
      const at = (y / 512) * 13 + Math.sin(y * 0.05) * 0.3 + Math.sin(y * 0.13 + slot) * 0.22 + 6;
      const c = new Color(look.base[Math.floor(at) % 6]).lerp(new Color(look.base[Math.floor(at + 1) % 6]), (at % 1) ** 2);
      g.fillStyle = `#${c.getHexString()}`;
      g.fillRect(0, y, 1024, 1);
    }
    // Storms on the ringed ones, craters on the others.
    for (let i = 0; i < (look.ring ? 26 : 46); i++) {
      const r = 6 + rnd() ** 3 * 46;
      g.fillStyle = look.base[Math.floor(rnd() * 6)];
      g.globalAlpha = 0.5;
      g.beginPath();
      g.ellipse(rnd() * 1024, 60 + rnd() * 390, look.ring ? r * 2.6 : r, look.ring ? r * 0.4 : r * 0.9, 0, 0, Math.PI * 2);
      g.fill();
      if (look.ring) continue;
      g.globalAlpha = 0.25;
      g.strokeStyle = '#2a0f10';
      g.lineWidth = 2;
      g.stroke();
    }
  });
  const ball = new Mesh(new SphereGeometry(1, 64, 48), new MeshPhysicalMaterial({ map: skin, roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.4 }));
  const face = makeFace(look.lid);
  root.add(ball, face.group);
  let ring: Mesh | null = null;
  if (look.ring) {
    const tex = painted(512, 4, (g) => {
      const k = g.createLinearGradient(0, 0, 512, 0);
      [0, 0.85, 0.55, 0.95, 0.25, 0.9, 0.7, 0.15, 0.6, 0].forEach((a, i) => k.addColorStop(i / 9, `${look.ring}${Math.round(a * 255).toString(16).padStart(2, '0')}`));
      g.fillStyle = k;
      g.fillRect(0, 0, 512, 4);
    });
    const geo = new RingGeometry(1.3, 2.02, 128, 1);
    const pos = geo.getAttribute('position');
    const uv = geo.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (Math.hypot(pos.getX(i), pos.getY(i)) - 1.3) / 0.72, 0.5);
    ring = new Mesh(geo, new MeshStandardMaterial({ map: tex, transparent: true, side: DoubleSide, roughness: 0.6, emissive: look.ring, emissiveIntensity: 0.12, depthWrite: false }));
    ring.rotation.set(-1.22, 0.16, 0);
    root.add(ring);
  }
  return {
    root,
    scale: 1.16,
    act(h, t) {
      ball.rotation.y = t * 0.18;
      if (ring) ring.rotation.z = t * 0.1;
      face.act(h);
    },
  };
}

function disco(slot: number): HeadProp {
  const root = new Group();
  const core = new Mesh(new SphereGeometry(0.965, 32, 24), new MeshStandardMaterial({ color: '#241a2c', roughness: 0.6 }));
  const rows = 22;
  const tiles: [number, number][] = [];
  for (let r = 0; r < rows; r++) {
    const lat = ((r + 0.5) / rows - 0.5) * Math.PI;
    const n = Math.max(4, Math.round(rows * 2 * Math.cos(lat)));
    for (let i = 0; i < n; i++) tiles.push([lat, (i / n) * Math.PI * 2]);
  }
  const size = (Math.PI / rows) * 0.93;
  const mesh = new InstancedMesh(new BoxGeometry(size, size, 0.03), new MeshStandardMaterial({ metalness: 1, roughness: 0.09, envMapIntensity: 1.7 }), tiles.length);
  const o = new Object3D();
  const rnd = seeded(5 + slot);
  const tint = new Color(['#ff9ad4', '#9adfff', '#ffe09a', '#c4adff'][slot % 4]);
  tiles.forEach(([lat, lon], i) => {
    o.position.set(Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon));
    o.lookAt(o.position.clone().multiplyScalar(2));
    o.rotateX((rnd() - 0.5) * 0.07);
    o.rotateY((rnd() - 0.5) * 0.07);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
    mesh.setColorAt(i, new Color('#ffffff').lerp(tint, rnd() * 0.75));
  });
  const ball = new Group();
  ball.add(core, mesh);
  const glasses = new Group();
  const lens = new MeshPhysicalMaterial({ color: '#0d0a10', roughness: 0.05, clearcoat: 1 });
  const rim = new MeshStandardMaterial({ color: tint, roughness: 0.3, metalness: 0.4 });
  for (const k of [-1, 1]) {
    const g = new Group();
    g.add(new Mesh(new CircleGeometry(0.3, 40), lens), new Mesh(new TorusGeometry(0.3, 0.045, 14, 48), rim));
    g.position.set(k * 0.37, 0.14, 1.02);
    g.rotation.y = k * 0.28;
    glasses.add(g);
  }
  const bridge = new Mesh(new CapsuleGeometry(0.035, 0.1, 6, 10), rim);
  bridge.rotation.z = Math.PI / 2;
  bridge.position.set(0, 0.18, 1.08);
  glasses.add(bridge);
  root.add(ball, glasses);
  return {
    root,
    scale: 1.14,
    act(_h, t) {
      ball.rotation.y = t * 0.7;
    },
  };
}

function helmet(slot: number): HeadProp {
  const root = new Group();
  const shell = new MeshPhysicalMaterial({ color: '#f4f1ec', roughness: 0.28, clearcoat: 0.8 });
  const trim = new MeshStandardMaterial({ color: ['#ff6a3d', '#3d7bff', '#ffb400', '#23b08a'][slot % 4], roughness: 0.35 });
  // Open at the front: your own face stays in it.
  const frame = new Mesh(new TorusGeometry(0.9, 0.095, 18, 72), trim);
  frame.position.z = 0.56;
  const body = new Mesh(new TorusGeometry(1.02, 0.13, 20, 80), shell);
  body.position.z = 0.25;
  const glass = new Mesh(
    new SphereGeometry(1.03, 56, 40, 0, Math.PI * 2, 0, 1.05),
    new MeshPhysicalMaterial({ color: '#ffd9b8', transparent: true, opacity: 0.16, roughness: 0.02, metalness: 0.2, envMapIntensity: 2.2, clearcoat: 1, depthWrite: false }),
  );
  glass.rotation.x = Math.PI / 2;
  // A curved highlight sells the glass even in a dark room.
  const shine = new Mesh(new TorusGeometry(0.72, 0.035, 10, 40, 1.1), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.7, depthWrite: false }));
  shine.position.z = 0.84;
  shine.rotation.z = 1.75;
  const collar = new Mesh(new TorusGeometry(0.74, 0.16, 18, 60), shell);
  collar.rotation.x = Math.PI / 2;
  collar.position.set(0, -0.98, 0.1);
  for (const k of [-1, 1]) {
    const ear = new Mesh(new CylinderGeometry(0.27, 0.3, 0.22, 36), trim);
    ear.rotation.z = Math.PI / 2;
    ear.position.set(k * 1.05, -0.02, 0.05);
    root.add(ear);
  }
  const aerial = new Mesh(new CylinderGeometry(0.016, 0.016, 0.6, 8), shell);
  aerial.position.set(1.1, 0.42, 0.05);
  const lamp = new MeshBasicMaterial({ color: '#ff5a3d' });
  const bulb = new Mesh(new SphereGeometry(0.06, 16, 12), lamp);
  bulb.position.set(1.1, 0.74, 0.05);
  root.add(body, frame, collar, glass, shine, aerial, bulb);
  return {
    root,
    scale: 1.3,
    act(_h, t) {
      lamp.color.set(Math.sin(t * 3 + slot) > 0.2 ? '#ff5a3d' : '#5b2418');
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
  root.add(new Mesh(new RoundedBoxGeometry(2.5, 2.1, 1.3, 8, 0.28), wood), bezel, screen);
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

export function makeHead(kind: HeadKind, slot: number, film: { value: Texture | null }): HeadProp | null {
  if (kind === 'planet') return planet(slot);
  if (kind === 'disco') return disco(slot);
  if (kind === 'helmet') return helmet(slot);
  if (kind === 'tv') return tv(slot, film);
  return null;
}

// ── things in the hand: about one unit tall, held a third of the way up ──

function perfume(): Group {
  const root = new Group();
  const glass = new MeshPhysicalMaterial({ color: '#ffb765', roughness: 0.03, transparent: true, opacity: 0.42, envMapIntensity: 2.4, clearcoat: 1, depthWrite: false });
  const gold = new MeshStandardMaterial({ color: '#f0bf72', metalness: 1, roughness: 0.18, envMapIntensity: 1.6 });
  // A round flask: the portal itself, filled with amber.
  const flask = new Mesh(new CylinderGeometry(0.43, 0.43, 0.2, 72), glass);
  const juice = new Mesh(
    new CylinderGeometry(0.345, 0.345, 0.11, 64),
    new MeshPhysicalMaterial({ color: '#ff9a35', roughness: 0.15, emissive: '#b8530c', emissiveIntensity: 0.55, clearcoat: 1 }),
  );
  flask.rotation.x = juice.rotation.x = Math.PI / 2;
  const ring = new Mesh(new TorusGeometry(0.43, 0.036, 18, 80), gold);
  const neck = new Mesh(new CylinderGeometry(0.085, 0.1, 0.1, 32), gold);
  neck.position.y = 0.49;
  const cap = new Mesh(new CylinderGeometry(0.135, 0.135, 0.2, 40), new MeshPhysicalMaterial({ color: '#1a1112', roughness: 0.15, clearcoat: 1 }));
  cap.position.y = 0.64;
  const band = new Mesh(new CylinderGeometry(0.139, 0.139, 0.035, 40), gold);
  band.position.y = 0.56;
  const text = painted(512, 256, (g) => {
    chest(g, 'KEPRA', 112, 420, '#fff3dc', 500, 96);
    g.font = "500 34px 'Inter Variable', sans-serif";
    g.fillText('eau de parfum', 256, 190);
  });
  const label = new Mesh(new PlaneGeometry(0.56, 0.28), new MeshBasicMaterial({ transparent: true, depthWrite: false, map: text }));
  label.position.z = 0.125;
  label.renderOrder = 3;
  root.add(juice, flask, ring, neck, band, cap, label);
  root.userData.mouth = 0.72;
  return root;
}

function can(): Group {
  const root = new Group();
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 640;
  const map = new CanvasTexture(canvas);
  map.colorSpace = 'srgb';
  map.anisotropy = 8;
  const paint = (own: boolean): void => {
    const g = canvas.getContext('2d')!;
    const ink = own ? inkOn(custom.color) : '#fff1dc';
    g.fillStyle = own ? custom.color : '#e8430f';
    g.fillRect(0, 0, 1024, 640);
    // The same label on both sides.
    for (const x of [0, 512]) {
      g.save();
      g.translate(x, 0);
      g.beginPath();
      g.rect(0, 0, 512, 640);
      g.clip();
      g.fillStyle = own ? ink : '#7a1230';
      g.globalAlpha = own ? 0.16 : 1;
      g.beginPath();
      g.moveTo(0, 430);
      g.bezierCurveTo(160, 340, 340, 520, 512, 430);
      g.lineTo(512, 520);
      g.bezierCurveTo(340, 610, 160, 430, 0, 520);
      g.fill();
      g.globalAlpha = 1;
      if (own && custom.logo) {
        const { width, height } = custom.logo;
        const k = Math.min(330 / width, 260 / height);
        g.drawImage(custom.logo, 256 - (width * k) / 2, 290 - (height * k) / 2, width * k, height * k);
      } else {
        chest(g, own ? custom.name : 'orbita', 270, 350, ink, 900, 130);
        if (!own) chest(g, 'COLA', 360, 150, ink, 600, 46);
      }
      g.restore();
    }
    map.needsUpdate = true;
  };
  paint(false);
  root.userData.paint = paint;
  const steel = new MeshStandardMaterial({ color: '#dcd9d4', metalness: 1, roughness: 0.22, envMapIntensity: 1.5 });
  const wall = new Mesh(new CylinderGeometry(0.27, 0.27, 0.84, 64, 1, true), new MeshPhysicalMaterial({ map, metalness: 0.45, roughness: 0.24, clearcoat: 0.7, envMapIntensity: 1.4 }));
  wall.rotation.y = -Math.PI / 2; // a label in front
  const turn = (pts: [number, number][]): Mesh => new Mesh(new LatheGeometry(pts.map(([r, y]) => new Vector2(r, y)), 64), steel);
  const lid = turn([[0.27, 0.42], [0.262, 0.45], [0.225, 0.5], [0.228, 0.515], [0.212, 0.515], [0.205, 0.495], [0, 0.49]]);
  const foot = turn([[0, -0.46], [0.18, -0.47], [0.2, -0.49], [0.215, -0.485], [0.262, -0.44], [0.27, -0.42]]);
  steel.side = DoubleSide;
  const tab = new Mesh(new TorusGeometry(0.052, 0.014, 10, 28), steel);
  tab.rotation.x = Math.PI / 2;
  tab.position.set(0, 0.512, 0.05);
  // Cold: drops stand on the metal.
  const rnd = seeded(3);
  const water = new MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.02, transparent: true, opacity: 0.55, envMapIntensity: 2 });
  const drops = new InstancedMesh(new IcosahedronGeometry(0.0105, 1), water, 170);
  const o = new Object3D();
  for (let i = 0; i < 170; i++) {
    const a = rnd() * Math.PI * 2;
    o.position.set(Math.sin(a) * 0.272, -0.4 + rnd() * 0.8, Math.cos(a) * 0.272);
    o.scale.set(1, 1 + rnd() * 0.8, 0.5).multiplyScalar(0.5 + rnd() ** 3 * 1.6);
    o.lookAt(o.position.x * 2, o.position.y, o.position.z * 2);
    o.updateMatrix();
    drops.setMatrixAt(i, o.matrix);
  }
  root.add(wall, lid, foot, tab, drops);
  root.userData.mouth = 0.5;
  return root;
}

export function makeItem(kind: ItemKind): Group | null {
  return kind === 'perfume' ? perfume() : kind === 'can' ? can() : null;
}
