/**
 * Light is baked, not computed: every lamp of the plan is painted into one
 * picture of the site. Models read it at their feet, the ground is multiplied
 * by it, and nothing casts a real shadow.
 */
import * as THREE from 'three';
import { mix, mulberry32 } from '../geometry';
import { AREAS, BEACH, PLANETS, PORTALS, STAGES, STANDS, WHEEL, coast, scenePlan } from '../layout';

/** Half the side of the painted square, and its middle. */
export const BAKE_HALF = 215;
export const BAKE_X = 4;
export const BAKE_Y = -34;
/** How bright unlit ground is (0.5 = the ground's own colour, see materials.ts). */
const NIGHT = 0.17;

type Ctx = CanvasRenderingContext2D;

function canvas(size: number): { el: HTMLCanvasElement; ctx: Ctx; px: (m: number) => number; x: (e: number) => number; y: (n: number) => number } {
  const el = document.createElement('canvas');
  el.width = el.height = size;
  const ctx = el.getContext('2d');
  if (!ctx) throw new Error('no 2d canvas');
  const k = size / (BAKE_HALF * 2);
  // Row 0 is north; textures are uploaded unflipped, so v grows southwards.
  return { el, ctx, px: (m) => m * k, x: (e) => (e - BAKE_X + BAKE_HALF) * k, y: (n) => (BAKE_HALF + BAKE_Y - n) * k };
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
  // Moonlit: unlit ground leans cool, so the warm lamp pools stand out against it.
  ctx.fillStyle = `rgb(${night - 4},${night},${night + 7})`;
  ctx.fillRect(0, 0, size, size);

  // Wear: soft patches, so no clearing is one flat colour.
  for (let i = 0; i < 2600; i++) {
    const r = 5 + rand() * 26;
    const dark = rand() < 0.5;
    soft(ctx, rand() * size, rand() * size, r * 2, dark ? '#000000' : '#6b5d50', dark ? 0.12 : 0.08);
  }
  // Wet, darker sand along the water, and the shade of the trees along the beach.
  for (let c = -320; c < 320; c += 2.5) {
    const [w, t] = [coast(c, 0), coast(c, -BEACH - 1.5)];
    soft(ctx, G.x(w[0]), G.y(w[1]), G.px(3), '#000000', 0.25);
    soft(ctx, G.x(t[0]), G.y(t[1]), G.px(5), '#000000', 0.2);
  }

  // Lamps.
  ctx.globalCompositeOperation = 'lighter';
  for (const l of plan.lamps) soft(ctx, G.x(l.x), G.y(l.y), G.px(l.r), mix(l.color, '#ffe9d2', 0.3), l.power * 0.4);

  // Scuffs and footprints on everything people walk on.
  ctx.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 18000; i++) {
    const r = 1.5 + rand() * 2.4;
    soft(ctx, G.x(-130 + rand() * 260), G.y(-190 + rand() * 310), r, '#000000', 0.06 + rand() * 0.1);
  }
  // Contact shadows last, so they also bite into the light pools.
  const shade = (e: number, n: number, r: number, a: number): void => soft(ctx, G.x(e), G.y(n), G.px(r), '#000000', a, 0.25);
  for (const t of plan.trees) shade(t.x, t.y, t.s * 3.1, 0.66);
  for (const b of STANDS) shade(b.x, b.y, b.w * 0.62, 0.4);
  for (const b of plan.blocks) shade(b.x, b.y, b.w * 0.75, 0.6);
  for (const p of PLANETS) shade(p.x, p.y, p.r * 1.15, 0.7);
  for (const s of STAGES) shade(s.x, s.y, s.width * 0.42, 0.7);
  for (const p of PORTALS) shade(p.x, p.y, p.radius * 0.8, 0.4);
  shade(WHEEL.x, WHEEL.y, 7, 0.4);
  for (const p of plan.people) {
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(G.x(p.x) - 2, G.y(p.y) - 1, 4, 2.4);
  }
  // Lawns keep a little green of their own.
  for (const a of AREAS) {
    if (a.kind !== 'lawn') continue;
    const xs = a.points.map((p) => p[0]);
    const ys = a.points.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    ctx.save();
    ctx.beginPath();
    a.points.forEach(([e, n], i) => (i ? ctx.lineTo(G.x(e), G.y(n)) : ctx.moveTo(G.x(e), G.y(n))));
    ctx.closePath();
    ctx.clip();
    for (let i = 0; i < (x1 - x0) * (y1 - y0) * 1.6; i++) {
      ctx.fillStyle = rand() < 0.5 ? 'rgba(0,0,0,0.16)' : 'rgba(210,230,120,0.06)';
      ctx.fillRect(G.x(x0 + rand() * (x1 - x0)), G.y(y0 + rand() * (y1 - y0)), 1.6, 3);
    }
    ctx.restore();
  }

  return { light: texture(L.el, false), ground: texture(G.el, true) };
}
