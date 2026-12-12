/** Butterflies round a filmed head. They live in a room that does not turn with the head, rest in the hair and come to a raised hand. */
import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  NoColorSpace,
  OneFactor,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  SplineCurve,
  SrcColorFactor,
  TubeGeometry,
  Vector2,
  Vector3,
  ZeroFactor,
} from 'three';
import type { Texture } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { painted } from '../../worlds/kit.ts';
import type { Person } from '../people.ts';
import type { Worn } from '../worn.ts';

type Dot = [number, number];

const MANY = 7;
/** The mirror's eye stands here and puts worn things at depth 1. */
const EYE_Z = 7;

// ---- Painted wings ----

interface Wing {
  /** From the hinge along the leading edge, round the outer margin and back. */
  line: Dot[];
  /** Which of the points are the outer margin. */
  margin: Dot;
  waves: number;
  deep: number;
}

const SHAPES: { fore: Wing; hind: Wing }[] = [
  {
    fore: { line: [[0, 0], [0.3, 0.36], [0.68, 0.66], [0.98, 0.74], [1.1, 0.62], [1.07, 0.36], [0.97, 0.1], [0.82, -0.12], [0.5, -0.2], [0.2, -0.14], [0, -0.05]], margin: [4, 7], waves: 6, deep: 0.018 },
    hind: { line: [[0, 0.1], [0.3, 0.14], [0.62, 0.08], [0.84, -0.12], [0.9, -0.42], [0.78, -0.7], [0.52, -0.86], [0.28, -0.76], [0.12, -0.45], [0.03, -0.15], [0, -0.02]], margin: [3, 7], waves: 7, deep: 0.035 },
  },
  {
    fore: { line: [[0, 0], [0.35, 0.42], [0.75, 0.76], [1.06, 0.86], [1.13, 0.76], [1, 0.46], [0.86, 0.16], [0.74, -0.08], [0.45, -0.17], [0.18, -0.13], [0, -0.05]], margin: [4, 7], waves: 7, deep: 0.012 },
    hind: { line: [[0, 0.1], [0.3, 0.12], [0.6, 0.02], [0.76, -0.2], [0.78, -0.46], [0.71, -0.66], [0.71, -0.9], [0.77, -1.1], [0.7, -1.18], [0.6, -1.02], [0.53, -0.8], [0.36, -0.74], [0.17, -0.5], [0.04, -0.15], [0, -0.02]], margin: [3, 5], waves: 4, deep: 0.04 },
  },
  {
    fore: { line: [[0, 0], [0.35, 0.3], [0.75, 0.5], [1.08, 0.54], [1.17, 0.42], [1.08, 0.22], [0.88, 0.03], [0.62, -0.12], [0.35, -0.16], [0.12, -0.1], [0, -0.05]], margin: [4, 7], waves: 6, deep: 0.01 },
    hind: { line: [[0, 0.08], [0.3, 0.06], [0.6, -0.02], [0.78, -0.16], [0.76, -0.4], [0.58, -0.58], [0.36, -0.6], [0.16, -0.44], [0.04, -0.15], [0, -0.02]], margin: [3, 6], waves: 7, deep: 0.02 },
  },
  {
    fore: { line: [[0, 0], [0.28, 0.38], [0.6, 0.7], [0.86, 0.8], [1, 0.68], [0.92, 0.46], [0.98, 0.22], [0.87, -0.02], [0.66, -0.18], [0.35, -0.2], [0.12, -0.12], [0, -0.05]], margin: [4, 8], waves: 6, deep: 0.05 },
    hind: { line: [[0, 0.1], [0.3, 0.12], [0.62, 0.04], [0.82, -0.16], [0.85, -0.42], [0.74, -0.62], [0.67, -0.86], [0.5, -0.82], [0.3, -0.74], [0.13, -0.45], [0.03, -0.15], [0, -0.02]], margin: [3, 8], waves: 7, deep: 0.05 },
  },
];

interface Kind {
  shape: number;
  /** From the body to the edge. */
  paint: [string, string, string];
  edge: string;
  wide: number;
  spots: string;
  band?: string;
  eyes?: string;
}

const KINDS: Kind[] = [
  { shape: 0, paint: ['#0a2fb8', '#1690ff', '#5fe0ff'], edge: '#070a20', wide: 0.12, spots: '#e8fbff' },
  { shape: 1, paint: ['#4a17c9', '#a93dff', '#ff8df0'], edge: '#150826', wide: 0.1, spots: '#ffd2f8', band: '#ffc2f6', eyes: '#ff8a2a' },
  { shape: 2, paint: ['#007a78', '#12cfa4', '#b9ffd4'], edge: '#04181b', wide: 0.1, spots: '#eafff4', band: '#d8ffe6' },
  { shape: 3, paint: ['#a83200', '#ff7d0c', '#ffce4a'], edge: '#2a0e05', wide: 0.1, spots: '#fff0c4', eyes: '#48a8ff' },
  { shape: 1, paint: ['#e8a412', '#ffdc4e', '#fff4b8'], edge: '#17100c', wide: 0.1, spots: '#62bcff', band: '#fffbe0', eyes: '#ff4a3a' },
  { shape: 2, paint: ['#2a0a1c', '#c4104f', '#ff4d86'], edge: '#16060f', wide: 0.1, spots: '#ffd6e2', band: '#ff9dbd' },
  { shape: 0, paint: ['#ffd9ec', '#e3cdff', '#a5e6ff'], edge: '#54479a', wide: 0.06, spots: '#ffffff' },
  { shape: 3, paint: ['#0a4a2c', '#35a94a', '#cfe46c'], edge: '#08190c', wide: 0.09, spots: '#f6ffd0', eyes: '#ffb02e' },
];

