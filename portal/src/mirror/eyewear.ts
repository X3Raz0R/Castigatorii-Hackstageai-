/** Sunglasses worn on a filmed face. One unit is half the distance between the outer corners of the eyes, +z towards the viewer. */
import {
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Path,
  Shape,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three';
import type { Texture } from 'three';
import { TessellateModifier } from 'three/examples/jsm/modifiers/TessellateModifier.js';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { painted } from '../worlds/kit.ts';

export interface Eyewear {
  root: Group;
  act(style: number): void;
}

export const STYLES = 4;

type Dot = [number, number];

/** What a part is made of. Every part of a pair lives in one mesh, so this travels with the points. */
interface Stuff {
  color: string;
  metal: number;
  rough: number;
  /** 1: painted with the tortoiseshell pattern. */
  shell?: number;
}

const BLACK: Stuff = { color: '#08080a', metal: 0, rough: 0.16 };
const GOLD: Stuff = { color: '#e2b565', metal: 1, rough: 0.17 };
const SHELL: Stuff = { color: '#c4772b', metal: 0, rough: 0.14, shell: 1 };
const GRAPHITE: Stuff = { color: '#17181c', metal: 0, rough: 0.42 };
const STEEL: Stuff = { color: '#cfd2d8', metal: 1, rough: 0.2 };
const RUBBER: Stuff = { color: '#0c0c0e', metal: 0, rough: 0.7 };
const PAD: Stuff = { color: '#cdbfae', metal: 0, rough: 0.3 };

/** How the flat drawing of a front lies on a face: wrapped on a cylinder, then tipped so the bottom comes nearer the cheeks. */
interface Wrap {
  radius: number;
  z: number;
  tip: number;
}

function tipped(p: Vector3, tip: number): Vector3 {
  const c = Math.cos(tip);
  const s = Math.sin(tip);
  return p.set(p.x, p.y * c - p.z * s, p.y * s + p.z * c);
}

function wrapPoint(p: Vector3, w: Wrap): Vector3 {
  const a = p.x / w.radius;
  const r = w.radius + p.z;
  tipped(p.set(r * Math.sin(a), p.y, r * Math.cos(a) - w.radius), w.tip);
  p.z += w.z;
  return p;
}

/** Bends points and normals together: normals computed flat stay perfectly smooth on the faces. */
function wrapped(geo: BufferGeometry, w: Wrap): BufferGeometry {
  const at = geo.getAttribute('position');
  const n = geo.getAttribute('normal');
  const p = new Vector3();
  const turn = new Vector3(0, 1, 0);
  for (let i = 0; i < at.count; i++) {
    tipped(p.fromBufferAttribute(n, i).applyAxisAngle(turn, at.getX(i) / w.radius), w.tip);
    n.setXYZ(i, p.x, p.y, p.z);
    wrapPoint(p.fromBufferAttribute(at, i), w);
    at.setXYZ(i, p.x, p.y, p.z);
  }
  return geo;
}

function loop(dots: Dot[], count: number): Vector2[] {
  const curve = new CatmullRomCurve3(dots.map(([x, y]) => new Vector3(x, y, 0)), true, 'centripetal');
  return curve.getSpacedPoints(count).slice(0, count).map((p) => new Vector2(p.x, p.y));
}

/** Clockwise, like the hand-drawn outlines. */
const circle = (x: number, y: number, r: number, count: number): Vector2[] =>
  Array.from({ length: count }, (_, i) => new Vector2(x + Math.sin((i / count) * Math.PI * 2) * r, y + Math.cos((i / count) * Math.PI * 2) * r));

const flipped = (dots: Vector2[]): Vector2[] => dots.map((p) => new Vector2(-p.x, p.y)).reverse();

/** The right half is drawn from the middle at the top round to the middle at the bottom; the left half mirrors it. */
const bothHalves = (right: Dot[]): Dot[] => [...right, ...right.slice(1, -1).reverse().map(([x, y]): Dot => [-x, y])];

/** Pulls a rounded bar along a line. `flat` is the direction of the half thickness, size gives [half thickness, half height]. */
function bar(line: Vector3[], flat: (i: number) => Vector3, size: (k: number) => [number, number], square: number, closed = false, sides = 14): BufferGeometry {
  const at: number[] = [];
  const index: number[] = [];
  const along = new Vector3();
  const up = new Vector3();
  const out = new Vector3();
  const n = line.length;
  for (let i = 0; i < n; i++) {
    const before = line[closed ? (i + n - 1) % n : Math.max(0, i - 1)];
    const after = line[closed ? (i + 1) % n : Math.min(n - 1, i + 1)];
    along.subVectors(after, before).normalize();
    out.copy(flat(i));
    out.addScaledVector(along, -out.dot(along)).normalize();
    up.crossVectors(along, out);
    const [a, b] = size(i / (n - 1));
    for (let j = 0; j < sides; j++) {
      const t = (j / sides) * Math.PI * 2;
      const c = Math.cos(t);
      const s = Math.sin(t);
      const x = Math.sign(c) * Math.abs(c) ** (2 / square) * a;
      const y = Math.sign(s) * Math.abs(s) ** (2 / square) * b;
      at.push(line[i].x + out.x * x + up.x * y, line[i].y + out.y * x + up.y * y, line[i].z + out.z * x + up.z * y);
    }
  }
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j;
      const b = i * sides + ((j + 1) % sides);
      const c = ((i + 1) % n) * sides + j;
      const d = ((i + 1) % n) * sides + ((j + 1) % sides);
      index.push(a, b, c, b, d, c);
    }
  }
  if (!closed) {
    for (const i of [0, n - 1]) {
      const middle = at.length / 3;
      at.push(line[i].x, line[i].y, line[i].z);
      for (let j = 0; j < sides; j++) {
        const a = i * sides + j;
        const b = i * sides + ((j + 1) % sides);
        if (i) index.push(middle, a, b);
        else index.push(middle, b, a);
      }
    }
  }
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(at, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

const smoothLine = (dots: Vector3[], count: number): Vector3[] => new CatmullRomCurve3(dots, false, 'centripetal').getSpacedPoints(count);

function ball(x: number, y: number, z: number, sx: number, sy: number, sz: number, turnY = 0, turnZ = 0): BufferGeometry {
  const g = new SphereGeometry(1, 18, 12);
  g.scale(sx, sy, sz);
  g.rotateZ(turnZ);
  g.rotateY(turnY);
  g.translate(x, y, z);
  return g;
}

/** Collects the parts of one pair into one mesh. */
class Parts {
  private readonly list: BufferGeometry[] = [];

  add(geo: BufferGeometry, stuff: Stuff): void {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute('uv');
    const n = g.getAttribute('position').count;
    const c = new Color(stuff.color);
    const color = new Float32Array(n * 3);
    const made = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      color.set([c.r, c.g, c.b], i * 3);
      made.set([stuff.metal, stuff.rough, stuff.shell ?? 0], i * 3);
    }
    g.setAttribute('color', new Float32BufferAttribute(color, 3));
    g.setAttribute('made', new Float32BufferAttribute(made, 3));
    this.list.push(g);
  }

  /** Same part on both sides of the face. */
  pair(make: (side: number) => BufferGeometry, stuff: Stuff): void {
    for (const side of [1, -1]) this.add(make(side), stuff);
  }

  done(): BufferGeometry {
    return mergeGeometries(this.list);
  }
}

