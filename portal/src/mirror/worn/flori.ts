/** A hand-made festival crown of flowers on the hair, with glitter and small gems beside the eyes. A smile lights the petals and lets a few fall. */
import {
  BufferGeometry,
  Color,
  CustomBlending,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OneFactor,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  ZeroFactor,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sunlight } from '../props.ts';
import type { Worn } from '../worn.ts';

const { PI, sin, cos, sqrt, exp, abs, min, max } = Math;
const TAU = PI * 2;
const clamp = (v: number, a: number, b: number) => max(a, min(b, v));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const step = (a: number, b: number, v: number) => {
  const k = clamp((v - a) / (b - a), 0, 1);
  return k * k * (3 - 2 * k);
};

/** Always the same numbers, so the crown is the same every evening. */
function dice(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What a point is dyed with: a pair of colours, deep and light, in the palette. */
const DYES = ['peony', 'rose', 'second', 'daisy', 'daisyEye', 'anemone', 'anemoneEye', 'small', 'smallEye', 'leaf', 'leaf2', 'berry', 'bud', 'twig'] as const;
type Dye = (typeof DYES)[number];
type Palette = Record<Dye, [string, string]>;

const green: Pick<Palette, 'leaf' | 'leaf2' | 'twig' | 'anemoneEye'> = { leaf: ['#1f4a24', '#7fb04a'], leaf2: ['#3a6357', '#a9cbb0'], twig: ['#3d2c1a', '#7a5a35'], anemoneEye: ['#0d0a1e', '#3a2c5c'] };
const PALETTES: Palette[] = [
  // Sunset: coral, magenta, cream.
  { ...green, peony: ['#c01850', '#ff8fb0'], rose: ['#d8401c', '#ffb37a'], second: ['#f0a070', '#fff0dc'], daisy: ['#f2d9e6', '#ffffff'], daisyEye: ['#b86a08', '#ffcf2e'], anemone: ['#7a3cc0', '#d0a4ff'], small: ['#e88a10', '#ffe06a'], smallEye: ['#a03a10', '#ff9a3a'], berry: ['#7a0418', '#e02038'], bud: ['#d8c8e8', '#ffffff'] },
  // Dusk: violet, blue, butter.
  { ...green, peony: ['#6a2cb8', '#d3a2ff'], rose: ['#e0a020', '#fff0a0'], second: ['#c03a98', '#ffb4e2'], daisy: ['#dfe4ff', '#ffffff'], daisyEye: ['#b86a08', '#ffcf2e'], anemone: ['#2a50c8', '#9cc4ff'], small: ['#f2f0ff', '#ffffff'], smallEye: ['#c08a10', '#ffd84a'], berry: ['#1a1a58', '#4a5cc8'], bud: ['#8a5cd0', '#d8c0ff'] },
  // Noon: poppy red, orange, yellow, white.
  { ...green, peony: ['#e07808', '#ffd250'], rose: ['#b01020', '#ff6a50'], second: ['#e8c8a8', '#fffaf0'], daisy: ['#f4ecd8', '#ffffff'], daisyEye: ['#a85a08', '#ffc21e'], anemone: ['#c81a18', '#ff7a58'], small: ['#2f62c8', '#a0c8ff'], smallEye: ['#c8a010', '#fff08a'], berry: ['#a83c04', '#ff8a1e'], bud: ['#e8e0b0', '#ffffff'] },
  // Garden at night: wine, blush, white.
  { ...green, peony: ['#e59aa8', '#fff0ee'], rose: ['#6c0a2c', '#d84a70'], second: ['#d8688c', '#ffc6d2'], daisy: ['#f0e6ea', '#ffffff'], daisyEye: ['#b07818', '#ffd65a'], anemone: ['#e4dcee', '#ffffff'], small: ['#b060d0', '#ecc0ff'], smallEye: ['#c8a010', '#fff08a'], berry: ['#3a0418', '#a01440'], bud: ['#e8c8d0', '#ffffff'] },
];

interface Paint {
  dye: Dye;
  /** How much the part bends on a sudden move, how rough it is, how much it glows with a smile. */
  flex: number;
  rough: number;
  glow: number;
}

/** Collects sheets and beads into one mesh. */
class Bouquet {
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly made: number[] = [];
  private readonly dye: number[] = [];
  private readonly index: number[] = [];
  private readonly v = new Vector3();
  private readonly onHair: boolean;

  constructor(onHair: boolean) {
    this.onHair = onHair;
  }

  /** Deep inside the crown little light arrives. */
  private buried(v: Vector3): number {
    return this.onHair ? mix(0.52, 1, step(1.0, 1.22, sqrt((v.x / HAIR.x) ** 2 + ((v.y + 0.1) / HAIR.y) ** 2 + ((v.z - CENTRE_Z) / HAIR.z) ** 2))) : 1;
  }

  /** `at` fills a point from u -1..1, v 0..1 and returns where it lies between the two colours and how much light reaches it. */
  sheet(cols: number, rows: number, m: Matrix4, paint: Paint, at: (u: number, v: number, out: Vector3) => [number, number]): void {
    const { pos: p, nor: n, index } = this;
    const first = p.length / 3;
    const dye = DYES.indexOf(paint.dye);
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const [tone, light] = at((i / cols) * 2 - 1, j / rows, this.v);
        this.v.applyMatrix4(m);
        p.push(this.v.x, this.v.y, this.v.z);
        n.push(0, 0, 0);
        this.made.push(paint.flex, paint.rough, paint.glow);
        this.dye.push(dye, tone, light * this.buried(this.v));
        if (i < cols && j < rows) {
          const a = first + j * (cols + 1) + i;
          index.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1);
        }
      }
    for (let k = index.length - cols * rows * 6; k < index.length; k += 3) {
      const [a, b, c] = [index[k] * 3, index[k + 1] * 3, index[k + 2] * 3];
      const [ux, uy, uz] = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]];
      const [wx, wy, wz] = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]];
      for (const q of [a, b, c]) {
        n[q] += uy * wz - uz * wy;
        n[q + 1] += uz * wx - ux * wz;
        n[q + 2] += ux * wy - uy * wx;
      }
    }
  }

  /** A small ball, dark where it sits against the crown. */
  bead(ball: BufferGeometry, at: Vector3, r: number, paint: Paint, up: Vector3): void {
    const b = ball.attributes.position;
    const dye = DYES.indexOf(paint.dye);
    for (let i = 0; i < b.count; i++) {
      const v = this.v.set(b.getX(i), b.getY(i), b.getZ(i)).normalize();
      const high = v.dot(up) * 0.5 + 0.5;
      this.index.push(this.pos.length / 3);
      this.nor.push(v.x, v.y, v.z);
      this.pos.push(at.x + v.x * r, at.y + v.y * r, at.z + v.z * r);
      this.made.push(paint.flex, paint.rough, paint.glow);
      this.dye.push(dye, high, 0.45 + high * 0.6);
    }
  }

  /** The same shape in every palette: only the colours are kept apart. */
  finish(): BufferGeometry[] {
    const base = new BufferGeometry();
    base.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    base.setAttribute('normal', new Float32BufferAttribute(this.nor, 3));
    base.normalizeNormals();
    base.setAttribute('made', new Float32BufferAttribute(this.made, 3));
    base.setIndex(this.index);
    return PALETTES.map((p) => {
      const pairs = DYES.map((d) => p[d].map((c) => new Color(c)));
      const color = new Float32Array(this.dye.length);
      const c = new Color();
      for (let i = 0; i < this.dye.length; i += 3) {
        const [deep, pale] = pairs[this.dye[i]];
        c.copy(deep).lerp(pale, clamp(this.dye[i + 1], 0, 1)).multiplyScalar(this.dye[i + 2]);
        color[i] = c.r;
        color[i + 1] = c.g;
        color[i + 2] = c.b;
      }
      const g = new BufferGeometry();
      for (const name of ['position', 'normal', 'made']) g.setAttribute(name, base.attributes[name]);
      g.setIndex(base.index);
      g.setAttribute('color', new Float32BufferAttribute(color, 3));
      return g;
    });
  }
}

