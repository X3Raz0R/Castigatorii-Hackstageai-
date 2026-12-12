/** "Regatul tău": a gold crown with stones, glints that answer to every turn of the head, and gold dust. */
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DataTexture,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Points,
  RepeatWrapping,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  Vector3,
} from 'three';
import type { WebGLRenderer } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Person } from '../people.ts';
import type { Worn } from '../worn.ts';

/** Heads are longer than wide, and so is what sits on them. */
const RX = 1.47;
const RZ = 1.6;
const MEAN = 1.53;
const TEETH = 8;
const STEP = (Math.PI * 2) / TEETH;
/** Where the band's lower edge lies on the head, and the middle of its ring. */
const SEAT = new Vector3(0, 1.74, -1.78);
const BAND = 0.42;
/** The drawing of the relief: band below, a plain strip, the leaf above. */
const SHEET = 512;
const BAND_V = 150 / SHEET;
const PLAIN_V = 175 / SHEET;
const LEAF_V = 200 / SHEET;

type Dot = [number, number];
type Dot3 = [number, number, number];

interface Variant {
  gold: string;
  gem: string;
}

const VARIANTS: Variant[] = [
  { gold: '#ffc65a', gem: '#d3062a' },
  { gold: '#ffba62', gem: '#00a259' },
  { gold: '#ffdf9a', gem: '#0a55e6' },
  { gold: '#eeb04a', gem: '#8f2be6' },
];

/** From round the ring, up and outwards, to where it is. The crown opens a little towards the top. */
function place(angle: number, y: number, out: number, to = new Vector3()): Vector3 {
  const s = Math.sin(angle);
  const c = Math.cos(angle);
  const n = 1 / Math.hypot(s / RX, c / RZ);
  const open = 1 + 0.075 * y;
  return to.set(RX * open * s + (out * n * s) / RX, y, RZ * open * c + (out * n * c) / RZ);
}

