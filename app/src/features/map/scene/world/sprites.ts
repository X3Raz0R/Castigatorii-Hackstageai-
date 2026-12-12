/**
 * Trees and people are flat pictures that always face the eye: two triangles
 * each, so there can be thousands. The tree picture stores where every leaf
 * points instead of a colour, and the shader lights it from the lamps around.
 */
import * as THREE from 'three';
import { mulberry32 } from '../geometry';

const CELL = 256;
export const TREE_KINDS = 4;
export const PEOPLE_KINDS = 8;

function surface(w: number, h: number): CanvasRenderingContext2D {
  const el = document.createElement('canvas');
  el.width = w;
  el.height = h;
  const c = el.getContext('2d');
  if (!c) throw new Error('no 2d canvas');
  return c;
}

function upload(c: CanvasRenderingContext2D): THREE.Texture {
  const t = new THREE.CanvasTexture(c.canvas);
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.premultiplyAlpha = false;
  return t;
}

/** Red, green = leaf normal on screen (x, y); blue = how deep in the crown it sits. */
export function treeAtlas(): THREE.Texture {
  const c = surface(CELL * TREE_KINDS, CELL);
  const rand = mulberry32(41);
  for (let kind = 0; kind < TREE_KINDS; kind++) {
    const ox = kind * CELL + CELL / 2;
    const oy = 112;
    const paint = (nx: number, ny: number, depth: number): string => `rgb(${Math.round(nx * 127 + 128)},${Math.round(ny * 127 + 128)},${Math.round(depth * 255)})`;
    // Trunk and two boughs, mostly hidden by the crown.
    c.strokeStyle = paint(0.2, 0, 0.16);
    for (const [x, y, w] of [[0, oy, 11], [-34, oy + 26, 6], [38, oy + 20, 6]]) {
      c.lineWidth = w;
      c.beginPath();
      c.moveTo(ox + (rand() - 0.5) * 8, CELL - 5);
      c.quadraticCurveTo(ox, CELL - 54, ox + x, y);
      c.stroke();
    }
    const tall = 0.8 + rand() * 0.16;
    const clumps = Array.from({ length: 19 }, (_, i) => {
      const a = i * 2.39996 + kind;
      const d = Math.sqrt((i + 0.4) / 19);
      return { x: Math.cos(a) * d * 78, y: Math.sin(a) * d * 70 * tall, r: 27 + rand() * 15, z: 1 - d * d + rand() * 0.5 };
    }).sort((a, b) => a.z - b.z);
    for (const q of clumps) {
      c.fillStyle = paint(0, -0.4, 0.2);
      c.beginPath();
      c.ellipse(ox + q.x, oy + q.y + 3, q.r * 0.9, q.r * 0.8, 0, 0, Math.PI * 2);
      c.fill();
      for (let k = 0; k < 120; k++) {
        const a = rand() * Math.PI * 2;
        const d = Math.sqrt(rand());
        const [u, v] = [Math.cos(a) * d, Math.sin(a) * d];
        const nx = u * 0.62 + (q.x / 90) * 0.5 + (rand() - 0.5) * 0.5;
        const ny = -(v * 0.62 + (q.y / 90) * 0.5) + (rand() - 0.5) * 0.5;
        const l = Math.max(1, Math.hypot(nx, ny));
        c.fillStyle = paint(nx / l, ny / l, 0.42 + 0.34 * rand() - v * 0.24);
        c.beginPath();
        c.ellipse(ox + q.x + u * q.r * 1.06, oy + q.y + v * q.r, 4 + rand() * 3.4, 2.2 + rand() * 1.6, rand() * Math.PI, 0, Math.PI * 2);
        c.fill();
      }
    }
  }
  return upload(c);
}

/** Red = shirt (takes the person's colour), green = skin, blue = trousers and hair. */
export function peopleAtlas(): THREE.Texture {
  const [W, H] = [64, 128];
  const c = surface(W * PEOPLE_KINDS, H);
  const ink = (color: string, w: number, points: [number, number][]): void => {
    c.strokeStyle = color;
    c.lineWidth = w;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.beginPath();
    points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.stroke();
  };
  for (let kind = 0; kind < PEOPLE_KINDS; kind++) {
    const x = kind * W + W / 2;
    const up = kind % 4 === 1 || kind % 4 === 3;
    const step = kind % 2 ? 5 : 8;
    ink('rgb(0,0,150)', 11, [[x - 6, 72], [x - step, 120]]);
    ink('rgb(0,0,190)', 11, [[x + 6, 72], [x + step, 120]]);
    const arm = (side: number, raised: boolean): void => {
      ink('rgb(0,200,0)', 6.5, raised ? [[x + side * 12, 42], [x + side * 17, 24], [x + side * 13, 6]] : [[x + side * 12, 42], [x + side * 17, 58], [x + side * 15, 72]]);
    };
    arm(-1, up);
    arm(1, kind % 4 === 3);
    c.fillStyle = 'rgb(225,0,0)';
    c.beginPath();
    c.roundRect(x - 13, 34, 26, kind >= 4 ? 46 : 40, 9);
    c.fill();
    c.fillStyle = 'rgb(160,0,0)';
    c.fillRect(x - 12, 56, 24, 12);
    c.fillStyle = 'rgb(0,220,0)';
    c.beginPath();
    c.ellipse(x, 22, 8.5, 10, 0, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = 'rgb(0,0,120)';
    c.beginPath();
    c.ellipse(x, 18, 9.5, kind >= 4 ? 11 : 8, 0, Math.PI, 0);
    c.fill();
    if (kind >= 4) c.fillRect(x - 9.5, 17, 4, 18);
  }
  return upload(c);
}

/** One flat picture per row: foot x/y, size, height of the ground (under 10), and which picture of the atlas. */
export function spriteGeometry(rows: { x: number; y: number; size: number; lift?: number; kind: number; color: readonly [number, number, number]; extra?: number }[]): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const foot = new Float32Array(rows.length * 4);
  const tint = new Uint8Array(rows.length * 4);
  rows.forEach((r, i) => {
    foot.set([r.x, r.y, r.size, r.kind + (r.lift ?? 0) / 10], i * 4);
    tint.set([...r.color.map((v) => Math.min(255, Math.round(v * 255))), Math.round((r.extra ?? 0) * 255)], i * 4);
  });
  g.setAttribute('foot', new THREE.InstancedBufferAttribute(foot, 4));
  g.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 4, true));
  g.instanceCount = rows.length;
  return g;
}