interface Petal {
  around: number;
  /** Lean from the flower's axis at the root, and how much more of it at the tip, radians. */
  open: number;
  curl: number;
  long: number;
  wide: number;
  cup: number;
  ruffle?: number;
  root?: number;
  notch?: number;
  /** Colour at the root and the tip, and light at the root. */
  tone: [number, number];
  shade: number;
}

/** A petal round an axis along +y: it grows along an arc, cupped across, with a wavy edge. */
function petal(o: Petal, out: Vector3, u: number, v: number): [number, number] {
  const { open, long } = o;
  const s = v * (1 - 0.2 * u * u - (o.notch ?? 0) * exp(-u * u * 9) * v);
  const k = abs(o.curl) < 0.01 ? 0.01 : o.curl;
  const lean = open + k * s;
  const reach = ((cos(open) - cos(lean)) / k) * long + (o.root ?? 0);
  const rise = ((sin(lean) - sin(open)) / k) * long;
  const w = o.wide * sin(PI * (0.1 + 0.62 * v));
  const lift = o.cup * w * u * u + (o.ruffle ?? 0) * sin(u * 5 + o.around * 7) * v * v;
  const r = reach - cos(lean) * lift;
  const side = u * w;
  const [c, d] = [cos(o.around), sin(o.around)];
  out.set(r * c - side * d, rise + sin(lean) * lift, r * d + side * c);
  return [mix(o.tone[0], o.tone[1], v), mix(o.shade, 1.08, v ** 0.8) * (1 - 0.1 * u * u)];
}

type Kind = 'peony' | 'second' | 'rose' | 'daisy' | 'anemone' | 'small';

const CENTRE_Z = -1.92;
/** The hair the crown rests on. */
const HAIR = { x: 1.56, y: 2.75, z: 1.84 };

/** The line of the crown: 0 is the middle of the forehead, positive to the right, lower at the back. */
function ring(a: number, out: Vector3): Vector3 {
  return out.set(sin(a) * 1.46, 1.3 + 0.52 * cos(a) + 0.05 * sin(a * 3 + 1), CENTRE_Z + cos(a) * 1.68);
}