/** A skin of nx by ny pieces; u to the right and v up, seen from its lit side. */
function skin(nx: number, ny: number, at: (u: number, v: number) => Dot3, paint: (u: number, v: number) => Dot, back = false): BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const p = new Vector3();
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= nx; i++) {
      place(...at(i / nx, j / ny), p);
      pos.push(p.x, p.y, p.z);
      uv.push(...paint(i / nx, j / ny));
      if (i === nx || j === ny) continue;
      const a = j * (nx + 1) + i;
      const b = a + nx + 1;
      if (back) index.push(a, b, a + 1, a + 1, b, b + 1);
      else index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const plain = (): Dot => [0.5, PLAIN_V];

function smooth(dots: Dot[], k: number): number {
  const i = Math.min(dots.length - 2, dots.findIndex((_, n) => n === dots.length - 1 || dots[n + 1][0] >= k));
  const [a, b] = [dots[i], dots[i + 1]];
  const f = (k - a[0]) / (b[0] - a[0]);
  return a[1] + (b[1] - a[1]) * f * f * (3 - 2 * f);
}

/** Half the width of a leaf on its way up: a foot, a waist, a belly, a point. */
const LEAF: Dot[] = [[0, 0.36], [0.17, 0.2], [0.5, 0.335], [0.82, 0.125], [1, 0.012]];
const HIGH = [1.2, 0.98];
const highOf = (n: number): number => HIGH[n === 0 ? 0 : 1];

function leafAt(n: number, u: number, v: number): Dot3 {
  const x = u * 2 - 1;
  const w = smooth(LEAF, v);
  // A ridge down the middle and cheeks that swell: each half catches a different lamp.
  const dome = (0.085 * (1 - x * x) + 0.06 * (1 - Math.abs(x)) ** 1.5) * Math.min(1, w / 0.2);
  return [n * STEP + (x * w) / MEAN, BAND - 0.05 + v * highOf(n), dome + 0.13 * v * v];
}

/** A drawn wire that gets thinner; its seam hides on the inner side. */
function wire(middle: number, dots: Dot[], count: number, size: (k: number) => Dot, out: (k: number) => number): BufferGeometry {
  const line = new CatmullRomCurve3(dots.map(([x, y]) => new Vector3(x, y, 0)), false, 'centripetal').getSpacedPoints(count);
  return skin(
    8,
    count,
    (u, v) => {
      const i = Math.round(v * count);
      const a = line[Math.max(0, i - 1)];
      const b = line[Math.min(count, i + 1)];
      const l = Math.hypot(b.x - a.x, b.y - a.y);
      const t = u * Math.PI * 2 - Math.PI / 2;
      const [wide, deep] = size(v);
      const side = Math.cos(t) * wide;
      return [middle + (line[i].x - ((b.y - a.y) / l) * side) / MEAN, line[i].y + ((b.x - a.x) / l) * side, out(v) + Math.sin(t) * deep];
    },
    plain,
  );
}

const side = new Vector3();
const up = new Vector3();
const front = new Vector3();

/** Stands a thing made lying on its back (+z up) on the crown, facing outwards. */
function stand(g: BufferGeometry, angle: number, y: number, out: number): BufferGeometry {
  const at = place(angle, y, out);
  side.copy(place(angle + 0.01, y, out)).sub(at).normalize();
  up.copy(place(angle, y + 0.01, out)).sub(at).normalize();
  front.crossVectors(side, up).normalize();
  return g.applyMatrix4(new Matrix4().makeBasis(side, up, front).setPosition(at));
}

/** Flat faces, as a cutter grinds them. */
function cut(rx: number, ry: number, high: number, sides = 8): BufferGeometry {
  const ring = (r: number, z: number, turn: number): Vector3[] => Array.from({ length: sides }, (_, i) => new Vector3(Math.cos(((i + turn) / sides) * Math.PI * 2) * r * rx, Math.sin(((i + turn) / sides) * Math.PI * 2) * r * ry, z * high));
  const low = ring(1, 0, 0);
  const mid = ring(0.84, 0.62, 0.5);
  const top = ring(0.52, 1, 0);
  const pos: number[] = [];
  const face = (...p: Vector3[]): void => p.forEach((q) => pos.push(q.x, q.y, q.z));
  const middle = new Vector3(0, 0, high);
  for (let i = 0; i < sides; i++) {
    const k = (i + 1) % sides;
    face(low[i], low[k], mid[i]);
    face(low[k], mid[k], mid[i]);
    face(mid[i], mid[k], top[k]);
    face(top[i], mid[i], top[k]);
    face(middle, top[i], top[k]);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** metal, rough, 1 for a coloured stone and 0 for a pearl. */
function stuff(g: BufferGeometry, made: Dot3): BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g;
  flat.deleteAttribute('uv');
  const n = flat.getAttribute('position').count;
  const list = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) list.set(made, i * 3);
  flat.setAttribute('made', new BufferAttribute(list, 3));
  return flat;
}

interface Shapes {
  gold: BufferGeometry;
  stones: BufferGeometry;
  glints: BufferGeometry;
  shadow: BufferGeometry;
  head: BufferGeometry;
  hair: BufferGeometry;
}

function shapes(): Shapes {
  const gold: BufferGeometry[] = [];
  const stones: BufferGeometry[] = [];
  const spark: { at: Vector3; way: Vector3; size: number }[] = [];
  const GEM: Dot3 = [0.62, 0.08, 1];
  const PEARL: Dot3 = [0, 0.2, 0];

  const shine = (angle: number, y: number, out: number, size: number, lean = 0): void => {
    const at = place(angle, y, out);
    spark.push({ at, way: new Vector3(Math.sin(angle + lean) / RX, 0.12, Math.cos(angle + lean) / RZ).normalize(), size });
  };
  const gem = (angle: number, y: number, out: number, rx: number, ry: number, size: number): void => {
    const collar = new TorusGeometry(1, 0.2, 6, 16);
    collar.scale(rx * 1.08, ry * 1.08, Math.min(rx, ry) * 1.5);
    const uv = collar.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, PLAIN_V);
    gold.push(stand(collar, angle, y, out));
    stones.push(stand(stuff(cut(rx, ry, Math.min(rx, ry) * 0.75), GEM), angle, y, out));
    shine(angle, y + ry * 0.35, out + rx, size, 0.1);
  };
  const ball = (angle: number, y: number, out: number, r: number): void => {
    stones.push(stand(stuff(new SphereGeometry(r, 12, 9), PEARL), angle, y, out));
    // The cup it sits in.
    const cup = new SphereGeometry(r * 0.86, 10, 5);
    cup.scale(1, 0.55, 1);
    const uv = cup.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, PLAIN_V);
    gold.push(stand(cup, angle, y - r * 0.78, out));
    shine(angle, y + r * 0.4, out + r * 0.8, 0.85);
  };

  // The band: two beaded rolls and a sunk field between them, round as a real casting, also inside.
  const edge: Dot[] = [[0.02, -0.05], [-0.012, -0.02], [-0.016, 0.03], [0.01, 0.068], [0.05, 0.078], [0.08, 0.056], [0.1, 0.026], [0.21, 0.036], [0.32, 0.026], [0.34, 0.056], [0.37, 0.078], [0.41, 0.068], [0.435, 0.03], [0.43, -0.02], [0.4, -0.05], [0.02, -0.05]];
  gold.push(
    skin(
      112,
      edge.length - 1,
      (u, v) => {
        const [y, out] = edge[Math.round(v * (edge.length - 1))];
        return [(u * 2 - 1) * Math.PI, y, out];
      },
      (u, v) => [u * TEETH, Math.min(1, Math.max(0, edge[Math.round(v * (edge.length - 1))][0] / BAND)) * BAND_V],
    ),
  );

  for (let n = 0; n < TEETH; n++) {
    const a = n * STEP;
    const h = highOf(n);
    gold.push(skin(12, 20, (u, v) => leafAt(n, u, v), (u, v) => [u, LEAF_V + (0.99 - LEAF_V) * v]));
    gold.push(skin(4, 12, (u, v) => { const p = leafAt(n, u, v); return [p[0], p[1], p[2] * 0.4 - 0.045 * (1 - (u * 2 - 1) ** 2) + 0.08 * v * v]; }, (u, v) => [u, LEAF_V + (0.99 - LEAF_V) * v], true));
    const belly = leafAt(n, 0.5, 0.46);
    gem(a, belly[1], belly[2] - 0.03, n ? 0.125 : 0.165, n ? 0.17 : 0.225, n ? 1 : 1.35);
    ball(a, BAND - 0.05 + h + 0.06, 0.14, n ? 0.085 : 0.1);
    gem(a, BAND / 2, 0.035, 0.165, 0.115, 0.95);
    for (const s of [-1, 1]) {
      const rim = leafAt(n, 0.5 + s * 0.46, 0.56);
      shine(rim[0], rim[1], rim[2] + 0.03, 0.7, s * 0.5);
      shine(a + s * STEP * 0.3, BAND - 0.02, 0.08, 0.5, s * 0.25);
    }

    // Between two leaves an onion arch with a pearl on top and a stone hung in it.
    const b = a + STEP / 2;
    for (const s of [-1, 1]) {
      const arch: Dot[] = [[0.4, BAND - 0.04], [0.405, 0.56], [0.33, 0.72], [0.18, 0.82], [0.06, 0.95], [0.006, 1.1]];
      gold.push(wire(b, arch.map(([x, y]): Dot => [x * s, y]), 16, (k) => [0.052 - 0.016 * k, 0.06 - 0.016 * k], (k) => 0.03 + 0.07 * k));
      const curl: Dot[] = [[0.31, BAND - 0.02], [0.3, 0.56], [0.2, 0.63], [0.12, 0.56], [0.17, 0.49], [0.215, 0.535]];
      gold.push(wire(b, curl.map(([x, y]): Dot => [x * s, y]), 14, (k) => [0.036 - 0.012 * k, 0.04 - 0.01 * k], () => 0.035));
    }
    ball(b, 1.17, 0.1, 0.085);
    gem(b, 0.73, 0.06, 0.075, 0.075, 0.75);
    gem(b, BAND / 2, 0.035, 0.07, 0.07, 0.6);
  }

  const glints = new BufferGeometry();
  glints.setAttribute('position', new Float32BufferAttribute(spark.flatMap((s) => [...s.at]), 3));
  glints.setAttribute('way', new Float32BufferAttribute(spark.flatMap((s) => [...s.way]), 3));
  glints.setAttribute('seed', new Float32BufferAttribute(spark.flatMap((s, i) => [(i * 0.6180339) % 1, (i * 0.7548777) % 1, s.size]), 3));

  const head = new SphereGeometry(1, 28, 20);
  const at = head.getAttribute('position');
  // Higher than a skull: the far side of the crown goes behind the hair.
  for (let i = 0; i < at.count; i++) {
    const y = at.getY(i);
    // Fuller than a ball at the top, as hair is.
    const full = y > 0 ? Math.sqrt((1 - y ** 3) / Math.max(1e-4, 1 - y * y)) : 1;
    at.setXYZ(i, at.getX(i) * full * 1.48, y * (y > 0 ? 2.75 : 2.25), at.getZ(i) * full * 1.86 - 2);
  }

  // Hair fills the ring: without it the far half of the band showed as two hooks at its ends.
  const hair = new CylinderGeometry(1, 1, 0.95, 40);
  hair.scale(RX - 0.06, 1, RZ - 0.06);
  hair.translate(0, -0.2, 0);

  return {
    gold: mergeGeometries(gold),
    stones: mergeGeometries(stones),
    glints,
    // A collar of shade just under the band, where no lamp reaches.
    shadow: skin(48, 6, (u, v) => [(u * 2 - 1) * Math.PI, 0.1 - (1 - v) * 0.62, -0.03 + 0.13 * (1 - v)], (u, v) => [u, v]),
    head,
    hair,
  };
}