/** Each person has a family of colours of their own. */
const FLOCKS = [
  [0, 1, 6, 0, 3, 2, 1],
  [3, 4, 5, 3, 6, 0, 4],
  [2, 7, 6, 2, 4, 0, 7],
  [5, 6, 1, 5, 4, 6, 1],
];

/** The part of the wing plane each of the two painted tiles covers. */
const FORE = { x: 1.25, low: -0.35, high: 0.95 };
const HIND = { x: 1, low: -1.25, high: 0.25 };
const TILE = 256;

function trace(w: Wing): { line: Vector2[]; margin: Vector2[]; inner: Vector2 } {
  const each = 14;
  const line = new SplineCurve(w.line.map((p) => new Vector2(...p))).getPoints((w.line.length - 1) * each);
  const inner = line.reduce((s, p) => s.add(p), new Vector2()).divideScalar(line.length);
  const [a, b] = [w.margin[0] * each, w.margin[1] * each];
  for (let i = a; i <= b; i++) {
    const wave = Math.abs(Math.sin(((i - a) / (b - a)) * Math.PI * w.waves));
    line[i].sub(inner).multiplyScalar(1 - w.deep * 1.6 * (1 - wave)).add(inner);
  }
  return { line, margin: line.slice(a, b + 1), inner };
}

function paintWing(g: CanvasRenderingContext2D, k: Kind, fore: boolean, seed: number): void {
  const w = SHAPES[k.shape][fore ? 'fore' : 'hind'];
  const { line, margin, inner } = trace(w);
  let r = seed * 977 + (fore ? 1 : 5);
  const random = (): number => (r = (r * 16807) % 2147483647) / 2147483647;
  const draw = (list: Vector2[]): void => {
    g.beginPath();
    for (const p of list) g.lineTo(p.x, p.y);
  };
  const at = (u: number, inset: number): Vector2 => margin[Math.round(u * (margin.length - 1))].clone().lerp(inner, inset);
  const dot = (p: Vector2, size: number, color: string): void => {
    g.fillStyle = color;
    g.beginPath();
    g.ellipse(p.x, p.y, size, size * 0.8, Math.atan2(p.y, p.x), 0, Math.PI * 2);
    g.fill();
  };
  g.lineCap = g.lineJoin = 'round';
  draw(line);
  g.closePath();
  g.clip();
  const base = g.createRadialGradient(0, 0, 0.05, 0, 0, fore ? 1.2 : 0.95);
  base.addColorStop(0, k.paint[0]);
  base.addColorStop(0.45, k.paint[1]);
  base.addColorStop(0.9, k.paint[2]);
  g.fillStyle = base;
  g.fillRect(-1, -2, 4, 4);
  // Scales: fine rays of slightly lighter and darker paint.
  for (let i = 0; i < 420; i++) {
    const a = -2 + random() * 3.6;
    const from = random() * 0.9;
    g.strokeStyle = random() < 0.5 ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,20,0.1)';
    g.lineWidth = 0.008;
    g.beginPath();
    g.moveTo(Math.cos(a) * from, Math.sin(a) * from);
    g.lineTo(Math.cos(a) * (from + 0.16), Math.sin(a) * (from + 0.16));
    g.stroke();
  }
  if (k.band) {
    g.strokeStyle = k.band;
    g.globalAlpha = 0.8;
    g.lineWidth = 0.13;
    g.beginPath();
    for (let i = 0; i <= 12; i++) {
      const p = at(i / 12, fore ? 0.42 : 0.5);
      g.lineTo(p.x, p.y);
    }
    g.stroke();
    g.globalAlpha = 1;
  }
  // A cell near the body, veins from it to the margin.
  g.strokeStyle = k.edge;
  g.lineWidth = 0.017;
  const cell = fore ? new Vector2(0.52, 0.3) : new Vector2(0.4, -0.22);
  const veins = fore ? 7 : 6;
  for (let i = 0; i < veins; i++) {
    const to = at((i + 0.5) / veins, 0);
    const u = i / (veins - 1) - 0.5;
    const mid = new Vector2(cell.x * (1 - Math.abs(u) * 0.5), cell.y).add(new Vector2(u * (fore ? 0.12 : -0.2), u * (fore ? -0.42 : -0.12)));
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(mid.x * 0.55, mid.y * 0.75, mid.x, mid.y);
    g.quadraticCurveTo(mid.x + (to.x - mid.x) * 0.5, mid.y + (to.y - mid.y) * 0.4, to.x, to.y);
    g.stroke();
  }
  g.lineWidth = 0.022;
  g.beginPath();
  g.ellipse(cell.x * 0.62, cell.y * 0.62, 0.27, 0.085, Math.atan2(cell.y, cell.x), 0, Math.PI * 2);
  g.stroke();
  // The dark margin runs soft into the colour; the leading edge is thinner.
  g.lineWidth = 0.075;
  draw(line);
  g.closePath();
  g.stroke();
  for (const [grow, a] of [[1.5, 0.35], [1.22, 0.5], [1, 1]]) {
    g.globalAlpha = a;
    g.lineWidth = k.wide * 2 * grow;
    draw(margin);
    g.stroke();
  }
  g.globalAlpha = 1;
  if (fore && k.wide > 0.08) {
    g.beginPath();
    g.ellipse(w.line[3][0], w.line[3][1], 0.3, 0.17, 0.5, 0, Math.PI * 2);
    g.fillStyle = k.edge;
    g.fill();
    dot(new Vector2(w.line[3][0] - 0.1, w.line[3][1] - 0.1), 0.05, k.spots);
    dot(new Vector2(w.line[3][0] - 0.02, w.line[3][1] - 0.18), 0.038, k.spots);
  }
  for (let i = 0; i < veins; i++) dot(at((i + 0.5) / veins, fore ? 0.15 : 0.14), 0.024, `${k.spots}c0`);
  if (!fore && k.eyes) {
    const p = at(0.86, 0.36);
    dot(p, 0.12, k.edge);
    dot(p, 0.09, k.eyes);
    dot(p, 0.052, k.edge);
    dot(p.add(new Vector2(-0.015, 0.02)), 0.02, '#ffffff');
  }
  const root = g.createRadialGradient(0, 0, 0.02, 0, 0, 0.3);
  root.addColorStop(0, k.edge);
  root.addColorStop(1, `${k.edge}00`);
  g.fillStyle = root;
  g.fillRect(-1, -1, 3, 3);
}