/** Angle in degrees, kind, size, height off the line, turn upwards. */
const FLOWERS: [number, Kind, number, number, number][] = [
  [-36, 'peony', 0.68, 0.06, 0.28],
  [2, 'rose', 0.5, 0.1, 0.34],
  [35, 'second', 0.58, 0.04, 0.3],
  [-70, 'daisy', 0.52, 0.04, 0.3],
  [66, 'anemone', 0.54, 0.02, 0.28],
  [-98, 'rose', 0.42, 0.08, 0.4],
  [98, 'peony', 0.46, 0.08, 0.4],
  [-130, 'anemone', 0.42, 0, 0.2],
  [132, 'daisy', 0.42, 0, 0.2],
  [166, 'second', 0.42, 0, 0.2],
  [-164, 'daisy', 0.36, 0, 0.2],
  // Small ones in the gaps, above and below the line.
  [-14, 'daisy', 0.31, 0.44, 0.75],
  [17, 'anemone', 0.32, 0.46, 0.8],
  [-16, 'small', 0.23, -0.3, -0.1],
  [18, 'small', 0.25, -0.28, -0.05],
  [13, 'small', 0.17, -0.42, -0.2],
  [52, 'small', 0.24, 0.42, 0.7],
  [50, 'daisy', 0.28, -0.32, -0.1],
  [-55, 'small', 0.27, 0.46, 0.7],
  [-54, 'small', 0.22, -0.32, -0.1],
  [-84, 'small', 0.22, -0.2, 0],
  [82, 'small', 0.24, 0.4, 0.6],
  [82, 'small', 0.2, -0.2, 0],
  [-85, 'small', 0.22, 0.42, 0.6],
  [114, 'small', 0.24, -0.2, 0],
  [-115, 'small', 0.24, 0.24, 0.4],
  [149, 'small', 0.24, 0.1, 0.2],
  [-147, 'small', 0.24, 0.1, 0.2],
];
const BERRIES = [-0.33, 0.33, -0.95, 0.86, -1.25, 1.42, -1.9, 1.98, 2.6, -2.5, 3.1];
const SPRIGS = [-0.18, 0.2, -0.62, 0.6, -1.0, 1.05, -1.5, 1.55, 2.2, -2.2, 2.8, -2.8];