/** Draws how high the metal stands: grey is the surface, white is raised, black is cut in. */
function relief(g: CanvasRenderingContext2D): void {
  g.fillStyle = '#808080';
  g.fillRect(0, 0, SHEET, SHEET);
  g.lineCap = g.lineJoin = 'round';
  const stroke = (color: string, width: number, path: () => void): void => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    path();
    g.stroke();
  };
  // Band: grains on both rolls, scrolls on the sunk field. One sheet goes round an eighth of the crown.
  g.fillStyle = '#4a4a4a';
  g.fillRect(0, 0, SHEET, 30);
  g.fillRect(0, 120, SHEET, 30);
  g.fillStyle = '#ffffff';
  for (let i = 0; i < 10; i++) {
    for (const y of [15, 135]) {
      g.beginPath();
      g.ellipse((i + 0.5) * 51.2, y, 20, 14, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
  g.fillStyle = '#303030';
  g.fillRect(0, 36, SHEET, 78);
  for (const s of [-1, 1]) {
    const x = (d: number): number => 256 + s * d;
    for (const [color, width] of [['#b0b0b0', 15], ['#f4f4f4', 8]] as const) {
      stroke(color, width, () => {
        g.moveTo(x(46), 98);
        g.bezierCurveTo(x(70), 110, x(92), 100, x(100), 80);
        g.bezierCurveTo(x(110), 46, x(152), 40, x(160), 70);
        g.bezierCurveTo(x(164), 96, x(130), 98, x(130), 76);
      });
      stroke(color, width * 0.8, () => {
        g.moveTo(x(96), 92);
        g.quadraticCurveTo(x(72), 74, x(62), 48);
        g.moveTo(x(150), 100);
        g.quadraticCurveTo(x(176), 100, x(184), 76);
        g.moveTo(x(102), 62);
        g.quadraticCurveTo(x(100), 48, x(88), 46);
      });
    }
  }
  // Leaf: a rolled rim, a deep line inside it, a rib and veins.
  const low = 200;
  const tall = SHEET - low;
  for (const s of [-1, 1]) {
    const x = (d: number): number => 256 + s * d;
    stroke('#f0f0f0', 46, () => { g.moveTo(x(250), low); g.lineTo(x(250), SHEET); });
    stroke('#262626', 22, () => { g.moveTo(x(206), low); g.lineTo(x(206), SHEET); });
    for (let k = 0; k < 6; k++) {
      const y = low + 8 + k * tall * 0.17;
      stroke('#333333', 15, () => { g.moveTo(x(22), y); g.quadraticCurveTo(x(120), y + 8, x(186), y + 62); });
      stroke('#d2d2d2', 10, () => { g.moveTo(x(30), y + 20); g.quadraticCurveTo(x(120), y + 28, x(180), y + 78); });
    }
  }
  stroke('#f4f4f4', 24, () => { g.moveTo(256, low + 6); g.lineTo(256, SHEET); });
  g.fillStyle = '#808080';
  g.fillRect(0, 152, SHEET, 46);
}

interface Engraved {
  bumps: DataTexture;
  wear: CanvasTexture;
}

function engraved(): Engraved {
  const draw = (blur: number, from?: HTMLCanvasElement): HTMLCanvasElement => {
    const c = document.createElement('canvas');
    c.width = c.height = SHEET;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    if (from) {
      g.filter = `blur(${blur}px)`;
      g.drawImage(from, 0, 0);
    } else relief(g);
    return c;
  };
  const soft = draw(2.2, draw(0));
  const g = soft.getContext('2d')!;
  const picture = g.getImageData(0, 0, SHEET, SHEET);
  const h = picture.data;
  const high = (x: number, y: number): number => h[(Math.min(SHEET - 1, Math.max(0, y)) * SHEET + ((x + SHEET) % SHEET)) * 4] / 255;
  const bumps = new Uint8Array(SHEET * SHEET * 4);
  const worn = g.createImageData(SHEET, SHEET);
  for (let y = 0; y < SHEET; y++) {
    for (let x = 0; x < SHEET; x++) {
      const i = (y * SHEET + x) * 4;
      const nx = (high(x - 1, y) - high(x + 1, y)) * 4.5;
      const ny = (high(x, y - 1) - high(x, y + 1)) * 4.5;
      const l = 127.5 / Math.hypot(nx, ny, 1);
      bumps.set([nx * l + 127.5, ny * l + 127.5, l + 127.5, 255], i);
      // Old gold keeps dirt where it is cut in, and is polished by hands where it stands out.
      const k = Math.min(1, Math.max(0, (high(x, y) - 0.12) / 0.36));
      const dark = 1 - k * k * (3 - 2 * k);
      worn.data.set([255 - dark * 148, 255 - dark * 176, 255 - dark * 196, 255], i);
    }
  }
  g.putImageData(worn, 0, 0);
  const normal = new DataTexture(bumps, SHEET, SHEET);
  normal.generateMipmaps = true;
  normal.minFilter = LinearMipmapLinearFilter;
  normal.magFilter = LinearFilter;
  const wear = new CanvasTexture(soft);
  wear.flipY = false;
  wear.colorSpace = SRGBColorSpace;
  for (const t of [normal, wear]) {
    t.wrapS = RepeatWrapping;
    t.anisotropy = 8;
    t.needsUpdate = true;
  }
  return { bumps: normal, wear };
}

/** Stones keep their colour deep inside and shine white on their skin. */
function stoneMaterial(gem: string): MeshPhysicalMaterial {
  const m = new MeshPhysicalMaterial({ color: '#ffffff', clearcoat: 0.55, clearcoatRoughness: 0.04 });
  const tint = { value: new Color(gem) };
  m.onBeforeCompile = (s) => {
    s.uniforms.tint = tint;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 made; varying vec3 vMade;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMade = made;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMade; uniform vec3 tint;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(vec3(0.82, 0.75, 0.68), tint * 0.6, vMade.z);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMade.y;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMade.x;')
      // Light that went in at the top comes back out below: the upper facets stay deep, the lower ones glow.
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += (tint * 0.5 + tint * tint) * vMade.z * smoothstep(0.25, -0.6, normal.y) * 0.5;');
  };
  return m;
}

const starShape = /* glsl */ `
  float star(vec2 p, float turn) {
    float c = cos(turn), s = sin(turn);
    p = mat2(c, s, -s, c) * p;
    vec2 a = abs(p);
    float r = length(p);
    float arms = exp(-a.x * (30.0 + 34.0 * a.y)) * pow(max(0.0, 1.0 - a.y), 2.6) + exp(-a.y * (30.0 + 34.0 * a.x)) * pow(max(0.0, 1.0 - a.x * 1.25), 2.6);
    return (arms * 0.8 + exp(-r * r * 95.0) * 0.8 + exp(-r * r * 11.0) * 0.15) * smoothstep(1.0, 0.75, r);
  }
`;

/** Glints add light but never more than white, and say so in alpha: the last pass reads there what was added. */
function lightMaterial(vertexShader: string, fragmentShader: string): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: `#include <clipping_planes_pars_vertex>\nuniform float px;\n${vertexShader}`,
    fragmentShader: `#include <clipping_planes_pars_fragment>\n${starShape}\n${fragmentShader}`,
    uniforms: { px: { value: 512 }, now: { value: 0 }, burst: { value: 0 } },
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    clipping: true,
  });
}