const wingPaint = (): Texture =>
  painted(TILE * KINDS.length, TILE * 2, (g) => {
    KINDS.forEach((k, i) =>
      [FORE, HIND].forEach((q, row) => {
        g.save();
        g.beginPath();
        g.rect(i * TILE, row * TILE, TILE, TILE);
        g.clip();
        g.translate(i * TILE, row * TILE);
        g.scale(TILE / q.x, -TILE / (q.high - q.low));
        g.translate(0, -q.high);
        paintWing(g, k, row === 0, i + 1);
        g.restore();
      }),
    );
  });

// ---- Shapes ----

/** Four sheets, all laid out as right wings; `side` mirrors them while they flap. */
function wingShape(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  for (const side of [1, -1]) {
    [HIND, FORE].forEach((q, fore) => {
      const s = new PlaneGeometry(q.x, q.high - q.low, 9, 6);
      s.translate(q.x / 2, (q.high + q.low) / 2, 0);
      const p = s.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const [x, y] = [p.getX(i), p.getY(i)];
        p.setZ(i, 0.1 * Math.sin(Math.min(1, x) * 2.7) + 0.02 * Math.sin(x * 9 + y * 7) * x - y * y * 0.07 + fore * 0.025);
        s.attributes.uv.setY(i, s.attributes.uv.getY(i) * 0.5 + fore * 0.5);
      }
      s.computeVertexNormals();
      s.setAttribute('side', new Float32BufferAttribute(new Float32Array(p.count).fill(side), 1));
      if (side < 0) {
        const at = s.index!.array as Uint16Array;
        for (let i = 0; i < at.length; i += 3) [at[i], at[i + 1]] = [at[i + 1], at[i]];
      }
      parts.push(s);
    });
  }
  return mergeGeometries(parts);
}

function bodyShape(): BufferGeometry {
  const parts: BufferGeometry[] = [];
  const add = (g: BufferGeometry, color: string, stripe?: string): void => {
    const c = new Color(color);
    const d = new Color(stripe ?? color);
    const p = g.attributes.position;
    const out = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) (Math.sin(p.getY(i) * 62) > 0.1 ? c : d).toArray(out, i * 3);
    g.setAttribute('color', new BufferAttribute(out, 3));
    parts.push(g);
  };
  const ball = (x: number, y: number, z: number, at: [number, number, number], n = 10): BufferGeometry => new SphereGeometry(1, n, n).scale(x, y, z).translate(...at);
  add(ball(0.075, 0.17, 0.08, [0, 0.02, 0.01]), '#3a2a22');
  add(ball(0.058, 0.3, 0.058, [0, -0.36, -0.015], 12), '#2a1d18', '#7a5c40');
  add(ball(0.058, 0.055, 0.055, [0, 0.22, 0.02]), '#1d1513');
  for (const s of [1, -1]) {
    add(ball(0.03, 0.034, 0.03, [s * 0.042, 0.235, 0.035], 7), '#0a0708');
    const curve = new CatmullRomCurve3([new Vector3(s * 0.02, 0.25, 0.03), new Vector3(s * 0.09, 0.42, 0.09), new Vector3(s * 0.2, 0.6, 0.11)]);
    add(new TubeGeometry(curve, 6, 0.011, 4), '#15100f');
    add(ball(0.022, 0.034, 0.022, [s * 0.205, 0.61, 0.11], 6), '#15100f');
  }
  return mergeGeometries(parts);
}

