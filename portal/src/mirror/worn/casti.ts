/** Headphones with glowing animal ears. An open mouth sends sound rings and notes into the room. */
import {
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Person } from '../people.ts';
import type { Worn } from '../worn.ts';

type Dot = [number, number];

interface Stuff {
  color: string;
  metal: number;
  rough: number;
}

interface Design {
  /** Outline of an ear, foot down, its outer side to the right, against the clock from the foot. */
  ear: Dot[];
  /** Where on the band it stands (radians from the top) and how far it leans out. */
  at: number;
  lean: number;
  shell: string;
  cushion: string;
  high: string;
  low: string;
  third: string;
}

const DESIGNS: Design[] = [
  // Cat
  {
    ear: [[0.32, -0.2], [0.58, -0.12], [0.6, 0.2], [0.49, 0.62], [0.31, 1.0], [0.13, 1.2], [-0.04, 1.14], [-0.24, 0.9], [-0.46, 0.5], [-0.58, 0.14], [-0.58, -0.12], [-0.32, -0.2]],
    at: 0.5, lean: 0.36, shell: '#0c0a14', cushion: '#40385a', high: '#2fd9ff', low: '#ff3fc4', third: '#ffe14f',
  },
  // Bear
  {
    ear: [[0.3, -0.2], [0.52, 0.0], [0.64, 0.3], [0.56, 0.64], [0.3, 0.86], [0, 0.92], [-0.3, 0.86], [-0.56, 0.64], [-0.64, 0.3], [-0.52, 0.0], [-0.3, -0.2]],
    at: 0.58, lean: 0.5, shell: '#170b10', cushion: '#6a3640', high: '#ffb52e', low: '#ff3d55', third: '#ff8be0',
  },
  // Fox
  {
    ear: [[0.3, -0.2], [0.56, -0.12], [0.64, 0.22], [0.58, 0.66], [0.44, 1.12], [0.27, 1.45], [0.12, 1.42], [-0.1, 1.14], [-0.34, 0.72], [-0.52, 0.26], [-0.56, -0.12], [-0.3, -0.2]],
    at: 0.5, lean: 0.3, shell: '#081214', cushion: '#2a4d52', high: '#8dff5a', low: '#12b8ff', third: '#fff06a',
  },
  // Bunny
  {
    ear: [[0.2, -0.2], [0.33, 0.04], [0.43, 0.5], [0.46, 1.0], [0.4, 1.45], [0.22, 1.75], [0.02, 1.8], [-0.2, 1.62], [-0.36, 1.2], [-0.42, 0.7], [-0.36, 0.2], [-0.2, -0.2]],
    at: 0.38, lean: 0.2, shell: '#130f1e', cushion: '#7566a0', high: '#a873ff', low: '#ff86cf', third: '#6ff0ff',
  },
];

const STEEL: Stuff = { color: '#b9bec8', metal: 1, rough: 0.24 };
const CUP = new Vector3(1.5, -0.25, -1.72);
/** Heads are narrower at the face than at the ears: cups lie on them turned a little to the front, which also shows their lights. */
const TOE = 0.33;
const TALL = 1.1;
/** The skull with its hair, as far as headphones know it. */
const SKULL = new Vector3(0, 0.2, -1.9);
const SKULL_R = new Vector3(1.54, 2.36, 1.9);
/** Sounds in the air per person. */
const SOUNDS = 20;

const signed = (v: number, power: number): number => Math.sign(v) * Math.abs(v) ** power;

/** Pulls a rounded bar along a line. `flat` is the direction of the half thickness, size gives [half thickness, half width]. */
function bar(line: Vector3[], flat: (i: number) => Vector3, size: (k: number) => Dot, square: number, closed = false, sides = 12): BufferGeometry {
  const at: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const along = new Vector3();
  const up = new Vector3();
  const out = new Vector3();
  const n = line.length;
  for (let i = 0; i < n; i++) {
    along.subVectors(line[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], line[closed ? (i + n - 1) % n : Math.max(0, i - 1)]).normalize();
    out.copy(flat(i));
    out.addScaledVector(along, -out.dot(along)).normalize();
    up.crossVectors(along, out);
    const [a, b] = size(i / (n - 1));
    for (let j = 0; j < sides; j++) {
      const t = (j / sides) * Math.PI * 2;
      const x = signed(Math.cos(t), 2 / square) * a;
      const y = signed(Math.sin(t), 2 / square) * b;
      at.push(line[i].x + out.x * x + up.x * y, line[i].y + out.y * x + up.y * y, line[i].z + out.z * x + up.z * y);
      uv.push(i / n, j / sides);
    }
  }
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j;
      const b = i * sides + ((j + 1) % sides);
      const c = ((i + 1) % n) * sides + j;
      index.push(a, b, c, b, ((i + 1) % n) * sides + ((j + 1) % sides), c);
    }
  }
  if (!closed) {
    for (const i of [0, n - 1]) {
      const middle = at.length / 3;
      at.push(line[i].x, line[i].y, line[i].z);
      uv.push(i / n, 0);
      for (let j = 0; j < sides; j++) {
        const a = i * sides + j;
        const b = i * sides + ((j + 1) % sides);
        index.push(middle, i ? a : b, i ? b : a);
      }
    }
  }
  return sheet(at, uv, index);
}