const glintMaterial = (): ShaderMaterial =>
  lightMaterial(
    /* glsl */ `
    attribute vec3 way, seed; uniform float now, burst; varying float vLit, vTurn;
    void main() {
      vec3 n = normalize(normalMatrix * way);
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      float unit = length(modelMatrix[0].xyz);
      // Each edge mirrors a lamp at its own angle: turning the head makes them flash one after the other.
      float a = seed.x * 6.283 + dot(n, vec3(26.0 * (seed.x - 0.5) + 14.0, 30.0 * (seed.y - 0.5), 9.0)) + now * (0.6 + 0.8 * seed.y);
      float lit = pow(max(0.0, 0.5 + 0.5 * sin(a)), mix(22.0, 2.5, burst));
      vLit = lit * smoothstep(0.12, 0.5, n.z) * (0.85 + 0.3 * burst);
      vTurn = (seed.y - 0.5) * 0.5;
      // Nearer than the metal it sits on, so no edge cuts through the star.
      mvPosition.z += 0.3 * unit;
      gl_Position = projectionMatrix * mvPosition;
      gl_PointSize = vLit < 0.02 ? 0.0 : seed.z * unit * (0.55 + 0.75 * lit) * (1.0 + 0.35 * burst) * projectionMatrix[1][1] / gl_Position.w * px;
      #include <clipping_planes_vertex>
    }`,
    /* glsl */ `
    varying float vLit, vTurn;
    void main() {
      #include <clipping_planes_fragment>
      float s = star(gl_PointCoord * 2.0 - 1.0, vTurn) * vLit;
      float a = min(1.0, s);
      gl_FragColor = vec4(mix(vec3(1.0, 0.7, 0.3), vec3(1.0, 0.97, 0.88), smoothstep(0.05, 0.7, s)) * a, a);
    }`,
  );