function bouquet(): BufferGeometry[] {
  const rnd = dice(41);
  const b = new Bouquet(true);
  const near = (v: number, by: number) => v * (1 + (rnd() * 2 - 1) * by);
  const up = new Vector3(0, 1, 0);
  const one = new Vector3(1, 1, 1);
  const at = new Vector3();
  const out = new Vector3();
  const along = new Vector3();
  const side = new Vector3();
  const dot = new Vector3();
  const m = new Matrix4();
  const q = new Quaternion();
  const spin = new Quaternion();
  const ball = new IcosahedronGeometry(1, 1);
  const grain = new IcosahedronGeometry(1, 0);
  const outward = (a: number, tilt: number) => out.set(sin(a), tilt, cos(a) * 0.95).normalize();

  const petals = (n: number, paint: Paint, cols: number, rows: number, shape: (i: number, t: number) => Petal) => {
    for (let i = 0; i < n; i++) {
      const p = shape(i, i / (n - 1));
      // No two petals catch the same light.
      const own = near(1, 0.09);
      b.sheet(cols, rows, m, paint, (u, v, o) => {
        const [tone, light] = petal(p, o, u, v);
        return [tone, light * own];
      });
    }
  };
  /** The round middle of a flower, rough with pollen. */
  const eye = (r: number, high: number, dye: Dye, flex: number) => {
    b.sheet(10, 3, m, { dye, flex, rough: 0.85, glow: 0.4 }, (u, v, o) => {
      const a = u * PI;
      const bump = 1 + 0.1 * sin(a * 5 + v * 9);
      o.set(cos(a) * sin(v * 1.5) * r * bump, cos(v * 1.5) * high + r * 0.25, sin(a) * sin(v * 1.5) * r * bump);
      return [0.95 - v * 0.75 + 0.2 * sin(a * 5), 1.1 - v * 0.5];
    });
  };

  for (const [deg, kind, r, high, tilt] of FLOWERS) {
    const a = (deg * PI) / 180;
    ring(a, at);
    outward(a, tilt);
    at.y += high;
    at.addScaledVector(out, high ? 0.04 + r * 0.1 : 0.1);
    q.setFromUnitVectors(up, out).multiply(spin.setFromAxisAngle(up, rnd() * TAU));
    m.compose(at, q, one);
    const flex = 0.6 + r * 0.5;
    const soft: Paint = { dye: kind, flex, rough: 0.62, glow: 1 };
    const turn = 2.39996;
    if (kind === 'peony' || kind === 'second')
      petals(r > 0.55 ? 25 : 19, soft, 4, 5, (i, t) => ({
        around: i * turn + rnd() * 0.3,
        open: near(0.12 + 1.2 * t ** 0.85, 0.07),
        curl: mix(-0.9, 0.3, t),
        long: near(r * mix(0.55, 1, t ** 0.8), 0.08),
        wide: near(r * mix(0.24, 0.5, t), 0.08),
        cup: 0.4,
        ruffle: r * 0.07,
        tone: [0, mix(0.35, 1, t)],
        shade: mix(0.3, 0.42, t),
      }));
    else if (kind === 'rose')
      petals(17, soft, 4, 5, (i, t) => ({
        around: i * turn,
        open: near(0.02 + t, 0.06),
        curl: mix(-0.75, 0.85, t * t),
        long: r * mix(0.72, 1.02, t),
        wide: r * mix(0.26, 0.64, t ** 0.7),
        cup: mix(0.75, 0.3, t),
        root: r * 0.04,
        tone: [0, mix(0.4, 1, t)],
        shade: 0.26,
      }));
    else if (kind === 'daisy') {
      const n = r > 0.35 ? 15 : 11;
      petals(n, soft, 2, 4, (i) => ({
        around: (i / n) * TAU + rnd() * 0.12,
        open: near(1.18 + (i % 2) * 0.16, 0.04),
        curl: near(0.28, 0.4),
        long: near(r, 0.07),
        wide: r * 0.185,
        cup: 0.25,
        root: r * 0.1,
        tone: [0, 1],
        shade: 0.55,
      }));
      eye(r * 0.3, r * 0.2, 'daisyEye', flex);
    } else if (kind === 'anemone') {
      petals(9, soft, 4, 4, (i) => ({
        around: (i / 9) * TAU * 2 + (i > 4 ? 0.35 : 0),
        open: i > 4 ? 0.95 : 1.15,
        curl: 0.25,
        long: near(r * (i > 4 ? 0.9 : 1), 0.05),
        wide: r * 0.42,
        cup: 0.35,
        ruffle: r * 0.04,
        root: r * 0.06,
        tone: [0.95, 0.45],
        shade: 0.75,
      }));
      eye(r * 0.2, r * 0.2, 'anemoneEye', flex);
      for (let i = 0; i < 12; i++) {
        const round = (i / 12) * TAU + rnd() * 0.3;
        const far = near(r * 0.33, 0.12);
        b.bead(grain, dot.set(cos(round) * far, near(r * 0.22, 0.2), sin(round) * far).applyMatrix4(m), r * 0.035, { dye: 'anemoneEye', flex, rough: 0.8, glow: 0 }, out);
      }
    } else {
      petals(5, soft, 4, 3, (i) => ({
        around: (i / 5) * TAU + rnd() * 0.15,
        open: near(1.05, 0.08),
        curl: 0.35,
        long: near(r, 0.08),
        wide: r * 0.46,
        cup: 0.3,
        root: r * 0.06,
        notch: 0.16,
        tone: [0.25, 1],
        shade: 0.78,
      }));
      eye(r * 0.22, r * 0.16, 'smallEye', flex);
    }
  }

  // Leaves lie along the crown and stick out on both sides of it, as bound by hand.
  for (let i = 0; i < 46; i++) {
    const a = ((i + rnd() * 0.7) / 46) * TAU;
    const dir = rnd() < 0.5 ? -1 : 1;
    // None hangs at the sides, before the eyes of a turned head.
    const top = i % 3 > 0 || abs(sin(a)) > 0.75;
    ring(a, at);
    outward(a, 0.1);
    along
      .set(cos(a) * dir, 0, -sin(a) * dir)
      .multiplyScalar(near(0.75, 0.3))
      .addScaledVector(up, top ? near(0.85, 0.3) : near(-0.5, 0.3))
      .addScaledVector(out, near(0.16, 0.8))
      .normalize();
    side.crossVectors(along, out).normalize();
    out.crossVectors(side, along).normalize();
    m.makeBasis(side, along, out).setPosition(at);
    const long = near(top ? 0.98 : 0.78, 0.18);
    const wide = long * near(i % 2 ? 0.21 : 0.26, 0.15);
    const bend = near(0.3, 0.6);
    const own = near(1, 0.16);
    b.sheet(4, 6, m, { dye: i % 2 ? 'leaf' : 'leaf2', flex: 0.8, rough: 0.5, glow: 0.12 }, (u, v, o) => {
      const w = wide * sin(PI * min(1, 0.04 + v * 0.96)) ** 0.75;
      o.set(u * w, v * long, abs(u) * w * 0.5 - bend * v * v * long + 0.02 * sin(v * 14) * abs(u));
      // The vein is paler than the blade.
      return [0.35 + 0.45 * v + (abs(u) < 0.1 ? 0.35 : 0), mix(0.4, 1.05, v) * own];
    });
  }

  // Berries in threes, and airy sprigs of buds.
  BERRIES.forEach((a, i) => {
    for (let k = 0; k < 3; k++) {
      const t = a + (k - 1) * 0.085 + rnd() * 0.03;
      ring(t, at);
      outward(t, 0.2);
      at.addScaledVector(out, 0.24 + rnd() * 0.12);
      at.y += (i % 2 ? 0.36 : abs(a) > 0.8 ? -0.2 : -0.36) + (k === 1 ? 0.12 : 0);
      b.bead(ball, at, near(0.095, 0.15), { dye: 'berry', flex: 1, rough: 0.16, glow: 0.15 }, out);
    }
  });
  m.identity();
  for (const middle of SPRIGS) {
    const a = middle + rnd() * 0.08;
    ring(a, at);
    outward(a, 0.2);
    along.set(cos(a) * (rnd() - 0.5) * 1.1, 1, -sin(a) * (rnd() - 0.5)).addScaledVector(out, 0.35 + rnd() * 0.3).normalize();
    const long = near(0.86, 0.12);
    side.crossVectors(along, out).normalize().multiplyScalar(0.012);
    b.sheet(1, 3, m, { dye: 'leaf2', flex: 1.1, rough: 0.7, glow: 0 }, (u, v, o) => {
      o.copy(at).addScaledVector(along, v * long).addScaledVector(side, u);
      return [0.4, 0.8];
    });
    for (let k = 0; k < 8; k++) {
      const v = 0.45 + (k / 7) * 0.55;
      dot.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar((1.08 - v) * 0.68);
      b.bead(grain, dot.add(at).addScaledVector(along, v * long), near(0.05, 0.25), { dye: 'bud', flex: 1.3, rough: 0.7, glow: 0.6 }, out);
    }
  }

  // Two twigs wound round each other carry it all.
  for (const phase of [0, PI])
    b.sheet(4, 56, m, { dye: 'twig', flex: 0, rough: 0.85, glow: 0 }, (u, v, o) => {
      const a = v * TAU;
      ring(a, o);
      const wind = a * 9 + phase;
      const across = 0.07 * cos(wind) + 0.06 * cos(u * PI);
      o.x += sin(a) * across;
      o.z += cos(a) * across;
      o.y += 0.07 * sin(wind) + 0.06 * sin(u * PI);
      return [0.5 + 0.4 * sin(v * 130), 0.6];
    });
  return b.finish();
}

