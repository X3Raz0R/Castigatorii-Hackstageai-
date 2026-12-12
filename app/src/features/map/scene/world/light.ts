/**
 * Light is baked, not computed: every lamp of the plan is painted into one
 * picture of the site. Models read it at their feet, the ground is multiplied
 * by it, and nothing casts a real shadow.
 */
import * as THREE from 'three';
import { mulberry32 } from '../geometry';
import { ARENA, LAWNS, PLANETS, PORTALS, STAGES, WHEEL, duneX, scenePlan, shoreX } from '../layout';

/** Half the side of the painted square, in metres. */
export const BAKE_HALF = 520;
/** How bright unlit ground is (0.5 = the ground's own colour, see materials.ts). */
const NIGHT = 0.2;

type Ctx = CanvasRenderingContext2D;

function canvas(size: number): { el: HTMLCanvasElement; ctx: Ctx; px: (m: number) => number; x: (e: number) => number; y: (n: number) => number } {
  const el = document.createElement('canvas');
  el.width = el.height = size;
  const ctx = el.getContext('2d');
  if (!ctx) throw new Error('no 2d canvas');
  const k = size / (BAKE_HALF * 2);
  // Row 0 is north; textures are uploaded unflipped, so v grows southwards.
  return { el, ctx, px: (m) => m * k, x: (e) => (e + BAKE_HALF) * k, y: (n) => (BAKE_HALF - n) * k };
}

function soft(ctx: Ctx, x: number, y: number, r: number, color: string, alpha: number, core = 0): void {
  const g = ctx.createRadialGradient(x, y, r * core, x, y, r);
  const hex = (a: number): string => color + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0');
  g.addColorStop(0, hex(alpha));
  g.addColorStop(0.35, hex(alpha * 0.52));
  g.addColorStop(0.7, hex(alpha * 0.12));
  g.addColorStop(1, hex(0));
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function texture(el: HTMLCanvasElement, mips: boolean): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(el);
  t.flipY = false;
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = mips;
  t.minFilter = mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  return t;
}

export interface Baked {
  /** Lamp light only, black where there is none. */
  light: THREE.Texture;
  /** What the ground is multiplied by: night + lamps − contact shadows, with some wear. */
  ground: THREE.Texture;
}

export function bakeLight(): Baked {
  const plan = scenePlan();
  const rand = mulberry32(77);

  const L = canvas(1024);
  L.ctx.fillStyle = '#000000';
  L.ctx.fillRect(0, 0, 1024, 1024);
  L.ctx.globalCompositeOperation = 'lighter';
  for (const l of plan.lamps) soft(L.ctx, L.x(l.x), L.y(l.y), L.px(l.r), l.color, l.power * 0.72);

  const size = 2048;
  const G = canvas(size);
  const { ctx } = G;
  const night = Math.round(NIGHT * 255);
  ctx.fillStyle = `rgb(${night + 2},${night},${night})`;
  ctx.fillRect(0, 0, size, size);

  // Wear: big soft patches, so no lawn or square is one flat colour.
  for (let i = 0; i < 1500; i++) {
    const r = 8 + rand() * 34;
    const dark = rand() < 0.5;
    soft(ctx, rand() * size, rand() * size, r * 2, dark ? '#000000' : '#6b5d50', dark ? 0.2 : 0.14);
  }
  // Mown stripes on the lawns.
  ctx.save();
  ctx.beginPath();
  for (const lawn of LAWNS) lawn.forEach(([e, n], i) => (i ? ctx.lineTo(G.x(e), G.y(n)) : ctx.moveTo(G.x(e), G.y(n))));
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,236,200,0.035)';
  ctx.lineWidth = G.px(3.2);
  for (let d = -size; d < size * 2; d += G.px(6.4)) {
    ctx.beginPath();
    ctx.moveTo(d, 0);
    ctx.lineTo(d + size * 0.5, size);
    ctx.stroke();
  }
  ctx.restore();
  // Wet, darker sand along the water, and dune shadow along the grass.
  for (let n = -BAKE_HALF; n < BAKE_HALF; n += 5) {
    soft(ctx, G.x(shoreX(n) - 1), G.y(n), G.px(11), '#000000', 0.34);
    soft(ctx, G.x(duneX(n) - 2), G.y(n), G.px(8), '#000000', 0.22);
  }
  // Footprints on the sand.
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  for (let i = 0; i < 2600; i++) {
    const n = -300 + rand() * 560;
    const e = duneX(n) + 4 + rand() * (shoreX(n) - duneX(n) - 14);
    ctx.fillRect(G.x(e), G.y(n), 1 + rand() * 1.4, 1 + rand() * 1.4);
  }

  // Lamps.
  ctx.globalCompositeOperation = 'lighter';
  for (const l of plan.lamps) soft(ctx, G.x(l.x), G.y(l.y), G.px(l.r), l.color, l.power * 0.58);

  // Contact shadows last, so they also bite into the light pools.
  ctx.globalCompositeOperation = 'source-over';
  const shade = (e: number, n: number, r: number, a: number): void => soft(ctx, G.x(e), G.y(n), G.px(r), '#000000', a, 0.25);
  for (const t of plan.trees) shade(t.x, t.y, t.s * 3.6, 0.62);
  for (const b of plan.buildings) shade(b.x, b.y, Math.max(b.w, b.d) * 0.82, 0.7);
  for (const p of PLANETS) shade(p.x, p.y, p.r * 1.25, 0.6);
  for (const s of STAGES) shade(s.x, s.y, s.width * 0.6, 0.75);
  for (const p of PORTALS) shade(p.x, p.y, p.radius * 0.7, 0.4);
  for (const p of plan.parasols) shade(p.x, p.y, p.s * 4, 0.5);
  for (const p of plan.camping) shade(p.x, p.y, 4, 0.5);
  shade(WHEEL.x, WHEEL.y, 16, 0.4);
  ctx.strokeStyle = 'rgba(0,0,0,0.4)';
  ctx.lineWidth = G.px(1.6);
  ctx.beginPath();
  ARENA.forEach(([e, n], i) => (i ? ctx.lineTo(G.x(e), G.y(n)) : ctx.moveTo(G.x(e), G.y(n))));
  ctx.closePath();
  ctx.stroke();

  return { light: texture(L.el, false), ground: texture(G.el, true) };
}