const dustMaterial = (): ShaderMaterial =>
  lightMaterial(
    /* glsl */ `
    attribute vec3 look; varying vec2 vLook;
    void main() {
      // Already in the room, not on the head: dust left behind stays behind.
      vec4 mvPosition = viewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      vLook = look.yz;
      gl_PointSize = look.y < 0.01 ? 0.0 : look.x * projectionMatrix[1][1] / gl_Position.w * px;
      #include <clipping_planes_vertex>
    }`,
    /* glsl */ `
    varying vec2 vLook;
    void main() {
      #include <clipping_planes_fragment>
      vec2 p = gl_PointCoord * 2.0 - 1.0;
      float s = mix(exp(-dot(p, p) * 5.0) * smoothstep(1.0, 0.6, length(p)), star(p, 0.2), vLook.y) * vLook.x;
      float a = min(1.0, s);
      gl_FragColor = vec4(mix(vec3(0.95, 0.52, 0.12), vec3(1.0, 0.88, 0.6), smoothstep(0.2, 0.9, s)) * a, a);
    }`,
  );

interface Kit extends Shapes {
  metals: MeshStandardMaterial[];
  gems: MeshPhysicalMaterial[];
  shade: ShaderMaterial;
  glint: ShaderMaterial;
  dust: ShaderMaterial;
  hidden: MeshBasicMaterial;
}