/** A point on the face, with its normal. */
function skin(x: number, y: number, at: Vector3, normal: Vector3): void {
  at.set(x, y, CENTRE_Z + 1.9 * sqrt(max(0, 1 - (x / 1.46) ** 2 - ((y + 0.1) / 2.2) ** 2)));
  normal.set(x / 1.46 ** 2, (y + 0.1) / 2.2 ** 2, (at.z - CENTRE_Z) / 1.9 ** 2).normalize();
}

/** From the cheekbone up to the temple, below and beside where glasses sit: across, up, size, colour. */
const GEMS: [number, number, number, string][] = [
  [0.86, -0.73, 0.066, '#ffb52e'],
  [1.05, -0.6, 0.094, '#ff4fa8'],
  [1.18, -0.38, 0.122, '#38b6ff'],
  [1.26, -0.12, 0.094, '#b56bff'],
  [1.28, 0.12, 0.066, '#ff4fa8'],
];

/** Cut stones: a flat table, a ring of facets, the girdle. */
function gems(): BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const at = new Vector3();
  const n = new Vector3();
  const size = new Vector3();
  const m = new Matrix4();
  const q = new Quaternion();
  const c = new Color();
  const front = new Vector3(0, 0, 1);
  const corners = [0, 1, 2].map(() => new Vector3());
  const u = new Vector3();
  const v = new Vector3();
  for (const s of [-1, 1])
    GEMS.forEach(([x, y, r, color], g) => {
      skin(x * s, y, at, n);
      m.compose(at, q.setFromUnitVectors(front, n), size.setScalar(r));
      c.set(color);
      const dot = (k: number, far: number, high: number) => [cos(((k + g * 0.3) / 8) * TAU) * far, sin(((k + g * 0.3) / 8) * TAU) * far, high];
      const face = (...p: number[][]) => {
        corners.forEach((w, i) => w.set(p[i][0], p[i][1], p[i][2]).applyMatrix4(m));
        n.crossVectors(u.subVectors(corners[1], corners[0]), v.subVectors(corners[2], corners[0])).normalize();
        for (const w of corners) {
          pos.push(w.x, w.y, w.z);
          nor.push(n.x, n.y, n.z);
          col.push(c.r, c.g, c.b);
        }
      };
      for (let k = 0; k < 8; k++) {
        face([0, 0, 0.72], dot(k, 0.52, 0.7), dot(k + 1, 0.52, 0.7));
        face(dot(k, 0.52, 0.7), dot(k + 0.5, 1, 0.28), dot(k + 1, 0.52, 0.7));
        face(dot(k, 0.52, 0.7), dot(k - 0.5, 1, 0.28), dot(k + 0.5, 1, 0.28));
        face(dot(k - 0.5, 1, 0.28), dot(k - 0.5, 1, -0.1), dot(k + 0.5, 1, 0.28));
        face(dot(k + 0.5, 1, 0.28), dot(k - 0.5, 1, -0.1), dot(k + 0.5, 1, -0.1));
      }
    });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  return g;
}

const FLAKES = ['#fff0d0', '#ffd0e8', '#ffe2a8', '#cfe4ff', '#ffffff'];

/** Flakes lie on the skin, each tipped its own way, so a turning head makes others flash. The stars sit on the gems. */
function glitter(): BufferGeometry {
  const rnd = dice(7);
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const spot: number[] = [];
  const index: number[] = [];
  const at = new Vector3();
  const n = new Vector3();
  const e = new Vector3();
  const f = new Vector3();
  const lean = new Vector3();
  const c = new Color();
  const up = new Vector3(0, 1, 0);
  const quad = (r: number, off: number, tip: number, color: string, star: number, turn: number) => {
    e.crossVectors(up, n).normalize();
    f.crossVectors(n, e);
    at.addScaledVector(n, off);
    const first = pos.length / 3;
    const [a, b] = [rnd() * TAU, tip * sqrt(rnd())];
    lean.copy(n).addScaledVector(e, cos(a) * b).addScaledVector(f, sin(a) * b).normalize();
    c.set(color);
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const [p, q] = [(x * cos(turn) - y * sin(turn)) * r, (x * sin(turn) + y * cos(turn)) * r];
      pos.push(at.x + e.x * p + f.x * q, at.y + e.y * p + f.y * q, at.z + e.z * p + f.z * q);
      nor.push(lean.x, lean.y, lean.z);
      col.push(c.r, c.g, c.b);
      spot.push(x, y, star);
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3);
  };
  const bell = () => (rnd() + rnd() + rnd()) / 1.5 - 1;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 290; i++) {
      // Along the same line as the gems, thickest in its middle, thinning out onto the cheek.
      const a = mix(-1.95, 0.45, 0.5 + bell() * 0.6);
      const far = 0.6 * (1 + bell() * 0.36);
      const x = 0.69 + cos(a) * far;
      const y = -0.1 + sin(a) * far;
      if (x > 1.37 || x < 0.45 || y > 0.3) continue;
      skin(x * s, y, at, n);
      quad(mix(0.015, 0.04, rnd() ** 2), 0.02, 0.75, FLAKES[(rnd() * FLAKES.length) | 0], 0, rnd() * TAU);
    }
    for (const [x, y, r] of GEMS) {
      skin(x * s, y, at, n);
      quad(r * 4.2, r, 0.3, '#fff6ea', 1, 0.2 * s);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.setAttribute('spot', new Float32BufferAttribute(spot, 3));
  g.setIndex(index);
  return g;
}