// ---- Materials ----

function wingMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ map: wingPaint(), roughness: 0.42, metalness: 0, side: DoubleSide, alphaTest: 0.4, alphaToCoverage: true, envMapIntensity: 0.8 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float side; attribute vec4 flap; varying vec2 vWing;')
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
        vMapUv = vec2((uv.x + flap.z) / ${KINDS.length}.0, uv.y);
        vWing = vec2(position.x, flap.w);
        // The tips follow the hinge a moment later, and the hind wings follow the front ones.
        float hind = step(uv.y, 0.5);
        float turn = mix(flap.x, flap.y, smoothstep(0.0, 1.2, position.x + hind * 0.35));
        float tc = cos(turn), ts = sin(turn);`,
      )
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(side * (normal.x * tc - normal.z * ts), normal.y, normal.x * ts + normal.z * tc);')
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(side * (0.03 + position.x * tc - position.z * ts), position.y, position.x * ts + position.z * tc);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWing;')
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        float shine = smoothstep(0.04, 0.4, max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b)));
        // Underneath, the scales are duller and do not shimmer.
        if (!gl_FrontFacing) { shine *= 0.35; diffuseColor.rgb *= vec3(0.72, 0.66, 0.62); }`,
      )
      .replace(
        '#include <opaque_fragment>',
        `float tilt = 1.0 - abs(dot(normal, normalize(vViewPosition)));
        vec3 film = 0.5 + 0.5 * cos(6.2832 * (tilt * 1.15 + vWing.x * 0.22 + vWing.y + vec3(0.0, 0.33, 0.67)));
        // Light through and off the scales: the paint stays alive in a dark room, its hue slides with the beat.
        outgoingLight += diffuseColor.rgb * 0.13;
        float lit = dot(outgoingLight, vec3(0.3, 0.5, 0.2));
        outgoingLight = outgoingLight * mix(vec3(1.0), 0.55 + 0.95 * film, shine * 0.5) + film * lit * shine * tilt * 0.55;
        #include <opaque_fragment>`,
      );
  };
  return m;
}

/** Multiplies what is behind it, and leaves the mark of what is added (alpha) alone: a shadow is still the camera's picture. */
function shadowMaterial(): MeshBasicMaterial {
  const map = painted(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 31);
    for (const [at, v] of [[0, 255], [0.35, 225], [0.7, 110], [1, 0]]) r.addColorStop(at, `rgb(${v},${v},${v})`);
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  });
  // Strength, not colour.
  map.colorSpace = NoColorSpace;
  // Not `transparent`, so it is drawn before the wings above it. No depth test: the flat blob would dip into the hidden head and end in a hard line on the forehead.
  const m = new MeshBasicMaterial({ map, depthTest: false, depthWrite: false, blending: CustomBlending, blendSrc: ZeroFactor, blendDst: SrcColorFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float dark; varying float vDark;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvDark = dark;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vDark;')
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor = vec4(1.0 - vDark * diffuseColor.r * vec3(0.9, 1.0, 1.0), 1.0);');
  };
  return m;
}

interface Kit {
  wings: BufferGeometry;
  body: BufferGeometry;
  blob: BufferGeometry;
  head: BufferGeometry;
  wing: MeshStandardMaterial;
  fur: MeshStandardMaterial;
  dark: MeshBasicMaterial;
  hidden: MeshBasicMaterial;
}

let kit: Kit | null = null;

/** The head with its hair: nothing of it is seen, but what flies behind it disappears. */
const HAIR = { at: new Vector3(0, 0.1, -2.1), size: new Vector3(1.75, 2.7, 1.9) };
/** Flatter than the hair they sit on, so that no wing sinks into it. */
const HIDES = 1.4;

const kitFor = (): Kit =>
  (kit ??= {
    wings: wingShape(),
    body: bodyShape(),
    blob: new PlaneGeometry(2, 2),
    head: new SphereGeometry(1, 40, 28).scale(HAIR.size.x, HAIR.size.y, HIDES).translate(...HAIR.at.toArray()),
    wing: wingMaterial(),
    fur: new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }),
    dark: shadowMaterial(),
    hidden: new MeshBasicMaterial({ colorWrite: false }),
  });

/** The same points for everybody, with room for numbers of one's own. */
function own(g: BufferGeometry): BufferGeometry {
  const copy = new BufferGeometry();
  for (const name of Object.keys(g.attributes)) copy.setAttribute(name, g.attributes[name]);
  copy.setIndex(g.index);
  return copy;
}