let kit: Kit | null = null;

function kitOf(): Kit {
  if (kit) return kit;
  const { bumps, wear } = engraved();
  return (kit = {
    ...shapes(),
    // Brighter than white on purpose: three ignores envMapIntensity when the reflections come from the scene.
    metals: VARIANTS.map((v) => new MeshStandardMaterial({ color: new Color(v.gold).multiplyScalar(1.3), map: wear, normalMap: bumps, metalness: 1, roughness: 0.25 })),
    gems: VARIANTS.map((v) => stoneMaterial(v.gem)),
    shade: new ShaderMaterial({
      // Only where it faces the viewer: past the side of the head there is no hair to darken.
      vertexShader: '#include <clipping_planes_pars_vertex>\nvarying vec3 vN; varying float vUp; void main() { vN = normalMatrix * normal; vUp = uv.y; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;\n#include <clipping_planes_vertex>\n}',
      fragmentShader: '#include <clipping_planes_pars_fragment>\nvarying vec3 vN; varying float vUp; void main() {\n#include <clipping_planes_fragment>\nfloat k = max(vUp, 0.0) * smoothstep(1.0, 0.86, vUp); gl_FragColor = vec4(0.02, 0.008, 0.0, 0.85 * k * k * smoothstep(0.3, 0.8, normalize(vN).z)); }',
      transparent: true,
      depthWrite: false,
      clipping: true,
    }),
    glint: glintMaterial(),
    dust: dustMaterial(),
    hidden: new MeshBasicMaterial({ colorWrite: false }),
  });
}

/** Grains in the air round one person, sparks of a smile included. */
const GRAINS = 84;
const SPARKS = 26;
const spot = new Vector3();

/** A soft spring: r runs after the head and swings a little past it. */
interface Spring {
  x: number;
  v: number;
}

function follow(s: Spring, to: number, dt: number, stiff: number, damp: number): number {
  s.v += ((to - s.x) * stiff - s.v * damp) * dt;
  s.x += s.v * dt;
  return s.x - to;
}

/** The mirror's eye stands this far away (DISTANCE in mirror.ts). */
const EYE = 7;
/** How far the crowns of this frame reach towards the viewer, and which slots have had their turn. */
const row = { t: -1, slots: 0, front: 0 };

/**
 * The mirror puts everybody at one depth and calls the smallest, so farthest, head first. Here each next crown moves
 * before the last one, shrunk as much so it looks the same: else the hidden head behind bites into the crown in front.
 */