/** What the crown keeps from the light: a soft band on hair and forehead, and a touch under every gem. */
function shade(): BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const at = new Vector3();
  const n = new Vector3();
  const e = new Vector3();
  const f = new Vector3();
  const up = new Vector3(0, 1, 0);
  const COLS = 40;
  const ROWS = 9;
  for (let j = 0; j <= ROWS; j++)
    for (let i = 0; i <= COLS; i++) {
      const a = mix(-1.5, 1.5, i / COLS);
      const d = mix(0.5, -1.02, j / ROWS);
      const y = ring(a, at).y + d;
      const k = sqrt(max(0, 1 - ((y + 0.1) / HAIR.y) ** 2)) * 1.015;
      pos.push(sin(a) * HAIR.x * k, y, CENTRE_Z + cos(a) * HAIR.z * k);
      const lump = 0.82 + 0.18 * sin(a * 9 + 1);
      // Gone before the side of the head, or it would fall on the room behind.
      col.push(0.075, 0.022, 0.014, 0.58 * step(-1.02 * lump, -0.3, d) * (1 - step(0.2, 0.5, d)) * (1 - step(0.8, 1.4, abs(a))));
      if (i < COLS && j < ROWS) {
        const p = j * (COLS + 1) + i;
        index.push(p, p + COLS + 1, p + 1, p + 1, p + COLS + 1, p + COLS + 2);
      }
    }
  for (const s of [-1, 1])
    for (const [x, y, r] of GEMS) {
      skin(x * s, y - r * 0.25, at, n);
      e.crossVectors(up, n).normalize();
      f.crossVectors(n, e);
      at.addScaledVector(n, 0.012);
      const first = pos.length / 3;
      pos.push(at.x, at.y, at.z);
      col.push(0.12, 0.03, 0.03, 0.6);
      for (let k = 0; k < 12; k++) {
        const [p, q] = [cos((k / 12) * TAU) * r * 1.75, sin((k / 12) * TAU) * r * 1.75];
        pos.push(at.x + e.x * p + f.x * q, at.y + e.y * p + f.y * q, at.z + e.z * p + f.z * q);
        col.push(0.12, 0.03, 0.03, 0);
        index.push(first, first + 1 + k, first + 1 + ((k + 1) % 12));
      }
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 4));
  g.setIndex(index);
  return g;
}

interface Mood {
  sway: { value: Vector3 };
  glow: { value: number };
}

/** Petals let light through: they never go black on the far side, and a smile shines from inside them. */
function flowerMaterial(mood: Mood): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, envMapIntensity: 0.9 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, mood);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 made; varying vec3 vMade; uniform vec3 sway;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMade = made; transformed += sway * made.x;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMade; uniform float glow;')
      // On the edge of a petal the values run past their ends; below zero they would leave black dots.
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = clamp(diffuseColor.rgb, 0.0, 1.0);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vMade.y, 0.05, 1.0);')
      .replace(
        '#include <emissivemap_fragment>',
        // Mostly on the rims: an even glow would wash the folds out of pale flowers.
        `float rim = 1.0 - abs(dot(normal, normalize(vViewPosition)));
        totalEmissiveRadiance += diffuseColor.rgb * clamp(vMade.z, 0.0, 1.0) * (0.07 + glow * (0.1 + 0.5 * rim * rim));`,
      );
  };
  return m;
}

/** Cut stones show small sharp pieces of light and colour, whatever the room gives them. */
function gemMaterial(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, metalness: 0.85, roughness: 0.1, envMapIntensity: 2.2 });
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `vec3 turn = fract(normal * vec3(3.7, 4.9, 2.3) + normal.yzx * 2.1);
      float lit = smoothstep(0.55, 0.95, turn.x) + 0.35 * turn.y;
      totalEmissiveRadiance += mix(diffuseColor.rgb, vec3(1.0), 0.3 * lit * lit) * (0.03 + lit * 1.2) * mix(vec3(1.0), 0.55 + 0.6 * cos(6.283 * (turn.z + vec3(0.0, 0.33, 0.67))), 0.35);`,
    );
  };
  return m;
}

interface Dusting {
  light: { value: Vector3 };
  seen: { value: number };
}