// ---- Places to sit ----

interface Seat {
  at: Vector3;
  turn: Quaternion;
}

const [X, Y, Z] = [new Vector3(), new Vector3(), new Vector3()];
const basis = new Matrix4();

/** Nose along `Y`, back along `Z`; both are changed. */
function face(out: Quaternion): Quaternion {
  Y.normalize();
  Z.addScaledVector(Y, -Z.dot(Y)).normalize();
  X.crossVectors(Y, Z);
  return out.setFromRotationMatrix(basis.makeBasis(X, Y, Z));
}

/** On the hair, a little turned towards the viewer so that the wings are seen. Well inside the outline, or a nod leaves them in the air beside it. */
const HAIR_SEATS: Seat[] = (
  [
    [-0.58, 1.97, -0.5],
    [0.55, 2.02, 0.55],
    [0.06, 2.2, -0.2],
    [-1.12, 1.75, -0.25],
    [1.12, 1.78, 0.2],
  ] as const
).map(([x, y, twist]) => {
  const at = new Vector3(x, y, 0).sub(HAIR.at).divide(HAIR.size);
  at.z = Math.sqrt(1 - at.x * at.x - at.y * at.y);
  const out = at.clone().divide(HAIR.size).normalize();
  Y.set(Math.sin(twist), Math.cos(twist), 0);
  Z.copy(out).add(new Vector3(0, 0, 0.5));
  return { turn: face(new Quaternion()), at: at.multiply(HAIR.size).add(HAIR.at).add(new Vector3(0, 0, 0.14)) };
});

/** On a hand, in lengths from wrist to knuckles: along it, across it towards the outside, and a turn. */
const HAND_SEATS = [
  [0.5, -0.2, -0.35],
  [-0.2, 0.5, 0.75],
  [-1, -0.1, -0.4],
];

// ---- Flight ----

const AIR = 0;
const TO_HAIR = 1;
const ON_HAIR = 2;
const TO_HAND = 3;
const ON_HAND = 4;

interface Fly {
  at: Vector3;
  speed: Vector3;
  turn: Quaternion;
  state: number;
  /** Seconds in this state, and how many it may take. */
  since: number;
  stay: number;
  /** Which seat: in the hair 0..4, on the hands hand * 3 + place. */
  seat: number;
  size: number;
  seed: number;
  beat: number;
  beats: number;
  flapping: number;
  angle: number;
  way: number;
  pace: number;
  wide: number;
  deep: number;
  mid: number;
  lean: number;
}

const between = (a: number, b: number): number => a + Math.random() * (b - a);
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const ease = (v: number): number => {
  const k = clamp(v, 0, 1);
  return k * k * (3 - 2 * k);
};

const goal = new Vector3();
const pull = new Vector3();
const goalTurn = new Quaternion();
const spot = new Vector3();
const wide = new Vector3();
const place = new Matrix4();

/** Where every wearer's face was last seen, in the mirror: a flock keeps off the neighbours' faces too. */
const faces: { x: number; y: number; r: number; t: number }[] = [];