function queue(root: Group, slot: number, t: number, unit: number): void {
  if (t !== row.t || row.slots & (1 << slot)) row.front = row.slots = 0;
  row.t = t;
  row.slots |= 1 << slot;
  const was = root.position.z;
  const z = row.front ? Math.max(was, Math.min(3.4, row.front + unit * 3.8)) : was;
  row.front = z + unit * 0.6;
  const k = (EYE - z) / (EYE - was);
  root.position.set(root.position.x * k, root.position.y * k, z);
  root.scale.multiplyScalar(k);
}

const limit = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

export function makeCoroana(slot: number): Worn {
  const k = kitOf();
  const which = slot % VARIANTS.length;
  const root = new Group();
  const crown = new Group();
  const head = new Mesh(k.head, k.hidden);
  const hair = new Mesh(k.hair, k.hidden);
  head.renderOrder = hair.renderOrder = -5;
  const shade = new Mesh(k.shadow, k.shade);
  shade.renderOrder = 1;
  const gold = new Mesh(k.gold, k.metals[which]);
  const stones = new Mesh(k.stones, k.gems[which]);
  const glints = new Points(k.glints, k.glint);
  glints.renderOrder = 4;
  crown.add(hair, shade, gold, stones, glints);

  const at = new Float32Array(GRAINS * 3);
  const look = new Float32Array(GRAINS * 3);
  const speed = new Float32Array(GRAINS * 3);
  /** Seconds lived, seconds to live, size, its own rhythm; a spark lives short. */
  const life = new Float32Array(GRAINS * 4);
  const spark = new Uint8Array(GRAINS);
  const air = new BufferGeometry();
  const atNow = new BufferAttribute(at, 3).setUsage(DynamicDrawUsage);
  const lookNow = new BufferAttribute(look, 3).setUsage(DynamicDrawUsage);
  air.setAttribute('position', atNow);
  air.setAttribute('look', lookNow);
  const dust = new Points(air, k.dust);
  dust.renderOrder = 5;
  dust.frustumCulled = glints.frustumCulled = false;
  root.add(head, crown, dust);

  const lean = which % 2 ? 0.075 : -0.085;
  const seat = (lift: number): void => void crown.position.set(SEAT.x - lean * 0.6, SEAT.y + lift, SEAT.z);
  seat(0);
  crown.rotation.set(0.09, 0, lean);

  let now = 0;
  let burst = 0;
  let id = -1;
  let last = -1;
  let due = 0;
  let next = 0;
  let laughing = false;
  let since = 9;
  const roll: Spring = { x: 0, v: 0 };
  const nod: Spring = { x: 0, v: 0 };
  const turn: Spring = { x: 0, v: 0 };
  const rise: Spring = { x: 0, v: 0 };
  const drop: Spring = { x: 0, v: 0 };

  // One material for everybody: each crown brings its own numbers just before it is drawn.
  const tell = (m: ShaderMaterial) => (renderer: WebGLRenderer): void => {
    m.uniforms.px.value = (renderer.getRenderTarget()?.height ?? renderer.domElement.height) / 2;
    m.uniforms.now.value = now;
    m.uniforms.burst.value = burst;
    m.uniformsNeedUpdate = true;
  };
  glints.onBeforeRender = tell(k.glint);
  dust.onBeforeRender = tell(k.dust);

  /** A grain leaves from somewhere on the crown; a spark is thrown. */
  const loose = (thrown: boolean): void => {
    const i = next;
    next = (next + 1) % GRAINS;
    const unit = root.scale.x;
    // Dust falls past the sides: in front of the face its grains looked like spots on the skin.
    const a = thrown ? (Math.random() - 0.5) * 2.9 : (Math.random() < 0.5 ? -1 : 1) * (1.3 + Math.random());
    place(a, 0.3 + Math.random() * 1, 0.14, spot).applyMatrix4(crown.matrix).applyMatrix4(root.matrix);
    spot.toArray(at, i * 3);
    spark[i] = thrown ? 1 : 0;
    if (thrown) {
      const fast = 1.6 + Math.random() * 2.6;
      speed[i * 3] = Math.sin(a) * fast * unit;
      speed[i * 3 + 1] = (1.2 + Math.random() * 2.4) * unit;
      speed[i * 3 + 2] = 0.4 * unit;
    } else {
      speed[i * 3] = Math.sin(a) * Math.random() * 0.3 * unit;
      speed[i * 3 + 1] = -(0.3 + Math.random() * 0.4) * unit;
      speed[i * 3 + 2] = 0;
    }
    life[i * 4] = 0;
    life[i * 4 + 1] = thrown ? 0.7 + Math.random() * 0.7 : 3 + Math.random() * 2.5;
    life[i * 4 + 2] = (thrown ? 0.34 + Math.random() * 0.5 : 0.11 + Math.random() * 0.15) * unit;
    life[i * 4 + 3] = Math.random() * 6.28;
  };

  const act = (p: Person, t: number, dt: number): void => {
    const h = p.head;
    queue(root, slot, t, h.eyeR);
    const gone = t - last > 0.35 || t < last;
    if (dt === 0 || dt > 0.25 || p.id !== id || gone) {
      roll.x = h.roll;
      nod.x = h.pitch;
      turn.x = h.yaw;
      rise.x = h.eyeY;
      roll.v = nod.v = turn.v = rise.v = drop.v = 0;
      // Someone new is crowned: it comes down on them.
      drop.x = p.id !== id || t - last > 1.5 ? 0.55 : 0;
      burst = drop.x ? 0.7 : 0;
      life.fill(0);
      id = p.id;
    }
    last = t;
    now = t % 1000;
    const step = Math.min(dt, 0.05) / 2;
    const unit = Math.max(1e-4, h.eyeR);
    let a = 0;
    let b = 0;
    let c = 0;
    let hop = 0;
    let down = 0;
    for (let i = 0; i < 2; i++) {
      a = follow(roll, h.roll, step, 260, 17);
      b = follow(nod, h.pitch, step, 260, 17);
      c = follow(turn, h.yaw, step, 260, 17);
      hop = follow(rise, h.eyeY, step, 420, 20) / unit;
      down = follow(drop, 0, step, 90, 14);
    }
    crown.rotation.set(0.09 + limit(b * 0.35, -0.09, 0.09), limit(c * 0.25, -0.08, 0.08), lean + limit(a * 0.4, -0.1, 0.1));
    // It can hop off the hair, never sink into it.
    seat(limit(hop * 0.22, 0, 0.16) + Math.max(0, down));
    // The hidden head shrinks with it, or it would swallow the band first.
    const size = Math.max(0.001, Math.min(1, h.eyes * 2.5));
    crown.scale.setScalar(size * 1.05);
    head.scale.setScalar(size);
    head.position.copy(SEAT).multiplyScalar(1 - size);
    if (dt === 0) return;
    crown.updateMatrix();
    root.updateMatrix();

    since += dt;
    const open = h.mouth > 0.32;
    const glad = open || h.smile > 0.5;
    // While the laugh lasts the crown stays livelier than at rest.
    const floor = laughing ? 0.25 : 0;
    burst = floor + (burst - floor) * Math.exp(-dt * 1.9);
    if (glad && since > (laughing ? 2.4 : 0.9)) {
      since = 0;
      burst = 1;
      for (let i = 0; i < SPARKS; i++) loose(true);
    }
    laughing = glad || (laughing && (h.mouth > 0.2 || h.smile > 0.4));
    due += dt * 11;
    for (; due > 1; due--) loose(false);

    for (let i = 0; i < GRAINS; i++) {
      const age = (life[i * 4] += dt);
      const k1 = age / life[i * 4 + 1];
      if (!(k1 < 1)) {
        look[i * 3 + 1] = 0;
        continue;
      }
      const own = life[i * 4 + 3];
      if (spark[i]) {
        speed[i * 3 + 1] -= 4.2 * unit * dt;
        const drag = Math.exp(-dt * 1.6);
        speed[i * 3] *= drag;
        speed[i * 3 + 1] *= drag;
      }
      at[i * 3] += (speed[i * 3] + (spark[i] ? 0 : Math.sin(age * 1.7 + own) * 0.22 * unit)) * dt;
      at[i * 3 + 1] += speed[i * 3 + 1] * dt;
      at[i * 3 + 2] += speed[i * 3 + 2] * dt;
      const flash = 0.5 + 0.5 * Math.sin(age * (spark[i] ? 19 : 5.5) + own);
      look[i * 3] = life[i * 4 + 2] * (spark[i] ? 1 - k1 * 0.5 : 1);
      look[i * 3 + 1] = Math.min(1, k1 * 9) * Math.min(1, (1 - k1) * 3) * (0.3 + 0.7 * flash * flash);
      look[i * 3 + 2] = spark[i] ? 1 : 0.45;
    }
    atNow.needsUpdate = lookNow.needsUpdate = true;
  };

  return { root, act };
}