function glitterMaterial(own: Dusting): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: { ...own },
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    clipping: true,
    vertexShader: /* glsl */ `#include <clipping_planes_pars_vertex>
      attribute vec3 spot; uniform vec3 light;
      varying vec3 vTint, vSpot; varying float vFlash, vFace;
      void main() {
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
        vec3 n = normalize(normalMatrix * normal);
        vec3 eye = vec3(0.0, 0.0, 1.0);
        // The lamp of the room and two more, as at any party.
        float a = max(dot(n, normalize(light + eye)), 0.0);
        float b = max(dot(n, normalize(vec3(-0.75, 0.25, 0.6) + eye)), 0.0);
        float c = max(dot(n, normalize(vec3(0.8, 0.1, 0.6) + eye)), 0.0);
        float sharp = mix(70.0, 90.0, spot.z);
        vFlash = pow(a, sharp) + 0.7 * (pow(b, sharp) + pow(c, sharp));
        vFace = smoothstep(0.0, 0.5, n.z);
        vTint = color.rgb; vSpot = spot;
      }`,
    fragmentShader: /* glsl */ `#include <clipping_planes_pars_fragment>
      uniform float seen;
      varying vec3 vTint, vSpot; varying float vFlash, vFace;
      void main() {
        #include <clipping_planes_fragment>
        vec2 p = vSpot.xy;
        if (vSpot.z > 0.5) {
          float r = length(p);
          float star = exp(-abs(p.x) * 26.0) * exp(-abs(p.y) * 3.2) + exp(-abs(p.y) * 26.0) * exp(-abs(p.x) * 3.2) + 0.7 * exp(-r * r * 40.0);
          float k = star * smoothstep(1.0, 0.6, r) * vFlash * seen * vFace;
          gl_FragColor = vec4(vTint * k * 1.6, min(1.0, k));
        } else {
          float flake = smoothstep(1.35, 1.0, abs(p.x) + abs(p.y) * 0.8) * seen * vFace;
          gl_FragColor = vec4(vTint * flake * (0.2 + vFlash * 2.6), flake * min(1.0, 0.42 + vFlash));
        }
      }`,
  });
}

const FALLING = 9;
const FALL_S = 2.3;

interface Kit {
  crowns: BufferGeometry[];
  head: BufferGeometry;
  hidden: MeshBasicMaterial;
  shade: BufferGeometry;
  dark: MeshBasicMaterial;
  gems: BufferGeometry;
  stone: MeshStandardMaterial;
  glitter: BufferGeometry;
  petal: BufferGeometry;
  loose: MeshStandardMaterial;
}

/** Everybody wears the same shapes; made once, before the show. */
let kit: Kit | null = null;

function makeKit(): Kit {
  const skull = new SphereGeometry(1, 32, 22).scale(1.44, 2.18, 1.88).translate(0, -0.1, CENTRE_Z);
  const hair = new SphereGeometry(1, 32, 22).scale(HAIR.x, HAIR.y, HAIR.z).translate(0, -0.1, CENTRE_Z);
  const loose = new Bouquet(false);
  const shape: Petal = { around: 0, open: 1.1, curl: 0.9, long: 1, wide: 0.42, cup: 0.5, ruffle: 0.06, tone: [0, 1], shade: 0.6 };
  loose.sheet(4, 5, new Matrix4().makeTranslation(-0.5, 0, 0), { dye: 'daisy', flex: 0, rough: 0.6, glow: 1 }, (u, v, out) => petal(shape, out, u, v));
  return {
    crowns: bouquet(),
    head: mergeGeometries([skull, hair])!,
    hidden: new MeshBasicMaterial({ colorWrite: false }),
    shade: shade(),
    // It leaves the alpha alone: a shadow is no added thing, the last pass must not lift its black.
    dark: new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, blending: CustomBlending, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor }),
    gems: gems(),
    stone: gemMaterial(),
    glitter: glitter(),
    petal: loose.finish()[0],
    loose: new MeshStandardMaterial({ side: DoubleSide, roughness: 0.6, vertexColors: true }),
  };
}

/** Follows a value on a spring; what is left between them is how far the flowers stay behind. */
class Lag {
  private at = 0;
  private speed = 0;
  reset(to: number): void {
    this.at = to;
    this.speed = 0;
  }
  behind(to: number, dt: number): number {
    const h = dt / 3;
    for (let i = 0; i < 3; i++) {
      this.speed += ((to - this.at) * 420 - this.speed * 24) * h;
      this.at += this.speed * h;
    }
    return this.at - to;
  }
}