export function makeFluturi(slot: number): Worn {
  const mine = { x: 0, y: 0, r: 0.1, t: -9 };
  faces[slot] = mine;
  const k = kitFor();
  const root = new Group();
  const head = new Mesh(k.head, k.hidden);
  head.renderOrder = -5;
  /** Takes the head's turn back out: the air does not turn with it. */
  const air = new Group();
  const wings = new InstancedMesh(own(k.wings), k.wing, MANY);
  const bodies = new InstancedMesh(k.body, k.fur, MANY);
  const shadows = new InstancedMesh(own(k.blob), k.dark, MANY);
  shadows.renderOrder = -4;
  const flap = new InstancedBufferAttribute(new Float32Array(MANY * 4), 4).setUsage(DynamicDrawUsage);
  const dark = new InstancedBufferAttribute(new Float32Array(MANY), 1).setUsage(DynamicDrawUsage);
  wings.geometry.setAttribute('flap', flap);
  shadows.geometry.setAttribute('dark', dark);
  for (const m of [wings, bodies, shadows]) {
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(DynamicDrawUsage);
  }
  air.add(shadows, wings, bodies);
  root.add(head, air);

  const flies: Fly[] = FLOCKS[slot % FLOCKS.length].map((kind, i) => {
    const seed = (i * 0.618 + slot * 0.31) % 1;
    flap.setZ(i, kind);
    flap.setW(i, seed);
    return {
      at: new Vector3(),
      speed: new Vector3(),
      turn: new Quaternion(),
      state: AIR,
      since: 0,
      stay: 0,
      seat: -1,
      size: [1, 0.86, 1.08, 0.78, 0.94, 0.84, 0.72][i],
      seed,
      beat: seed * 6,
      beats: 5.6 + seed * 1.9,
      flapping: 1,
      angle: 0,
      way: i % 2 ? 1 : -1,
      pace: 0.62 + seed * 0.3,
      wide: 3.1 + ((i * 0.37) % 1) * 1.5,
      deep: 2.5 + seed * 0.7,
      mid: 0,
      lean: 0,
    };
  });
  /** Who sits in the hair and on the hands. */
  const hair = new Int8Array(HAIR_SEATS.length).fill(-1);
  const hands = new Int8Array(6).fill(-1);
  const raised = [0, 0];
  const lowered = [9, 9];
  let who = -1;
  let last = -9;
  let eyeX = 0;
  let eyeY = 0;
  let shown = 0;
  let rush = 0;

  /** Where its round has got to, into `goal`. */
  const ring = (f: Fly, t: number): Vector3 => {
    const s = Math.sin(f.angle);
    return goal.set(
      Math.cos(f.angle) * f.wide + 0.3 * Math.sin(t * 1.3 + f.seed * 40),
      f.mid + f.lean * s + 0.4 * Math.sin(f.angle * 2 + f.seed * 9) + 0.22 * Math.sin(t * 2.1 + f.seed * 23),
      -1.9 + s * f.deep,
    );
  };

  const go = (f: Fly, state: number, stay: number): void => {
    if ((f.state === TO_HAIR || f.state === ON_HAIR) && state !== ON_HAIR) hair[f.seat] = -1;
    f.state = state;
    f.since = 0;
    f.stay = stay;
  };

  /** Everyone somewhere on their round, two already in the hair. */
  const reset = (p: Person | null, t: number): void => {
    hair.fill(-1);
    hands.fill(-1);
    raised[0] = raised[1] = 0;
    lowered[0] = lowered[1] = 9;
    shown = rush = 0;
    if (p) {
      who = p.id;
      eyeX = p.head.eyeX;
      eyeY = p.head.eyeY;
    }
    for (let i = 0; i < MANY; i++) {
      const f = flies[i];
      f.state = AIR;
      f.since = 0;
      f.stay = between(3, 12);
      f.angle = (i / MANY) * Math.PI * 2 + slot;
      // In front they pass over the forehead or under the chin, never long before the eyes; behind, always above the shoulders.
      const under = i % 3 === 1;
      f.mid = under ? -1.1 : 2.1 + f.seed * 0.6;
      f.lean = under ? -2.9 : 0.8 + f.seed * 0.6;
      f.at.copy(ring(f, t));
      f.speed.set(0, 0, 0);
      f.turn.identity();
      if (i === 0 || i === 2) {
        f.seat = i === 0 ? slot % 2 : 3 + ((slot + 1) % 2);
        hair[f.seat] = i;
        f.state = ON_HAIR;
        f.since = 1;
        f.stay = 4 + i * 2;
        f.flapping = 0;
        f.at.copy(HAIR_SEATS[f.seat].at);
        f.turn.copy(HAIR_SEATS[f.seat].turn);
      }
    }
  };

  /** The free butterfly nearest to `spot`. */
  const nearest = (): number => {
    let best = -1;
    let least = 1e9;
    for (let i = 0; i < MANY; i++) {
      const f = flies[i];
      if (f.state >= TO_HAND) continue;
      const d = f.at.distanceTo(spot) + (f.state === ON_HAIR ? 1.5 : 0);
      if (d < least) {
        least = d;
        best = i;
      }
    }
    return best;
  };

  /** Where a seat on a hand is, in head units from the eyes: into `spot`, and how to sit there into `goalTurn`. */
  const onHand = (p: Person, seat: number): void => {
    const h = p.hands[seat >= 3 ? 1 : 0];
    const [along, across, twist] = HAND_SEATS[seat % 3];
    const r = Math.max(0.01, p.head.eyeR);
    // A hand that looks short must still have room for three.
    const long = clamp(h.size, r * 1.4, r * 2.2);
    const out = h.x > p.head.eyeX ? 1 : -1;
    const lean = clamp(h.lean, -1, 1);
    const sin = Math.sin(lean);
    const cos = Math.cos(lean);
    const x = h.x + long * (sin * along + cos * across * out);
    const y = h.y + long * (cos * along - sin * across * out);
    const z = 1.1;
    // Nearer to the eye than the picture, so moved towards its middle as much.
    const here = 1 - 1 / EYE_Z;
    const there = here - (z * r * here) / EYE_Z;
    spot.set((x * there - p.head.eyeX * here) / (r * here), (y * there - p.head.eyeY * here) / (r * here), z);
    Y.set(Math.sin(lean + twist * out), Math.cos(lean + twist * out), 0.12);
    Z.set(out * 0.22, 0.12, 1);
    face(goalTurn);
  };

  const pose = (f: Fly, i: number, t: number, grown: number): void => {
    const landed = f.state === ON_HAIR || f.state === ON_HAND;
    const slow = ease(0.5 + 0.5 * Math.sin(t * (0.95 + f.seed * 0.5) + f.seed * 17));
    const calm = landed ? 0.14 + 0.95 * slow : 0.2 + 0.05 * Math.sin(t * 8 + f.seed * 9);
    flap.setX(i, calm + (0.34 + 0.95 * Math.sin(f.beat) - calm) * f.flapping);
    flap.setY(i, calm + (0.34 + 1.05 * Math.sin(f.beat - 0.75) - calm) * f.flapping);
    const size = f.size * grown;
    spot.copy(f.at);
    // Each downstroke lifts the body.
    spot.y -= 0.13 * Math.sin(f.beat - 0.4) * f.flapping;
    place.compose(spot, f.turn, wide.setScalar(size));
    wings.setMatrixAt(i, place);
    bodies.setMatrixAt(i, place);
    spot.set(f.at.x + 0.1, f.at.y - 0.26, f.at.z);
    place.compose(spot, f.turn, wide.set(size * (0.45 + 0.7 * Math.cos(flap.getX(i))), size * 1.05, 1));
    shadows.setMatrixAt(i, place);
    dark.setX(i, landed ? ease(f.since / 0.35) * 0.68 : 0);
  };

  const upload = (): void => {
    wings.instanceMatrix.needsUpdate = bodies.instanceMatrix.needsUpdate = shadows.instanceMatrix.needsUpdate = true;
    flap.needsUpdate = dark.needsUpdate = true;
  };

  reset(null, 0);
  for (let i = 0; i < MANY; i++) pose(flies[i], i, 0, 1);

  return {
    root,
    act(p, t, dt) {
      const h = p.head;
      const r = Math.max(0.01, h.eyeR);
      // After a break they start afresh instead of rushing after a head that is somewhere else.
      if (p.id !== who || dt <= 0 || dt > 0.7 || t - last > 1.2) reset(p, t);
      last = t;
      if (dt <= 0) shown = 9;
      const step = clamp(dt, 0, 0.09);
      shown += step;
      air.quaternion.copy(root.quaternion).invert();

      // They hang in the room: when the head moves they are left behind and then follow.
      const dx = clamp((h.eyeX - eyeX) / r, -2.5, 2.5);
      const dy = clamp((h.eyeY - eyeY) / r, -2.5, 2.5);
      // One jumpy reading of the face is not a shaken head.
      if (step > 0) rush += (Math.hypot(dx, dy) / step - rush) * (1 - Math.exp(-step / 0.2));
      eyeX = h.eyeX;
      eyeY = h.eyeY;
      if (h.eyes > 0.5) {
        mine.x = eyeX;
        mine.y = eyeY;
        mine.r = r;
        mine.t = t;
      }
      // How far from the middle of the round glass a whole butterfly still shows.
      const rim = Math.max(0.6, 0.95 - r * 0.9);

      for (let side = 0; side < 2; side++) {
        const hand = p.hands[side];
        const other = p.hands[1 - side];
        // Not on a hand before the face, and two hands together are one place to land.
        const clear = Math.hypot(hand.x - h.eyeX, hand.y - h.eyeY + r * 0.8) > r * (raised[side] > 0 ? 2.6 : 3.2);
        const alone = side === 0 || !other.up || Math.hypot(hand.x - other.x, hand.y - other.y) > hand.size;
        const inside = Math.hypot(hand.x, hand.y) < (raised[side] > 0 ? 0.98 : 0.9);
        const up = hand.up && clear && alone && inside;
        raised[side] = up ? raised[side] + step : 0;
        lowered[side] = up ? 0 : lowered[side] + step;
        // With both hands up one gets three and the other two, so some still fly.
        const want = hands[(1 - side) * 3 + 2] >= 0 ? 2 : 3;
        for (let n = 0; n < 3; n++) {
          const seat = side * 3 + n;
          const sits = hands[seat];
          if (sits >= 0 && lowered[side] > 0.35 + n * 0.3) {
            hands[seat] = -1;
            go(flies[sits], AIR, between(5, 12));
            flies[sits].speed.set(between(-1, 1), 3.2, 0.6);
          } else if (sits < 0 && n < want && raised[side] > n * 0.35) {
            onHand(p, seat);
            const i = nearest();
            if (i < 0) continue;
            go(flies[i], TO_HAND, 9);
            flies[i].seat = seat;
            hands[seat] = i;
          }
        }
      }

      let resting = 0;
      for (let n = 0; n < hair.length; n++) if (hair[n] >= 0) resting++;

      for (let i = 0; i < MANY; i++) {
        const f = flies[i];
        f.since += step;
        f.beat += step * f.beats * Math.PI * 2;
        if (f.state === AIR) {
          f.angle += f.way * f.pace * step;
          if (f.since > f.stay) {
            const n = Math.floor(Math.random() * hair.length);
            if (resting < 2 && hair[n] < 0) {
              go(f, TO_HAIR, 9);
              f.seat = n;
              hair[n] = i;
              resting++;
            } else f.stay = f.since + between(1, 4);
          }
        } else if (f.state === ON_HAIR && (f.since > f.stay || rush > 16)) {
          go(f, AIR, between(6, 14));
          // Back onto the round from where it sat.
          f.angle = Math.atan2(0.4, f.at.x);
          f.speed.set(f.at.x * 0.8, 2.6, 1.2);
        }

        if (f.state === AIR) {
          ring(f, t);
          const x = eyeX + goal.x * r;
          const y = eyeY + goal.y * r;
          const d = Math.hypot(x, y);
          if (d > rim) {
            goal.x = ((x * rim) / d - eyeX) / r;
            goal.y = ((y * rim) / d - eyeY) / r;
          }
        } else if (f.state <= ON_HAIR) {
          const seat = HAIR_SEATS[f.seat];
          goal.copy(seat.at).applyQuaternion(root.quaternion);
          goalTurn.multiplyQuaternions(root.quaternion, seat.turn);
        } else {
          onHand(p, f.seat);
          goal.copy(spot);
        }

        if (f.state === TO_HAIR || f.state === TO_HAND || f.state === AIR) {
          f.at.x -= dx * 0.8;
          f.at.y -= dy * 0.8;
          const far = f.at.distanceTo(goal);
          if (f.state !== AIR && far < 0.4) go(f, f.state === TO_HAIR ? ON_HAIR : ON_HAND, between(5, 10));
          else {
            const strong = f.state === AIR ? 5 : 9 + f.since * 5;
            pull.copy(goal);
            // Come in from above and in front, as if to land.
            if (f.state !== AIR) {
              pull.y += Math.min(0.9, Math.max(0, far - 0.6) * 0.3);
              pull.z += Math.min(0.7, Math.max(0, far - 0.6) * 0.25);
            }
            pull.sub(f.at);
            const long = pull.length();
            if (long > 3.5) pull.multiplyScalar(3.5 / long);
            f.speed.addScaledVector(pull, strong * step).multiplyScalar(Math.exp(-1.75 * Math.sqrt(strong) * step));
            f.at.addScaledVector(f.speed, step);
            // Round the head, not through it.
            pull.copy(f.at).sub(HAIR.at).divide(HAIR.size);
            const deep = pull.length();
            if (deep < 1.12 && deep > 0.01) f.at.addScaledVector(pull.divideScalar(deep), (1.12 - deep) * Math.min(1, step * 9) * 1.8);
            // A neighbour's face hides none of these, so there it counts at any depth, also on the way to a seat.
            for (let n = 0; n < faces.length && (f.state === AIR || far > 1.6); n++) {
              const o = faces[n];
              if (!o || o === mine || Math.abs(t - o.t) > 0.3) continue;
              const big = o.r / r;
              const room = 1.4 * big + 1;
              const ox = (f.at.x - (o.x - eyeX) / r) / room;
              const oy = (f.at.y - (o.y - eyeY) / r + 0.5 * big) / room;
              const by = Math.hypot(ox, oy);
              if (by < 1 && by > 0.01) {
                f.speed.x += (ox / by) * (1 - by) * 32 * room * step;
                f.speed.y += (oy / by) * (1 - by) * 32 * room * step;
              }
            }
            if (f.state === AIR) {
              // Nobody's eyes or smile stay covered.
              const x = f.at.x / 2.4;
              const y = (f.at.y + 0.5) / 2.5;
              const near = Math.hypot(x, y);
              if (f.at.z > HAIR.at.z && near < 1 && near > 0.01) {
                f.speed.x += (x / near) * (1 - near) * 34 * step;
                f.speed.y += (y / near) * (1 - near) * 34 * step;
              }
              // And they keep out of each other's wings.
              for (let n = 0; n < MANY; n++) {
                if (n === i) continue;
                pull.copy(f.at).sub(flies[n].at);
                pull.z *= 0.4;
                const gap = pull.length();
                if (gap < 2.2 && gap > 0.01) f.speed.addScaledVector(pull.divideScalar(gap), (2.2 - gap) * 9 * step);
              }
            }
            Y.set(f.speed.x * 0.4, 1 + f.speed.y * 0.2, f.speed.z * 0.12);
            Z.set(f.speed.x * -0.12 + 0.4 * Math.sin(t * 1.9 + f.seed * 31), 0.35, 1);
            f.turn.slerp(face(goalTurn), 1 - Math.exp(-step * 7));
          }
        }
        const landed = f.state === ON_HAIR || f.state === ON_HAND;
        if (landed) {
          // Once its feet are down it belongs to the hair or the hand.
          const grip = f.since > 0.4 ? 1 : 1 - Math.exp(-step * (9 + f.since * 60));
          f.at.lerp(goal, grip);
          f.turn.slerp(goalTurn, grip);
          f.speed.set(0, 0, 0);
        }

        const glides = f.state === AIR && Math.sin(t * 0.85 + f.seed * 25) > 0.45;
        f.flapping += ((landed || glides ? 0 : 1) - f.flapping) * (1 - Math.exp(-step * 7));

        // Small people in the picture get somewhat larger ones, or they would be confetti.
        const grown = ease((shown - i * 0.12) / 0.5) * ease(h.eyes) * clamp(0.09 / r, 1, 1.5);
        pose(f, i, t, Math.max(0.001, grown));
      }
      upload();
    },
  };
}