function sheet(at: number[], uv: number[], index: number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(at, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const fromTop = (a: number): number => Math.max(0, Math.cos(a));
const bandOut = (a: number): Vector3 => new Vector3(Math.sin(a) / 1.92, fromTop(a) / 1.9, 0).normalize();
const bandWide = (a: number): number => 0.17 + 0.12 * fromTop(a) ** 1.5;

/** The band from cup (-PI/2) over the head (0) to cup (PI/2), `off` away from its middle line. It leans forward, so it shows over a fringe. */
function onBand(a: number, off = 0, z = 0): Vector3 {
  const y = 0.95 + 1.9 * fromTop(a) ** 0.86;
  return new Vector3(1.92 * signed(Math.sin(a), 0.86), y, -1.8 + 0.15 * y + z).addScaledVector(bandOut(a), off);
}

function alongBand(reach: number, count: number, off: number, z: (a: number) => number, size: (a: number) => Dot, square: number, sides = 12): BufferGeometry {
  const angle = (i: number): number => -reach + (i / count) * reach * 2;
  const line = Array.from({ length: count + 1 }, (_, i) => onBand(angle(i), off, z(angle(i))));
  return bar(line, (i) => bandOut(angle(i)), (k) => size(-reach + k * reach * 2), square, false, sides);
}

/** Puts a part made with its x outwards and its y up on the side of the head. */
const hung = (g: BufferGeometry, side: number): BufferGeometry => g.scale(1, TALL, 1).rotateY(-side * TOE).translate(CUP.x * side, CUP.y, CUP.z);

/** The same for a part made round the y axis, which turns outwards. */
const onSide = (g: BufferGeometry, side: number): BufferGeometry => hung(g.rotateZ((-side * Math.PI) / 2), side);

const lathe = (dots: Dot[], around = 48): BufferGeometry => new LatheGeometry(dots.map(([r, h]) => new Vector2(r, h)), around);

function earOutline(d: Design): Vector2[] {
  const curve = new CatmullRomCurve3(d.ear.map(([x, y]) => new Vector3(x, y, 0)), true, 'centripetal');
  return curve.getSpacedPoints(84).slice(0, 84).map((p) => new Vector2(p.x, p.y));
}

/** Outlines run against the clock, so inwards lies to the left. */
function inset(edge: Vector2[], by: number): Vector2[] {
  const n = edge.length;
  return edge.map((p, i) => {
    const t = edge[(i + 1) % n].clone().sub(edge[(i + n - 1) % n]).normalize();
    return new Vector2(p.x - t.y * by, p.y + t.x * by);
  });
}

function stand(g: BufferGeometry, d: Design, side: number): BufferGeometry {
  // Set back a little: turned outwards, the inner foot would come through the front edge of the band.
  const foot = onBand(d.at * side, 0, -0.06);
  return g.rotateY(side * 0.12).rotateX(0.04).rotateZ(-side * d.lean).translate(foot.x, foot.y, foot.z);
}

/** The frame of an ear: a thick rounded bar that follows the outline, open in the middle. */
function earShell(edge: Vector2[]): BufferGeometry {
  const line = inset(edge, 0.075);
  const inwards = line.map((p, i) => new Vector3(p.x - edge[i].x, p.y - edge[i].y, 0).normalize());
  return bar(line.map((p) => new Vector3(p.x, p.y, 0)), (i) => inwards[i], () => [0.075, 0.17], 3.2, true, 14);
}

/** The lit plate inside an ear, blown like a cushion. uv: from the middle to the rim, from the foot to the tip. */
function earPlate(edge: Vector2[], front: number): BufferGeometry {
  const RINGS = 8;
  const middle = edge.reduce((s, p) => s.add(p), new Vector2()).divideScalar(edge.length);
  const low = Math.min(...edge.map((p) => p.y));
  const high = Math.max(...edge.map((p) => p.y));
  const at: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const n = edge.length;
  for (let r = 0; r <= RINGS; r++) {
    for (let j = 0; j < n; j++) {
      const k = (r / RINGS) * 1.06;
      const y = middle.y + (edge[j].y - middle.y) * k;
      at.push(middle.x + (edge[j].x - middle.x) * k, y, front * (0.02 + 0.13 * (1 - k * k * 0.85)));
      uv.push(Math.min(1, k), (y - low) / (high - low));
      if (r < RINGS) {
        const a = r * n + j;
        const b = r * n + ((j + 1) % n);
        if (front > 0) index.push(a, a + n, b, b, a + n, b + n);
        else index.push(a, b, a + n, b, b + n, a + n);
      }
    }
  }
  return sheet(at, uv, index);
}

/** The same numbers for every point of a part. */
function marked(geo: BufferGeometry, name: string, values: number[]): BufferGeometry {
  const n = geo.getAttribute('position').count;
  const all = new Float32Array(n * values.length);
  for (let i = 0; i < n; i++) all.set(values, i * values.length);
  return geo.setAttribute(name, new Float32BufferAttribute(all, values.length));
}

/** An ear for the other side: its triangles are turned back round. */
function mirrored(g: BufferGeometry, side: number): BufferGeometry {
  if (side > 0) return g;
  const flat = (g.index ? g.toNonIndexed() : g).scale(-1, 1, 1);
  for (const name of ['position', 'normal', 'uv']) {
    const list = flat.getAttribute(name);
    const size = list.itemSize;
    const all = list.array;
    for (let k = 0; k < all.length; k += size * 3) {
      for (let c = k; c < k + size; c++) {
        const kept = all[c];
        all[c] = all[c + size];
        all[c + size] = kept;
      }
    }
  }
  return flat;
}

function solidOf(d: Design): BufferGeometry {
  const list: BufferGeometry[] = [];
  const add = (geo: BufferGeometry, stuff: Stuff): void => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute('uv');
    const c = new Color(stuff.color);
    marked(g, 'color', [c.r, c.g, c.b]);
    list.push(marked(g, 'made', [stuff.metal, stuff.rough]));
  };
  const shell: Stuff = { color: d.shell, metal: 0, rough: 0.13 };
  const soft: Stuff = { color: d.cushion, metal: 0, rough: 0.78 };
  add(alongBand(Math.PI / 2, 64, 0, () => 0, (a) => [0.085, bandWide(a)], 3.4, 14), shell);
  // Stitched into five pillows.
  add(alongBand(1.02, 70, -0.15, () => 0, (a) => [(0.075 + 0.04 * Math.abs(Math.cos(a * 7.7)) ** 0.5) * Math.min(1, (1.06 - Math.abs(a)) * 7), bandWide(a) * 0.86], 2.6, 12), soft);
  const edge = earOutline(d);
  const cushion = Array.from({ length: 19 }, (_, i): Dot => {
    const a = (i / 18) * Math.PI * 2 + Math.PI;
    return [0.66 + signed(Math.cos(a), 0.8) * 0.235, 0.17 + signed(Math.sin(a), 0.8) * 0.2];
  });
  for (const side of [1, -1]) {
    add(stand(mirrored(earShell(edge), side), d, side), shell);
    add(onSide(lathe(cushion), side), soft);
    add(onSide(lathe([[0.74, 0.33], [0.86, 0.35], [0.915, 0.4], [0.93, 0.47], [0.925, 0.52], [0.89, 0.54], [0.89, 0.6], [0.92, 0.62], [0.91, 0.69], [0.86, 0.77], [0.79, 0.81], [0.74, 0.81], [0.715, 0.78], [0.68, 0.765], [0.4, 0.79], [0, 0.8]]), side), shell);
    add(onSide(lathe([[0.27, 0.78], [0.27, 0.82], [0.25, 0.84], [0.22, 0.835], [0.2, 0.82], [0.1, 0.835], [0, 0.84]], 32), side), STEEL);
    const yoke = Array.from({ length: 29 }, (_, i) => ((i / 28) * 2 - 1) * 1.75);
    add(hung(bar(yoke.map((a) => new Vector3(side * 0.42, Math.cos(a) * 0.985, Math.sin(a) * 0.985)), () => new Vector3(1, 0, 0), () => [0.055, 0.03], 3, false, 10), side), STEEL);
    for (const z of [1, -1]) add(hung(new SphereGeometry(1, 12, 8).scale(0.085, 0.085, 0.05).translate(side * 0.42, -0.1, z), side), STEEL);
    const end = onBand((side * Math.PI) / 2);
    add(new SphereGeometry(1, 16, 12).scale(0.12, 0.2, 0.2).translate(end.x, end.y - 0.02, end.z), shell);
  }
  return mergeGeometries(list);
}

/** `part`: 0 a line of light, 1 the plate of an ear, 2 the bars on a cup, 3 the light round a cup. */
function lightsOf(d: Design): BufferGeometry {
  const list: BufferGeometry[] = [];
  const add = (g: BufferGeometry, part: number): void => void list.push(marked(g.index ? g.toNonIndexed() : g, 'part', [part]));
  const edge = earOutline(d);
  const hole = inset(edge, 0.13);
  const front = new Vector3(0, 0, 1);
  for (const side of [1, -1]) {
    const line = inset(edge, 0.15).map((p) => new Vector3(p.x, p.y, 0.14));
    add(stand(mirrored(bar(line, () => front, () => [0.036, 0.036], 2, true, 8), side), d, side), 0);
    for (const face of [1, -1]) add(stand(mirrored(earPlate(hole, face), side), d, side), 1);
    const disc = lathe([[0.69, 0.772], [0.5, 0.79], [0.28, 0.805]], 56);
    const at = disc.getAttribute('position');
    const uv = disc.getAttribute('uv');
    for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i), at.getZ(i));
    add(onSide(disc, side), 2);
    const ring = Array.from({ length: 72 }, (_, i) => new Vector3(Math.cos((i / 72) * Math.PI * 2) * 0.905, 0.57, Math.sin((i / 72) * Math.PI * 2) * 0.905));
    add(onSide(bar(ring, () => new Vector3(0, 1, 0), () => [0.036, 0.03], 2, true, 8), side), 3);
  }
  add(alongBand(1.36, 72, 0.015, (a) => bandWide(a) * 0.97, () => [0.024, 0.024], 2, 7), 0);
  return mergeGeometries(list);
}