export function makeFlori(slot: number): Worn {
  const k = (kit ??= makeKit());
  const colors = PALETTES[slot % PALETTES.length];
  // Every second crown is the other way round, so friends do not wear copies.
  const way = (slot + (slot >> 2)) % 2 ? -1 : 1;
  const mood: Mood = { sway: { value: new Vector3() }, glow: { value: 0 } };
  const dusting: Dusting = { light: { value: sunlight }, seen: { value: 1 } };

  const root = new Group();
  const head = new Mesh(k.head, k.hidden);
  head.renderOrder = -5;
  const shadow = new Mesh(k.shade, k.dark);
  shadow.renderOrder = 1;
  const crown = new Mesh(k.crowns[slot % PALETTES.length], flowerMaterial(mood));
  // It turns and grows about the middle of the hair it sits on.
  const seat = new Group();
  seat.position.set(0, 1.2, CENTRE_Z);
  crown.position.set(0, -1.2, -CENTRE_Z);
  seat.add(crown);
  const stones = new Mesh(k.gems, k.stone);
  const dust = new Mesh(k.glitter, glitterMaterial(dusting));
  dust.renderOrder = 2;
  const falling = new InstancedMesh(k.petal, k.loose, FALLING);
  falling.frustumCulled = false;
  falling.matrixAutoUpdate = false;
  const tints = (['peony', 'second', 'rose'] as const).map((d) => new Color(colors[d][0]).lerp(new Color(colors[d][1]), 0.7));
  for (let i = 0; i < FALLING; i++) falling.setColorAt(i, tints[i % 3]);
  root.add(head, shadow, seat, stones, dust, falling);

  const rnd = dice(90 + slot);
  // Place and speed in the mirror, not on the head: petals fall down the room.
  const fall = Array.from({ length: FALLING }, () => ({ age: FALL_S, x: 0, y: 0, z: 0, vx: 0, vy: 0, size: 0, phase: 0 }));
  const lag = { x: new Lag(), y: new Lag(), roll: new Lag(), yaw: new Lag(), pitch: new Lag() };
  const at = new Vector3();
  const size = new Vector3();
  const q = new Quaternion();
  const e = new Euler();
  const m = new Matrix4();
  let who = -1;
  let last = 0;
  let came = 0;
  let next = 0;
  let turn = 0;

  return {
    root,
    act(p, t, dt) {
      const h = p.head;
      // A face lost for a while, or another look in between: it starts over, also for the same person.
      const isNew = who !== p.id || t - last > 0.5;
      if (isNew || dt <= 0 || t - last > 0.12) {
        if (isNew) {
          came = 0;
          mood.glow.value = 0;
          for (const f of fall) f.age = FALL_S;
        }
        who = p.id;
        lag.x.reset(h.eyeX);
        lag.y.reset(h.eyeY);
        lag.roll.reset(h.roll);
        lag.yaw.reset(h.yaw);
        lag.pitch.reset(h.pitch);
      }
      last = t;
      came += dt;
      const d = dt > 0.12 ? 0 : dt;
      const r = max(0.01, h.eyeR);
      const x = clamp((lag.x.behind(h.eyeX, d) / r) * 0.35, -0.16, 0.16);
      const y = clamp((lag.y.behind(h.eyeY, d) / r) * 0.35, -0.16, 0.16);
      const roll = clamp(lag.roll.behind(h.roll, d) * 0.35, -0.07, 0.07);
      const yaw = clamp(lag.yaw.behind(h.yaw, d) * 0.35, -0.09, 0.09);
      const pitch = clamp(lag.pitch.behind(h.pitch, d) * 0.3, -0.06, 0.06);
      mood.sway.value.set((x - roll + 0.008 * sin(t * 1.3 + slot)) * way, y, yaw * 0.6 + 0.008 * sin(t * 1.7 + slot * 2));
      seat.rotation.set(pitch, yaw, roll);

      // It opens on the head of somebody new.
      const come = dt > 0 ? clamp(came * 2.2, 0, 1) : 1;
      const left = come - 1;
      const grown = max(0.01, (1 + 2.4 * left * left * left + 1.4 * left * left) * (0.2 + 0.8 * step(0, 0.5, h.eyes)));
      seat.scale.set(grown * way, grown, grown);
      dusting.seen.value = come * h.eyes;
      shadow.visible = stones.visible = dt === 0 || (come > 0.5 && h.eyes > 0.35);

      const glow = mood.glow;
      glow.value += (step(0.42, 0.75, h.smile) - glow.value) * (1 - exp(-d * 5));

      root.updateMatrix();
      falling.matrix.copy(root.matrix).invert();
      falling.matrixWorldNeedsUpdate = true;
      next -= d;
      if (glow.value > 0.45 && next <= 0 && h.eyes > 0.5) {
        next = 0.4 + rnd() * 0.4;
        const f = fall[turn++ % FALLING];
        // Beside the head, so that none hangs before the eyes.
        const hand = turn % 2 ? 1 : -1;
        at.set(0, 1.5, CENTRE_Z).applyMatrix4(root.matrix);
        f.age = 0;
        f.x = at.x + hand * r * mix(1.7, 2.2, rnd());
        f.y = at.y;
        f.z = root.position.z + r * 0.8;
        f.vx = hand * rnd() * 0.5 * r;
        f.vy = 0.3 * r;
        f.size = r * mix(0.32, 0.46, rnd());
        f.phase = rnd() * TAU;
      }
      for (let i = 0; i < FALLING; i++) {
        const f = fall[i];
        f.age = min(FALL_S, f.age + d);
        const a = f.age * 3.4 + f.phase;
        f.vy += (-2.1 * r - f.vy) * min(1, d * 2.5);
        // A petal slides from side to side like a small boat.
        f.x += (f.vx + cos(a) * 1.5 * r) * d;
        f.y += (f.vy + abs(sin(a)) * 0.7 * r) * d;
        const s = f.size * step(0, 0.18, f.age) * (1 - step(FALL_S - 0.5, FALL_S, f.age));
        e.set(0.9 + sin(a) * 0.7, f.age * 1.6 + f.phase, sin(a + 0.6) * 0.8);
        falling.setMatrixAt(i, m.compose(at.set(f.x, f.y, f.z), q.setFromEuler(e), size.setScalar(max(1e-5, s))));
      }
      falling.instanceMatrix.needsUpdate = true;
    },
  };
}