/** From the hinge, over the ear, down behind it. */
function arm(side: number, from: Vector3, size: (k: number) => [number, number], square: number): BufferGeometry {
  const line = smoothLine(
    [
      from.clone(),
      new Vector3(from.x + 0.02, from.y - 0.005, from.z - 0.35),
      new Vector3(1.54, from.y - 0.04, -1.1),
      new Vector3(1.53, from.y - 0.1, -1.85),
      new Vector3(1.5, from.y - 0.42, -2.35),
    ].map((p) => p.setX(p.x * side)),
    40,
  );
  const x = new Vector3(1, 0, 0);
  return bar(line, () => x, size, square);
}

/** A lens is blown, not flat: without its own curve it would reflect one colour all over. uv.y: 0 at the bottom, 1 at the top. */
function lens(edge: Vector2[], w: Wrap, deep: number): BufferGeometry {
  const RINGS = 12;
  const middle = edge.reduce((s, p) => s.add(p), new Vector2()).divideScalar(edge.length);
  const ys = edge.map((p) => p.y);
  const low = Math.min(...ys);
  const tall = Math.max(...ys) - low;
  const at: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const p = new Vector3();
  const n = edge.length;
  for (let r = 0; r <= RINGS; r++) {
    for (let j = 0; j < n; j++) {
      // A little wider than the hole: the edge sits in the groove of the rim.
      const k = (r / RINGS) * 1.045;
      const x = middle.x + (edge[j].x - middle.x) * k;
      const y = middle.y + (edge[j].y - middle.y) * k;
      const d = (x - middle.x) ** 2 + (y - middle.y) ** 2;
      wrapPoint(p.set(x, y, deep + 0.07 - d * 0.22), w);
      at.push(p.x, p.y, p.z);
      uv.push(k, (y - low) / tall);
      if (r < RINGS) {
        const a = r * n + j;
        const b = r * n + ((j + 1) % n);
        // Outlines run clockwise.
        index.push(a, b, a + n, b, b + n, a + n);
      }
    }
  }
  return sheetOf(at, uv, index);
}