/** Soft light in the air round every lamp: quads that always face the viewer. */
function halosOf(d: Design): BufferGeometry {
  const list: BufferGeometry[] = [];
  const add = (c: Vector3, wide: number, tall: number, turn: number, way: Vector3, which: number): void => {
    const g = new PlaneGeometry(2, 2);
    marked(g, 'middle', [c.x, c.y, c.z]);
    marked(g, 'spread', [wide, tall, turn, which]);
    list.push(marked(g, 'way', [way.x, way.y, way.z]));
  };
  const tip = Math.max(...d.ear.map(([, y]) => y));
  for (const side of [1, -1]) {
    const foot = onBand(d.at * side);
    add(new Vector3(foot.x + Math.sin(side * d.lean) * tip * 0.42, foot.y + Math.cos(d.lean) * tip * 0.42, foot.z + 0.1), 1.15, 0.65 + tip * 0.6, side * d.lean, new Vector3(0, 0, 1), 0);
    const way = new Vector3(side * Math.cos(TOE), 0, Math.sin(TOE));
    add(CUP.clone().setX(CUP.x * side).addScaledVector(way, 0.75), 1.15, 1.4, 0, way, 1);
  }
  return mergeGeometries(list);
}

/** The dark a band and two cups leave on hair and cheeks, laid on the skull. */
function shadowOf(): BufferGeometry {
  const at: number[] = [];
  const tone: number[] = [];
  const index: number[] = [];
  const p = new Vector3();
  const up = new Vector3(0, 1, 0);
  /** Onto the skull, or only out of it. */
  const lay = (always: boolean): void => {
    p.sub(SKULL).divide(SKULL_R);
    const r = p.length();
    if (always || r < 1.012) p.multiplyScalar(1.012 / r);
    p.multiply(SKULL_R).add(SKULL);
  };
  const grid = (nx: number, ny: number, point: (u: number, v: number) => void, dark: (u: number, v: number) => number): void => {
    const first = at.length / 3;
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        point(i / nx, j / ny);
        at.push(p.x, p.y, p.z);
        tone.push(0, 0, 0, dark(i / nx, j / ny));
        if (i < nx && j < ny) {
          const a = first + j * (nx + 1) + i;
          index.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1);
        }
      }
    }
  };
  grid(
    48,
    8,
    (u, v) => {
      const a = (u * 2 - 1) * 1.5;
      p.copy(onBand(a, -0.22, bandWide(a) * 0.8 + v * 0.75));
      const free = p.clone();
      lay(true);
      p.lerpVectors(free, p, Math.min(1, v * 1.6));
      lay(false);
    },
    (u, v) => 0.62 * (1 - v) ** 1.8 * Math.min(1, (1 - Math.abs(u * 2 - 1)) * 6),
  );
  for (const side of [1, -1]) {
    grid(
      40,
      6,
      (u, v) => {
        const a = u * Math.PI * 2;
        const r = 0.74 + v * 0.56;
        p.set(0, Math.cos(a) * r * TALL, Math.sin(a) * r).applyAxisAngle(up, -side * TOE);
        p.set(p.x + CUP.x * side, p.y + CUP.y, p.z + CUP.z);
        lay(true);
      },
      (_u, v) => 0.6 * (1 - v) ** 1.7,
    );
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(at, 3));
  g.setAttribute('color', new Float32BufferAttribute(tone, 4));
  g.setIndex(index);
  return g;
}

function solidMaterial(): MeshPhysicalMaterial {
  // Drawn after its own shadow, which is why it counts as transparent.
  const m = new MeshPhysicalMaterial({ vertexColors: true, ior: 2.1, envMapIntensity: 1.5, transparent: true });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 made; varying vec2 vMade;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMade = made;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vMade;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMade.y;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMade.x;')
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        // Cloth catches light along its edge and mirrors nothing.
        float cloth = smoothstep(0.6, 0.75, vMade.y);
        reflectedLight.indirectSpecular *= 1.0 - cloth * 0.8;
        reflectedLight.directSpecular *= 1.0 - cloth * 0.7;
        reflectedLight.indirectDiffuse *= 1.0 + cloth * 0.9 * pow(1.0 - saturate(dot(normal, geometryViewDir)), 2.0);`,
      );
  };
  return m;
}

const music = /* glsl */ `
  uniform float now, sing;
  // A slow house beat that nobody hears: every lamp agrees on it.
  float beat() { return exp(-fract(now * 1.95) * 3.6); }
  float loud(float i) {
    float s = 0.5 + 0.3 * sin(now * (4.1 + 3.0 * fract(i * 0.371)) + i * 2.4) + 0.2 * sin(now * (9.0 + 4.0 * fract(i * 0.617)) + i * 5.1);
    return clamp(s * (0.4 + 0.85 * beat()) + sing * 0.25, 0.04, 1.0);
  }
`;

/** Colour is added whole, alpha says how much of what lies behind is covered. */
const glowing = { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, transparent: true, clipping: true } as const;

const lampVertex = /* glsl */ `
  #include <clipping_planes_pars_vertex>
  attribute float part;
  varying vec3 vN, vV; varying vec2 vUv; varying float vPart;
  void main() {
    #include <begin_vertex>
    #include <project_vertex>
    #include <clipping_planes_vertex>
    vN = normalMatrix * normal;
    vV = -mvPosition.xyz;
    vUv = uv;
    vPart = part;
  }
`;

const lampFragment = /* glsl */ `
  #include <clipping_planes_pars_fragment>
  uniform vec3 high, low;
  varying vec3 vN, vV; varying vec2 vUv; varying float vPart;
  ${music}
  void main() {
    #include <clipping_planes_fragment>
    vec3 n = normalize(vN);
    float facing = abs(dot(n, normalize(vV)));
    vec3 c; float a = 1.0;
    if (vPart < 0.5) {
      // A tube of light: white in its heart, coloured at its edge.
      c = mix(high, vec3(1.0), 0.42 * facing * facing * facing) * (1.0 + 0.45 * beat() + 0.3 * sing);
    } else if (vPart < 1.5) {
      // Frosted plate, lit from its rim; every second beat sends a wave up to the tip.
      vec3 hue = mix(low, high, smoothstep(0.05, 0.95, vUv.y));
      float wave = fract(now * 0.975) * 1.7 - 0.3;
      c = hue * (0.66 + 0.5 * vUv.x * vUv.x + 0.16 * beat() + 0.25 * sing);
      c += mix(hue, vec3(1.0), 0.35) * exp(-pow(abs(vUv.y - wave) * 5.5, 2.0)) * (0.3 + 0.35 * sing);
      c += vec3(0.4) * pow(max(dot(n, normalize(vec3(-0.25, 0.62, 0.74))), 0.0), 60.0);
    } else if (vPart < 2.5) {
      float r = length(vUv), turn = atan(vUv.y, vUv.x) / 6.28318 + 0.5;
      float i = min(floor(turn * 20.0), 19.0), across = abs(fract(turn * 20.0) - 0.5);
      float far = 0.37 + 0.31 * pow(loud(min(i, 19.0 - i)), 0.75);
      float aa = fwidth(r) + 0.004, ab = 3.2 * aa / r;
      float lane = smoothstep(0.32 - aa, 0.32 + aa, r) * smoothstep(0.33 + ab, 0.33 - ab, across);
      float on = smoothstep(far + aa, far - aa, r) * lane;
      vec3 hue = mix(low, high, smoothstep(0.36, 0.62, r));
      // The unlit rest of a bar glimmers, so the lit part reads as a level.
      c = hue * (on * 1.35 + 0.1 * lane * smoothstep(0.685, 0.685 - aa * 2.0, r));
      a = on;
    } else {
      float run = 0.5 + 0.5 * sin(vUv.x * 12.5664 - now * 3.2);
      c = mix(mix(low, high, run), vec3(1.0), 0.45 * facing * facing) * (0.65 + 0.55 * run + 0.5 * beat() + 0.3 * sing);
    }
    gl_FragColor = vec4(c, a);
  }
`;

const haloVertex = /* glsl */ `
  #include <clipping_planes_pars_vertex>
  attribute vec3 middle, way; attribute vec4 spread;
  varying vec2 vP; varying float vWhich, vOn;
  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(middle, 1.0);
    vec2 x = modelViewMatrix[0].xy;
    float size = length(modelViewMatrix[0].xyz);
    float roll = atan(x.y, max(abs(x.x), 1e-5)) - spread.z;
    vec2 q = position.xy * spread.xy;
    mvPosition.xy += vec2(cos(roll) * q.x - sin(roll) * q.y, sin(roll) * q.x + cos(roll) * q.y) * size;
    // Nearer along the line of sight, so its own lamp does not cut it, but a head in front does.
    mvPosition.xyz *= 1.0 + 0.8 * size / mvPosition.z;
    // The lamp on the far side of a turned head lights nothing here.
    vOn = smoothstep(-0.15, 0.4, normalize(normalMatrix * way).z);
    vP = position.xy;
    vWhich = spread.w;
    #include <clipping_planes_vertex>
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const haloFragment = /* glsl */ `
  #include <clipping_planes_pars_fragment>
  uniform vec3 high, low;
  varying vec2 vP; varying float vWhich, vOn;
  ${music}
  void main() {
    #include <clipping_planes_fragment>
    float r = length(vP);
    float soft = exp(-r * r * 3.6) * smoothstep(1.0, 0.6, r);
    vec3 c = mix(mix(low, high, smoothstep(-0.6, 0.5, vP.y)), high, vWhich * 0.5);
    gl_FragColor = vec4(c * soft * vOn * (0.2 - 0.09 * vWhich) * (1.0 + 0.6 * beat() + 0.7 * sing), 0.0);
  }
`;

const soundVertex = /* glsl */ `
  #include <clipping_planes_pars_vertex>
  attribute vec4 at, how; attribute vec3 tone;
  varying vec2 vP; varying vec4 vHow; varying vec3 vTone;
  void main() {
    // They live in the room, not on the head: the model matrix only tells the size of a head.
    vec4 mvPosition = viewMatrix * vec4(at.xyz, 1.0);
    vec2 q = position.xy * vec2(how.w, 1.0);
    mvPosition.xy += vec2(cos(how.z) * q.x - sin(how.z) * q.y, sin(how.z) * q.x + cos(how.z) * q.y) * at.w;
    // In front of the one who sings, behind whoever stands nearer.
    mvPosition.xyz *= 1.0 + 1.2 * length(modelMatrix[0].xyz) / mvPosition.z;
    vP = position.xy;
    vHow = how;
    vTone = tone;
    #include <clipping_planes_vertex>
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const soundFragment = /* glsl */ `
  #include <clipping_planes_pars_fragment>
  uniform vec3 high, low;
  varying vec2 vP; varying vec4 vHow; varying vec3 vTone;
  // A line that grows thinner from one end to the other.
  float stroke(vec2 p, vec2 a, vec2 b, float ra, float rb) {
    vec2 d = b - a;
    float k = clamp(dot(p - a, d) / dot(d, d), 0.0, 1.0);
    return length(p - a - d * k) - mix(ra, rb, k);
  }
  // The head of a note has two small ears, like the one who sings it.
  float head(vec2 p) {
    float c = cos(0.35), s = sin(0.35);
    vec2 q = vec2(c * p.x + s * p.y, c * p.y - s * p.x);
    float d = (length(q / vec2(0.285, 0.235)) - 1.0) * 0.235;
    d = min(d, stroke(p, vec2(-0.17, 0.08), vec2(-0.215, 0.275), 0.105, 0.03));
    return min(d, stroke(p, vec2(0.03, 0.12), vec2(0.06, 0.3), 0.105, 0.03));
  }
  void main() {
    #include <clipping_planes_fragment>
    float age = vHow.y, r = length(vP);
    float fade = smoothstep(0.0, vHow.x < 0.5 ? 0.22 : 0.17, age) * smoothstep(1.0, 0.5, age);
    vec3 c; float a;
    if (vHow.x < 0.5) {
      float turn = atan(vP.y, vP.x);
      float ripple = 0.014 * sin(turn * 3.0 + age * 12.0);
      float d = abs(r - 0.76 - ripple), e = abs(r - 0.54 - ripple * 1.4);
      float w = fwidth(r) + 0.006;
      float on = smoothstep(0.038 + w, 0.038 - w, d) + 0.5 * smoothstep(0.02 + w, 0.02 - w, e);
      vec3 hue = mix(vTone, high, 0.5 + 0.5 * sin(turn + age * 5.0));
      a = on * 0.85;
      c = mix(hue, vec3(1.0), 0.25) * on * 1.15 + hue * exp(-d * 13.0) * 0.3 * smoothstep(1.0, 0.86, r);
    } else {
      vec2 p = vP * 1.12;
      float d;
      if (vHow.x < 1.5) {
        d = min(head(p - vec2(-0.14, -0.5)), stroke(p, vec2(0.11, -0.44), vec2(0.11, 0.62), 0.042, 0.042));
        d = min(d, stroke(p, vec2(0.12, 0.6), vec2(0.4, 0.28), 0.075, 0.06));
        d = min(d, stroke(p, vec2(0.4, 0.28), vec2(0.4, 0.0), 0.06, 0.015));
      } else {
        d = min(head(p - vec2(-0.5, -0.52)), head(p - vec2(0.26, -0.38)));
        d = min(d, min(stroke(p, vec2(-0.25, -0.46), vec2(-0.25, 0.46), 0.042, 0.042), stroke(p, vec2(0.51, -0.32), vec2(0.51, 0.6), 0.042, 0.042)));
        d = min(d, stroke(p, vec2(-0.23, 0.44), vec2(0.49, 0.58), 0.085, 0.085));
      }
      float w = fwidth(d) + 0.004;
      float on = smoothstep(w, -w, d);
      // Rounded like a sweet: bright above, deeper towards its edge.
      float body = smoothstep(0.0, -0.1, d);
      vec3 hue = mix(vTone * 0.72, mix(vTone, vec3(1.0), 0.3), clamp(p.y * 0.5 + 0.35 + body * 0.35, 0.0, 1.0));
      a = on;
      c = hue * on * 1.15 + vTone * exp(-max(d, 0.0) * 11.0) * 0.3 * (1.0 - on) * smoothstep(1.0, 0.75, max(abs(vP.x), abs(vP.y)));
    }
    gl_FragColor = vec4(c, a) * fade;
  }
`;

interface Kit {
  solid: BufferGeometry;
  lights: BufferGeometry;
  halos: BufferGeometry;
  tones: Color[];
  high: { value: Color };
  low: { value: Color };
}

interface Common {
  skull: BufferGeometry;
  shadow: BufferGeometry;
  hidden: MeshBasicMaterial;
  dark: MeshBasicMaterial;
  stuff: MeshPhysicalMaterial;
  quad: PlaneGeometry;
}

const kits: (Kit | undefined)[] = [];
let common: Common | null = null;

function kitFor(variant: number): Kit {
  const d = DESIGNS[variant];
  const tones = [new Color(d.high), new Color(d.low), new Color(d.third)];
  return (kits[variant] ??= { solid: solidOf(d), lights: lightsOf(d), halos: halosOf(d), tones, high: { value: tones[0] }, low: { value: tones[1] } });
}

/** The mirror's camera stands here, everything worn at 1. */
const EYE_Z = 7;

const swing = (v: number): number => Math.max(-0.085, Math.min(0.085, v));

export function makeCasti(slot: number): Worn {
  // All designs are built with the first, before the show: a second person must not cost frames.
  for (let v = 0; v < DESIGNS.length; v++) kitFor(v);
  const kit = kitFor(slot % DESIGNS.length);
  const shared = (common ??= {
    // The second ball is the face: without cheeks the far cushion would lie over a turned one.
    skull: mergeGeometries([
      new SphereGeometry(1, 48, 34).scale(SKULL_R.x, SKULL_R.y, SKULL_R.z).translate(SKULL.x, SKULL.y, SKULL.z),
      new SphereGeometry(1, 32, 22).scale(1.32, 1.6, 1.25).translate(0, -0.75, -0.75),
    ]),
    shadow: shadowOf(),
    hidden: new MeshBasicMaterial({ colorWrite: false }),
    dark: new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: DoubleSide }),
    stuff: solidMaterial(),
    quad: new PlaneGeometry(2, 2),
  });
  // Own numbers per person, one program for all.
  const uniforms = { now: { value: 0 }, sing: { value: 0 }, high: kit.high, low: kit.low };
  const root = new Group();
  const set = new Group();
  const skull = new Mesh(shared.skull, shared.hidden);
  skull.renderOrder = -5;
  const shadow = new Mesh(shared.shadow, shared.dark);
  shadow.renderOrder = 1;
  const solid = new Mesh(kit.solid, shared.stuff);
  solid.renderOrder = 2;
  const lights = new Mesh(kit.lights, new ShaderMaterial({ ...glowing, vertexShader: lampVertex, fragmentShader: lampFragment, uniforms }));
  lights.renderOrder = 3;
  const halos = new Mesh(kit.halos, new ShaderMaterial({ ...glowing, vertexShader: haloVertex, fragmentShader: haloFragment, uniforms, depthWrite: false }));
  halos.renderOrder = 4;

  const air = new InstancedBufferGeometry();
  air.setIndex(shared.quad.index);
  air.setAttribute('position', shared.quad.getAttribute('position'));
  const at = new InstancedBufferAttribute(new Float32Array(SOUNDS * 4), 4).setUsage(DynamicDrawUsage);
  const how = new InstancedBufferAttribute(new Float32Array(SOUNDS * 4), 4).setUsage(DynamicDrawUsage);
  const tone = new InstancedBufferAttribute(new Float32Array(SOUNDS * 3), 3).setUsage(DynamicDrawUsage);
  air.setAttribute('at', at);
  air.setAttribute('how', how);
  air.setAttribute('tone', tone);
  air.instanceCount = SOUNDS;
  const sounds = new Mesh(air, new ShaderMaterial({ ...glowing, vertexShader: soundVertex, fragmentShader: soundFragment, uniforms, depthWrite: false }));
  sounds.renderOrder = 6;
  for (const m of [halos, sounds]) m.frustumCulled = false;

  // The set turns about the ears, where it is held.
  set.position.copy(CUP).setX(0);
  for (const m of [solid, lights, halos]) {
    m.position.copy(set.position).negate();
    set.add(m);
  }
  root.add(skull, shadow, set, sounds);

  /** For each sound: seconds lived, life, way x, way y, size, sway. */
  const live = new Float32Array(SOUNDS * 6);
  const mouth = new Vector3();
  let next = 0;
  let count = 0;
  let side = slot % 2 ? -1 : 1;
  let ringIn = 0;
  let noteIn = 0;
  let open = false;
  let who = -1;
  let seen = -9;
  let lastX = 0;
  let lastY = 0;
  let lastRoll = 0;
  const lean = { x: 0, vx: 0, z: 0, vz: 0 };

  const send = (note: boolean, unit: number): void => {
    const i = next;
    next = (next + 1) % SOUNDS;
    count++;
    const wild = Math.sin(count * 12.9898) * 0.5 + 0.5;
    const o = i * 6;
    live[o] = 0;
    live[o + 1] = note ? 2.1 + wild * 0.5 : 1.25;
    // Thrown clear of the face first; then notes rise beside it, above the flat path of the rings.
    live[o + 2] = side * (note ? 3.1 + wild * 0.9 : 3.1) * unit;
    live[o + 3] = (note ? 1.15 + (1 - wild) * 0.5 : 0.25) * unit;
    live[o + 4] = (note ? 0.62 + wild * 0.18 : 1.05) * unit;
    live[o + 5] = wild * 6.28;
    at.setXYZW(i, mouth.x, mouth.y, mouth.z, 0);
    how.setXYZW(i, note ? (count % 3 === 0 ? 2 : 1) : 0, 0, note ? 0 : Math.atan2(0.25, side * 3.1), note ? 1 : 0.5);
    const c = kit.tones[count % 3];
    tone.setXYZ(i, c.r, c.g, c.b);
    tone.needsUpdate = true;
  };

  return {
    root,
    act(p: Person, t: number, dt: number): void {
      const h = p.head;
      // Whoever looks larger stands nearer: moved towards the eye and shrunk as much, it looks the same but covers the ones behind.
      const near = 1 - (Math.min(0.3, h.eyeR) * 9) / (EYE_Z - 1);
      root.position.set(root.position.x * near, root.position.y * near, EYE_Z - (EYE_Z - root.position.z) * near);
      root.scale.multiplyScalar(near);
      const unit = root.scale.x;
      uniforms.now.value = t % 600;
      if (dt <= 0 || dt > 0.25 || p.id !== who || t - seen > 0.4) {
        who = p.id;
        lean.x = lean.vx = lean.z = lean.vz = 0;
        live.fill(0);
        for (let i = 0; i < SOUNDS; i++) at.setW(i, 0);
        uniforms.sing.value = ringIn = 0;
        noteIn = 0.2;
        open = false;
      } else {
        // What sits on a head comes after it, then settles.
        const pace = 1 / (dt * Math.max(0.01, h.eyeR));
        const step = Math.min(dt, 0.05) / 2;
        const toZ = swing((h.eyeX - lastX) * pace * 0.012 - ((h.roll - lastRoll) / dt) * 0.03);
        const toX = swing((h.eyeY - lastY) * pace * 0.014);
        for (let i = 0; i < 2; i++) {
          lean.vz += ((toZ - lean.z) * 420 - lean.vz * 17) * step;
          lean.z += lean.vz * step;
          lean.vx += ((toX - lean.x) * 420 - lean.vx * 17) * step;
          lean.x += lean.vx * step;
        }
        open = h.mouth > (open ? 0.09 : 0.14);
        uniforms.sing.value += ((open ? Math.min(1, 0.4 + h.mouth) : 0) - uniforms.sing.value) * (1 - Math.exp(-dt * 12));
        if (Math.abs(h.yaw) > 0.12) side = Math.sign(h.yaw);
        ringIn -= dt;
        noteIn -= dt;
        if (open && h.eyes > 0.5) {
          mouth.set(side * 0.55, -1.6 - Math.min(0.35, h.mouth * 0.4), 0.3).applyQuaternion(root.quaternion).multiplyScalar(unit).add(root.position);
          if (ringIn <= 0) {
            ringIn = 0.42;
            send(false, unit);
          }
          if (noteIn <= 0) {
            noteIn = 0.5;
            send(true, unit);
          }
        }
        for (let i = 0; i < SOUNDS; i++) {
          const o = i * 6;
          const life = live[o + 1];
          if (!life) continue;
          const s = (live[o] += dt);
          const k = s / life;
          if (k >= 1) {
            live[o + 1] = 0;
            at.setW(i, 0);
            continue;
          }
          const note = how.getX(i) > 0.5;
          const sway = live[o + 5] + s * 3.1;
          // Quick out of the mouth, then carried by the air.
          const slow = Math.exp(-s * (note ? 1.3 : 1.1)) * dt;
          at.setX(i, at.getX(i) + live[o + 2] * slow + (note ? Math.cos(sway) * 0.28 * unit * dt : 0));
          at.setY(i, at.getY(i) + live[o + 3] * (note ? dt : slow));
          at.setW(i, live[o + 4] * (note ? Math.min(1, 0.2 + k * 3) : 0.3 + 0.95 * Math.sqrt(k)));
          how.setY(i, k);
          if (note) how.setZ(i, Math.sin(sway) * 0.24);
        }
      }
      at.needsUpdate = how.needsUpdate = true;
      lastX = h.eyeX;
      lastY = h.eyeY;
      lastRoll = h.roll;
      seen = t;
      set.rotation.set(lean.x, 0, lean.z);
    },
  };
}