function sheetOf(at: number[], uv: number[], index: number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A plate of acetate with two holes, its edges polished round. */
function plate(outer: Vector2[], hole: Vector2[], thick: number, round: number, w: Wrap): BufferGeometry {
  const shape = new Shape(outer);
  // Holes must run against the outline, or their walls face away and are not drawn.
  shape.holes.push(new Path([...hole].reverse()), new Path(flipped(hole).reverse()));
  const g = new ExtrudeGeometry(shape, {
    depth: thick - round * 2,
    bevelEnabled: true,
    bevelSize: round,
    bevelThickness: round,
    bevelOffset: -round,
    bevelSegments: 5,
    steps: 1,
  });
  g.translate(0, 0, round - thick / 2);
  g.deleteAttribute('uv');
  const smooth = toCreasedNormals(g, 0.75);
  const at = smooth.getAttribute('position');
  const n = smooth.getAttribute('normal');
  // The faces are truly flat up to where the round edge begins; averaged normals would fold the bridge.
  for (let i = 0; i < at.count; i++) if (Math.abs(at.getZ(i)) > thick / 2 - 1e-4) n.setXYZ(i, 0, 0, Math.sign(at.getZ(i)));
  // Long flat triangles would show as facets once bent.
  return wrapped(new TessellateModifier(0.13, 14).modify(smooth), w);
}

interface Pair {
  frame: BufferGeometry;
  glass: BufferGeometry;
  /** Outline that darkens the skin, flat, right side. */
  rim: Vector2[];
  /** Width of the line that darkens it. */
  line: number;
  armY: number;
}

const bothLenses = (edge: Vector2[], w: Wrap, deep: number): BufferGeometry => mergeGeometries([lens(edge, w, deep), lens(flipped(edge), w, deep)]);

function wayfarer(): Pair {
  const w: Wrap = { radius: 4.2, z: 0.46, tip: 0.1 };
  const hole = loop([[0.25, 0.3], [0.45, 0.38], [0.82, 0.41], [1.16, 0.41], [1.34, 0.34], [1.36, 0.12], [1.27, -0.22], [1.08, -0.43], [0.78, -0.49], [0.47, -0.43], [0.29, -0.23], [0.215, 0.06]], 84);
  const outer = loop(
    bothHalves([[0, 0.385], [0.2, 0.415], [0.5, 0.5], [0.95, 0.54], [1.28, 0.545], [1.46, 0.525], [1.535, 0.46], [1.53, 0.34], [1.475, 0.12], [1.385, -0.25], [1.17, -0.52], [0.78, -0.61], [0.41, -0.54], [0.195, -0.28], [0.12, -0.03], [0, 0.08]]),
    230,
  );
  const parts = new Parts();
  parts.add(plate(outer, hole, 0.17, 0.05, w), BLACK);
  parts.pair((s) => arm(s, new Vector3(1.455, 0.4, 0.18), (k) => [0.048, 0.125 - 0.05 * Math.min(1, k * 1.6)], 4), BLACK);
  // Two pins that hold the hinge, in front and on the arm.
  for (const y of [0.44, 0.355]) {
    parts.pair((s) => {
      const p = wrapPoint(new Vector3(1.43 * s, y, 0.084), w);
      return ball(p.x, p.y, p.z, 0.026, 0.02, 0.012, (s * 1.43) / w.radius);
    }, STEEL);
    parts.pair((s) => ball(1.522 * s, y, -0.1, 0.012, 0.02, 0.026), STEEL);
  }
  parts.pair((s) => ball(0.195 * s, -0.15, 0.36, 0.035, 0.1, 0.08, s * 0.7, s * -0.3), BLACK);
  return { frame: parts.done(), glass: bothLenses(hole, w, 0), rim: hole, line: 0.2, armY: 0.4 };
}

function roundShell(): Pair {
  const w: Wrap = { radius: 4.2, z: 0.46, tip: 0.09 };
  const x = 0.79;
  const y = -0.05;
  const hole = circle(x, y, 0.545, 72);
  const on = (degrees: number, r = 0.66): Dot => [x + Math.cos((degrees * Math.PI) / 180) * r, y + Math.sin((degrees * Math.PI) / 180) * r];
  const outer = loop(
    bothHalves([[0, 0.28], [0.15, 0.275], on(138, 0.675), on(115), on(90), on(65), on(44, 0.665), [1.4, 0.34], [1.5, 0.3], [1.53, 0.22], [1.5, 0.12], on(5, 0.665), on(-12), on(-35), on(-60), on(-85), on(-110), on(-135), on(-160), [0.125, 0.02], [0.07, 0.1], [0, 0.125]]),
    230,
  );
  const parts = new Parts();
  parts.add(plate(outer, hole, 0.15, 0.052, w), SHELL);
  parts.pair((s) => arm(s, new Vector3(1.475, 0.22, 0.18), (k) => [0.042, 0.085 - 0.02 * Math.min(1, k * 2)], 3), SHELL);
  parts.pair((s) => {
    const p = wrapPoint(new Vector3(1.465 * s, 0.235, 0.074), w);
    return ball(p.x, p.y, p.z, 0.02, 0.034, 0.011, (s * 1.465) / w.radius);
  }, GOLD);
  parts.pair((s) => ball(1.534 * s, 0.22, -0.1, 0.012, 0.03, 0.05), GOLD);
  parts.pair((s) => ball(0.185 * s, -0.13, 0.36, 0.035, 0.1, 0.08, s * 0.7, s * -0.3), SHELL);
  return { frame: parts.done(), glass: bothLenses(hole, w, 0), rim: hole, line: 0.15, armY: 0.2 };
}

function aviator(): Pair {
  const w: Wrap = { radius: 3.8, z: 0.47, tip: 0.1 };
  const edge = loop([[0.25, 0.27], [0.42, 0.38], [0.78, 0.42], [1.16, 0.385], [1.36, 0.24], [1.4, 0.0], [1.33, -0.3], [1.14, -0.55], [0.86, -0.67], [0.57, -0.6], [0.35, -0.33], [0.22, 0.02]], 96);
  const parts = new Parts();
  const front = new Vector3(0, 0, 1);
  const put = (x: number, y: number, z = 0): Vector3 => wrapPoint(new Vector3(x, y, z), w);
  const wire = (dots: Vector3[], r: number, count = 24): BufferGeometry => {
    // A wire that runs to the back cannot measure its thickness from the front.
    const back = Math.abs(dots[0].z - dots.at(-1)!.z) > 0.15;
    return bar(smoothLine(dots, count), () => (back ? new Vector3(0, 1, 0) : front), () => [r, r], 2, false, 10);
  };
  // The rim is a channel: deeper than it is wide.
  parts.pair((s) => bar((s > 0 ? edge : flipped(edge)).map((p) => put(p.x, p.y)), () => front, () => [0.042, 0.027], 2.6, true, 12), GOLD);
  parts.add(wire([put(-0.262, 0.13), put(-0.13, 0.185, 0.02), put(0, 0.2, 0.03), put(0.13, 0.185, 0.02), put(0.262, 0.13)], 0.033), GOLD);
  parts.add(wire([put(-0.5, 0.405), put(-0.25, 0.415, 0.015), put(0, 0.418, 0.02), put(0.25, 0.415, 0.015), put(0.5, 0.405)], 0.028), GOLD);
  // End piece, hinge and a thin arm.
  parts.pair((s) => wire([put(1.35 * s, 0.25), put(1.45 * s, 0.28, 0.01), new Vector3(1.485 * s, 0.27, 0.15), new Vector3(1.5 * s, 0.27, 0.05)], 0.036, 16), GOLD);
  parts.pair((s) => {
    const g = new CylinderGeometry(0.03, 0.03, 0.095, 14);
    g.translate(1.485 * s, 0.27, 0.07);
    return g;
  }, GOLD);
  parts.pair((s) => arm(s, new Vector3(1.5, 0.27, 0.06), () => [0.022, 0.034], 3), GOLD);
  parts.pair((s) => wire([put(0.29 * s, -0.16), put(0.22 * s, -0.1, -0.1), put(0.215 * s, -0.16, -0.14)], 0.013, 10), GOLD);
  parts.pair((s) => ball(0.205 * s, -0.17, 0.29, 0.03, 0.095, 0.055, s * 0.75, s * -0.2), PAD);
  return { frame: parts.done(), glass: bothLenses(edge, w, -0.03), rim: edge, line: 0.08, armY: 0.25 };
}

function shield(): Pair {
  const w: Wrap = { radius: 1.95, z: 0.66, tip: 0.1 };
  const half = (dots: Dot[]): Vector3[] => smoothLine([...dots.slice(1).reverse().map(([x, y]) => new Vector3(-x, y, 0)), ...dots.map(([x, y]) => new Vector3(x, y, 0))], 96);
  const top = half([[0, 0.4], [0.35, 0.43], [0.8, 0.475], [1.25, 0.46], [1.6, 0.36], [1.74, 0.27]]);
  const low = half([[0, 0.04], [0.13, -0.02], [0.27, -0.26], [0.5, -0.46], [0.85, -0.53], [1.25, -0.38], [1.58, -0.02], [1.74, 0.2]]);
  const ROWS = 16;
  const n = top.length;
  const at: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const swell = (y: number): number => 0.07 - (y - 0.02) ** 2 * 0.3;
  const p = new Vector3();
  for (let r = 0; r <= ROWS; r++) {
    for (let i = 0; i < n; i++) {
      p.lerpVectors(low[i], top[i], r / ROWS);
      uv.push(i / (n - 1), p.y + 0.53);
      wrapPoint(p.setZ(swell(p.y)), w);
      at.push(p.x, p.y, p.z);
      if (r < ROWS && i < n - 1) {
        const a = r * n + i;
        index.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
      }
    }
  }
  const parts = new Parts();
  const out = (line: Vector3[]) => (i: number): Vector3 => new Vector3(Math.sin(line[i].x / w.radius), 0, Math.cos(line[i].x / w.radius));
  const lay = (line: Vector3[], z: number): Vector3[] => line.map((q) => wrapPoint(new Vector3(q.x, q.y, swell(q.y) + z), w));
  const brow = lay(top, -0.015);
  parts.add(bar(brow, out(top), (k) => [0.062, 0.055 + 0.03 * Math.abs(k * 2 - 1) ** 3], 3.4), GRAPHITE);
  // The cut edge of the lens: without it the glass would have no thickness.
  parts.add(bar(lay(low, -0.02), out(low), () => [0.026, 0.013], 3, false, 10), { color: '#7a2a0c', metal: 0.3, rough: 0.2 });
  const end = brow[n - 1];
  parts.pair((s) => arm(s, new Vector3(Math.min(1.5, end.x), end.y, end.z + 0.06), (k) => [0.05, 0.15 - 0.07 * Math.min(1, k * 1.5)], 3.2), GRAPHITE);
  parts.pair((s) => ball(1.572 * s, end.y - 0.015, -0.5, 0.018, 0.022, 0.16), { color: '#ff6a1a', metal: 0, rough: 0.3 });
  parts.pair((s) => ball(0.19 * s, -0.14, 0.42, 0.045, 0.17, 0.09, s * 0.75, s * -0.3), RUBBER);
  const rim = [...top.slice(n >> 1), ...low.slice(n >> 1).reverse()].map((q) => new Vector2(Math.sin(q.x / w.radius) * w.radius, q.y));
  return { frame: parts.done(), glass: sheetOf(at, uv, index), rim, line: 0.12, armY: end.y };
}

const FACE = { x: 1.75, low: -1.1, high: 0.9 };

/** Where the skin is, roughly: cheeks fall back, the nose stands out and grows downwards. */
function skin(x: number, y: number): number {
  const nose = Math.max(0, Math.min(1, (0.45 - y) / 1.1));
  const brow = y > 0.45 ? Math.max(0, 1 - (y - 0.45) * 3) : 1;
  return 0.04 - 0.2 * x * x - 0.12 * x ** 4 + (0.12 + 0.42 * nose) * Math.exp(-((x / 0.2) ** 2)) * brow;
}

/** The dark that glasses leave on skin: a patch on the face and a strip under each arm, one mesh. */
function shadowShape(armY: number): BufferGeometry {
  const at: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const sheet = (nx: number, ny: number, point: (u: number, v: number) => Dot3, from: number, to: number, turn: boolean): void => {
    const first = at.length / 3;
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        at.push(...point(i / nx, j / ny));
        uv.push(i / nx, from + (to - from) * (j / ny));
        if (i < nx && j < ny) {
          const a = first + j * (nx + 1) + i;
          const b = a + nx + 1;
          if (turn) index.push(a, b, a + 1, a + 1, b, b + 1);
          else index.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
  };
  const face = (u: number, v: number): Dot3 => {
    const x = (u * 2 - 1) * FACE.x;
    const y = FACE.low + (FACE.high - FACE.low) * v;
    return [x, y, skin(x, y)];
  };
  sheet(40, 20, face, 0.25, 1, false);
  for (const s of [1, -1]) sheet(8, 1, (u, v) => [s * (1.47 + 0.01 * u), armY - 0.36 + v * 0.5 - u * 0.06, -0.15 - u * 1.7], 0, 0.25, s < 0);
  return sheetOf(at, uv, index);
}

type Dot3 = [number, number, number];

function shadowPaint(pair: Pair): Texture {
  const W = 256;
  const H = 128;
  const FACE_H = H * 0.75;
  return painted(W, H, (g) => {
    const px = W / (FACE.x * 2);
    const py = FACE_H / (FACE.high - FACE.low);
    const trace = (side: number, down: number): void => {
      g.beginPath();
      for (const p of pair.rim) g.lineTo((p.x * side + FACE.x) * px, (FACE.high - p.y + down) * py);
      g.closePath();
    };
    g.save();
    g.beginPath();
    g.rect(0, 0, W, FACE_H - 1);
    g.clip();
    for (const side of [1, -1]) {
      // The whole eye socket is dimmer; right at the rim almost no light gets in.
      g.filter = 'blur(9px)';
      g.fillStyle = 'rgba(0,0,0,0.3)';
      trace(side, 0.14);
      g.fill();
      g.filter = 'blur(4px)';
      g.strokeStyle = 'rgba(0,0,0,0.7)';
      g.lineWidth = pair.line * px;
      trace(side, 0.12);
      g.stroke();
    }
    g.filter = 'blur(4px)';
    g.fillStyle = 'rgba(0,0,0,0.5)';
    g.beginPath();
    g.ellipse(W / 2, (FACE.high - 0.1) * py, 0.24 * px, 0.14 * py, 0, 0, Math.PI * 2);
    g.fill();
    // Past the temples there is no skin to darken.
    g.globalCompositeOperation = 'destination-in';
    g.filter = 'none';
    const sides = g.createLinearGradient(0, 0, W, 0);
    for (const [at, a] of [[0.1, 0], [0.2, 1], [0.8, 1], [0.9, 0]]) sides.addColorStop(at, `rgba(0,0,0,${a})`);
    g.fillStyle = sides;
    g.fillRect(0, 0, W, FACE_H);
    g.restore();
    const strip = g.createLinearGradient(0, 0, W, 0);
    strip.addColorStop(0, 'rgba(0,0,0,0)');
    strip.addColorStop(0.2, 'rgba(0,0,0,0.5)');
    strip.addColorStop(0.5, 'rgba(0,0,0,0.4)');
    strip.addColorStop(1, 'rgba(0,0,0,0)');
    g.filter = 'blur(4px)';
    g.fillStyle = strip;
    g.fillRect(0, FACE_H + 11, W, 9);
  });
}

interface LensLook {
  top: string;
  low: string;
  /** How much of the eyes is hidden at the top and at the bottom. */
  hide: Dot;
  mirror: number;
}

const LENSES: LensLook[] = [
  { top: '#040605', low: '#0b100d', hide: [0.992, 0.965], mirror: 0 },
  { top: '#141d0a', low: '#7d5220', hide: [0.98, 0.76], mirror: 0 },
  { top: '#120a05', low: '#3b1f0c', hide: [0.988, 0.92], mirror: 0 },
  { top: '#ff3508', low: '#ff9a1f', hide: [0.985, 0.96], mirror: 1 },
];

function frameMaterial(): MeshStandardMaterial {
  // See-through only where the arms go into the hair; it still writes depth, so it sorts like a solid thing.
  const m = new MeshStandardMaterial({ vertexColors: true, transparent: true, envMapIntensity: 1.15 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 made; varying vec3 vMade, vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMade = made; vAt = position;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vMade, vAt;
        float h31(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
        float n3(vec3 p) {
          vec3 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
            mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (vMade.z > 0.5) {
          // Pieces of dark resin pressed into honey: two sizes of blots with soft edges.
          vec3 q = vAt * vec3(3.1, 4.4, 3.1) + 20.0;
          q += (n3(q * 0.9) - 0.5) * 1.4;
          float blot = n3(q) * 0.7 + n3(q * 2.3 + 7.0) * 0.3;
          float small = n3(q * 2.1 + 31.0);
          vec3 honey = mix(vec3(0.27, 0.07, 0.012), vec3(0.58, 0.24, 0.05), n3(q * 1.4 + 3.0));
          diffuseColor.rgb = mix(honey, vec3(0.022, 0.008, 0.004), max(smoothstep(0.36, 0.62, blot), smoothstep(0.55, 0.85, small) * 0.7));
        }
        diffuseColor.a *= smoothstep(-2.05, -1.45, vAt.z);`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // Seen along its length an arm mirrors the hair and the room's dark end, never a lamp.
        reflectedLight.indirectSpecular *= mix(1.0, 0.1, smoothstep(0.2, 0.0, vAt.z) * smoothstep(0.1, -0.5, reflect(-geometryViewDir, normal).z));`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMade.y;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMade.x;');
  };
  return m;
}

function lensMaterial(look: LensLook, frame: { value: Texture | null }): MeshPhysicalMaterial {
  const m = new MeshPhysicalMaterial({
    roughness: look.mirror ? 0.1 : 0.03,
    // A little paint under the mirror coat keeps its colour alive in a dark room.
    metalness: look.mirror ? 0.7 : 0,
    ior: 1.65,
    envMapIntensity: look.mirror ? 1 : 1.6,
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
  });
  const uniforms = {
    roomFrame: frame,
    tintTop: { value: new Color(look.top) },
    tintLow: { value: new Color(look.low) },
    hide: { value: new Vector2(...look.hide) },
    mirrored: { value: look.mirror },
  };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vHigh;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHigh = uv.y;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vHigh; uniform sampler2D roomFrame; uniform vec3 tintTop, tintLow; uniform vec2 hide; uniform float mirrored;`,
      )
      .replace(
        '#include <map_fragment>',
        `float high = smoothstep(0.08, 0.85, vHigh);
        diffuseColor = vec4(mix(tintLow, tintTop, high), mix(hide.y, hide.x, high));`,
      )
      .replace(
        '#include <opaque_fragment>',
        `vec3 look = normalize(vViewPosition);
        float bounce = mix(mix(0.07, 1.0, pow(1.0 - clamp(dot(normal, look), 0.0, 1.0), 4.0)), 0.75, mirrored);
        vec3 ray = reflect(-look, normal);
        // What stands in front of the wearer is not in the picture; the room behind, turned round and blurred, has its lights and colours.
        vec3 roomSeen = vec3(0.0);
        for (int i = 0; i < 12; i++) {
          float f = float(i) + 0.5, a = f * 2.39996;
          roomSeen += texture2D(roomFrame, clamp(0.5 - ray.xy * 0.42 + vec2(cos(a), sin(a)) * sqrt(f / 12.0) * 0.075, 0.01, 0.99)).rgb / 12.0;
        }
        // Reflections are added whole: a nearly clear lens still shines.
        outgoingLight = totalDiffuse * diffuseColor.a + totalSpecular + roomSeen * bounce * mix(vec3(0.8), diffuseColor.rgb * 0.55, mirrored);
        gl_FragColor = vec4(outgoingLight, 1.0 - (1.0 - diffuseColor.a) * (1.0 - bounce));`,
      )
      .replace('#include <premultiplied_alpha_fragment>', '');
  };
  return m;
}

interface Kit {
  pairs: { frame: BufferGeometry; glass: BufferGeometry; shadow: BufferGeometry; lens: MeshPhysicalMaterial; dark: MeshBasicMaterial }[];
  frame: MeshStandardMaterial;
  head: BufferGeometry;
  hidden: MeshBasicMaterial;
}

/** All the people of one mirror wear the same shapes and materials. */
const kits = new WeakMap<object, Kit>();

function kitFor(frame: { value: Texture | null }): Kit {
  let kit = kits.get(frame);
  if (!kit) {
    const head = new SphereGeometry(1, 40, 28);
    head.scale(1.46, 2.2, 1.9);
    head.translate(0, -0.1, -1.92);
    kit = {
      pairs: [wayfarer(), aviator(), roundShell(), shield()].map((p, i) => ({
        frame: p.frame,
        glass: p.glass,
        shadow: shadowShape(p.armY),
        lens: lensMaterial(LENSES[i], frame),
        dark: new MeshBasicMaterial({ map: shadowPaint(p), transparent: true, depthWrite: false }),
      })),
      frame: frameMaterial(),
      head,
      hidden: new MeshBasicMaterial({ colorWrite: false }),
    };
    kits.set(frame, kit);
  }
  return kit;
}

export function makeEyewear(frame: { value: Texture | null }): Eyewear {
  const kit = kitFor(frame);
  const first = kit.pairs[0];
  const root = new Group();
  // Only its depth is drawn, before everything: the far arm goes behind it.
  const head = new Mesh(kit.head, kit.hidden);
  head.renderOrder = -5;
  const shadow = new Mesh(first.shadow, first.dark);
  shadow.renderOrder = 1;
  const rims = new Mesh(first.frame, kit.frame);
  rims.renderOrder = 2;
  const glass = new Mesh(first.glass, first.lens);
  glass.renderOrder = 3;
  root.add(head, shadow, rims, glass);
  return {
    root,
    act(style) {
      const p = kit.pairs[((style % STYLES) + STYLES) % STYLES];
      shadow.geometry = p.shadow;
      shadow.material = p.dark;
      rims.geometry = p.frame;
      glass.geometry = p.glass;
      glass.material = p.lens;
    },
  };
}
