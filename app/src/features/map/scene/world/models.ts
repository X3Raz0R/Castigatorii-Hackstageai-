/** Every built thing of the map, drawn into shared meshers so it costs a handful of draw calls. */
import { mix } from '../geometry';
import type { StagePlan, Stand } from '../layout';
import { rgb } from './mesher';
import type { Mesher, V3 } from './mesher';

/** Bulbs are collected separately: position, colour, size in scene units. */
export class Bulbs {
  readonly pos: number[] = [];
  readonly tint: number[] = [];
  add(x: number, y: number, z: number, color: string, size: number): void {
    const c = rgb(color);
    this.pos.push(x, y, z);
    this.tint.push(c[0] * 255, c[1] * 255, c[2] * 255, Math.min(255, (size / 12.75) * 255));
  }
}

/** Places local coordinates (x = right, y = front) in the world, like Mesher.at. */
export const placer = (x: number, y: number, facing: number) => {
  const θ = (facing * Math.PI) / 180;
  const cos = Math.cos(θ);
  const sin = Math.sin(θ);
  return (lx: number, ly: number): [number, number] => [x + lx * cos + ly * sin, y - lx * sin + ly * cos];
};

const STEEL = '#8d837c';
const STEEL_DARK = '#4b4442';

// ───────────────────────────── stands ────────────────────────────────

const WALLS = ['#5c4636', '#6b5140', '#4c3d3a', '#735a46', '#54423c', '#80664e'];
const ROOFS = ['#9c8a78', '#7d6a5a', '#ac9a86', '#6a5c56', '#8a6a4a', '#b5a08a'];
const TRIM = ['#ffd9a0', '#f0a552', '#e8764a', '#ffe6c4', '#e0954a', '#f4c27a'];

/** A container or kiosk: dark walls, a bright open front with a counter, an awning and a lit edge. */
export function drawStand(m: Mesher, bulbs: Bulbs, s: Stand): void {
  const { w, d, h } = s;
  const odd = Math.abs(Math.round(s.x * 7) + Math.round(s.y * 11));
  const pick = <T>(list: readonly T[], k = 1): T => list[(odd * k) % list.length];
  const put = placer(s.x, s.y, s.facing);
  const wall = pick(WALLS);
  const roof = pick(ROOFS, 3);
  const trim = pick(TRIM, 5);
  if (s.category === 'topup' || Math.max(w, d) < 2) {
    m.at(s.x, s.y, 0, s.facing, () => {
      m.box(0, 0, 0, w, d, h, wall, 0.05, roof);
      m.box(0, d / 2 + 0.04, h * 0.35, w * 0.8, 0.08, h * 0.45, '#ffcf8c', 0.95);
    });
    return;
  }
  const floors = h > 3.2 ? 2 : 1;
  const tall = h / floors;
  m.at(s.x, s.y, 0, s.facing, () => {
    const [hw, hd] = [w / 2, d / 2];
    for (let f = 0; f < floors; f++) {
      const z = f * tall;
      const inset = f ? 0.82 : 1;
      m.box(0, -d * 0.14, z, w * inset, d * 0.72, tall, wall, 0.04);
      // The open front: a bright room behind a counter, cut into bays.
      const y = hd - d * 0.14 * 1 - d * 0.14 + d * 0.0;
      m.quad([hw * 0.9 * inset, y + 0.04, z + 0.2], [-hw * 0.9 * inset, y + 0.04, z + 0.2], [-hw * 0.9 * inset, y + 0.04, z + tall - 0.35], [hw * 0.9 * inset, y + 0.04, z + tall - 0.35], pick(['#ffc673', '#ffb75c', '#ffd596'], 7), 0.96);
      const bays = Math.max(2, Math.round(w / 1.5));
      for (let i = 1; i < bays; i++) m.box(-hw * 0.9 * inset + (i / bays) * w * 0.9 * inset, y + 0.1, z, 0.1, 0.1, tall - 0.3, '#5a3820');
      m.box(0, y + 0.12, z + tall * 0.62, w * 0.84 * inset, 0.16, 0.1, '#7a4a26', 0.2);
    }
    m.box(0, hd * 0.86, 0, w * 0.88, d * 0.12, 0.72, '#8f6238', 0.28, '#ffd08a');
    // Side windows, so a stand is alive from every direction.
    for (const side of [-1, 1]) m.box(side * hw, -d * 0.14, tall * 0.35, 0.08, d * 0.34, tall * 0.35, '#e89a45', 0.8);
    m.box(0, -hd + 0.02, tall * 0.4, w * 0.4, 0.08, tall * 0.3, '#b8763a', 0.6);
    const top = h;
    if (odd % 3 === 0) {
      // Hipped cloth.
      const p = top + Math.min(w, d) * 0.34;
      const e: V3[] = [[-hw * 1.06, -hd, top], [hw * 1.06, -hd, top], [hw * 1.06, hd * 1.08, top], [-hw * 1.06, hd * 1.08, top]];
      const r: V3[] = [[-hw * 0.3, 0, p], [hw * 0.3, 0, p], [hw * 0.3, 0, p], [-hw * 0.3, 0, p]];
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        m.quad(e[i], e[j], r[j], r[i], mix('#b8a38c', '#2a1c14', [0.34, 0.1, 0, 0.16][i]), 0.1);
      }
    } else {
      m.box(0, -d * 0.1, top, w * 1.04, d * 0.84, 0.18, roof, 0.03);
      if (odd % 2) m.box(w * 0.2, -d * 0.2, top + 0.18, w * 0.26, d * 0.26, 0.4, '#4a423e');
      // Awning over the counter.
      const n = Math.max(3, Math.round(w / 0.9));
      for (let i = 0; i < n; i++) {
        const [x0, x1] = [-hw + (i / n) * w, -hw + ((i + 1) / n) * w];
        m.quad([x1, hd * 1.12, tall * 0.74], [x0, hd * 1.12, tall * 0.74], [x0, hd * 0.6, tall * 0.98], [x1, hd * 0.6, tall * 0.98], i % 2 ? '#cdb898' : mix(trim, '#7a4a2c', 0.55), 0.12);
      }
    }
    m.box(0, hd * 0.72, top - 0.3, w * 0.98, 0.1, 0.22, trim, 1);
  });
  const n = Math.max(2, Math.round(w / 1.6));
  for (let i = 0; i <= n; i++) {
    const [x, y] = put(-w / 2 + (i / n) * w, d * 0.56);
    bulbs.add(x, y, tall * 0.76, '#ffc680', 0.7);
  }
  const [gx, gy] = put(0, d * 0.62);
  bulbs.add(gx, gy, 0.9, '#7a4416', 2 + w * 0.6);
}

// ─────────────────────────────── stages ──────────────────────────────

/** A lit face: a fan of corners, where each sits in the moving picture (−1..1 across the stage, 0..1 up), and its palette. */
export interface Led {
  p: V3[];
  uv: [number, number][];
  /** 0 gold, 1 blue, 2 pink and red. */
  hue: number;
}

export interface Beam {
  at: V3;
  length: number;
  color: string;
  phase: number;
}

export function drawStage(m: Mesher, bulbs: Bulbs, leds: Led[], beams: Beam[], s: StagePlan): void {
  const { width: W, depth: D, height: H } = s;
  const put = placer(s.x, s.y, s.facing);
  const world = (p: V3): V3 => [...put(p[0], p[1]), p[2]];
  // Seen from the crowd, the stage's own right (+x) is on the left.
  const led = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, hue = 0): void => {
    const [u0, u1] = [-x0 / (W / 2), -x1 / (W / 2)];
    leds.push({ p: [world([x0, y0, z0]), world([x1, y1, z0]), world([x1, y1, z1]), world([x0, y0, z1])], uv: [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], hue });
  };
  /** A round (or half round) screen facing the crowd. */
  const round = (x: number, y: number, z: number, r: number, hue: number, half = false): void => {
    const p: V3[] = [];
    const uv: [number, number][] = [];
    const n = half ? 16 : 32;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * (half ? 1 : 2);
      p.push(world([x - Math.cos(a) * r, y, z + Math.sin(a) * r]));
      uv.push([(Math.cos(a) * r - x) / (W / 2), 0.5 + (Math.sin(a) * 0.5 * r) / (H * 0.4)]);
    }
    leds.push({ p, uv, hue });
  };
  const light = (x: number, y: number, z: number, color: string, size: number): void => {
    const [wx, wy] = put(x, y);
    bulbs.add(wx, wy, z, color, size);
  };

  // The open-air cinema: one huge screen in a red and blue frame, its name on top (landmarks.ts).
  if (s.id === 'space') {
    m.at(s.x, s.y, 0, s.facing, () => {
      m.box(0, -0.6, 0, W, 1.4, H, '#3a2c44', 0.12, '#5a4a66');
      for (const side of [-1, 1]) for (let i = 0; i < 12; i++) m.box(side * (W / 2 - 0.35), 0.24, 0.4 + (i / 12) * (H - 0.8), 0.6, 0.3, (H / 12) * 0.62, i % 2 ? '#e04a5c' : '#5f8fe0', 0.95);
      m.box(0, 0.24, H - 0.3, W, 0.3, 0.3, '#5f8fe0', 1);
      m.box(0, 1.6, 0, W * 0.5, 2.4, 0.7, '#4a3a44', 0.1);
      // The name is lit from the back too: the opening view looks at it from behind.
      m.box(0, -1.4, H * 0.8, W * 0.9, 0.14, H * 0.14, '#e04a5c', 0.85);
    });
    led(W / 2 - 0.9, -W / 2 + 0.9, 0.2, 0.2, 0.9, H * 0.78, 2);
    for (let i = 0; i <= 12; i++) light(-W / 2 + (i / 12) * W, 0.4, H + 0.3, i % 2 ? '#ff9fb0' : '#9fc0ff', 1.3);
    return;
  }
  // The Arena: a ring of lamps around a round screen, and dark blue steps of screens on both sides.
  if (s.id === 'main') {
    const R = H * 0.4;
    const cz = R + 2.6;
    m.at(s.x, s.y, 0, s.facing, () => {
      m.box(0, 1, 0, W * 0.96, D, 1.6, '#2b2426', 0, '#4a3d38');
      m.box(0, D / 2 + 1.1, 0.9, W * 0.94, 0.3, 0.4, '#ffcf98', 1);
      m.box(0, D / 2 + 3, 0, W * 0.8, 0.25, 0.9, '#9b8f86');
      for (let i = 0; i < 48; i++) {
        const [a, b] = [(i / 48) * Math.PI * 2, ((i + 1) / 48) * Math.PI * 2];
        const p = (t: number, r: number, y: number): V3 => [Math.cos(t) * r, y, cz + Math.sin(t) * r];
        m.quad(p(b, R * 0.8, 1.6), p(b, R, 1.6), p(a, R, 1.6), p(a, R * 0.8, 1.6), '#4d4446', 0.1);
        m.quad(p(a, R, 1.6), p(b, R, 1.6), p(b, R, -1.2), p(a, R, -1.2), '#6f6460', 0.06);
        m.quad(p(b, R * 0.8, 1.6), p(a, R * 0.8, 1.6), p(a, R * 0.8, 0.2), p(b, R * 0.8, 0.2), '#ffb45c', 0.9);
        m.quad(p(a, R * 0.99, -1.2), p(b, R * 0.99, -1.2), p(b, 0, -1.2), p(a, 0, -1.2), '#2c2628', 0.05);
      }
      for (const side of [-1, 1]) {
        for (let k = 0; k < 4; k++) {
          const w = W * (0.33 - k * 0.062);
          const z = 1.6 + k * 2.5;
          m.box(side * (R * 0.82 + w / 2), -0.8 - k * 0.5, z, w, 3, 2.4, '#232634', 0.05, '#394058');
        }
        m.truss([side * W * 0.47, 1, 0], [side * W * 0.47, 1, H * 0.74], 1.3, STEEL);
        for (let i = 0; i < 6; i++) m.box(side * W * 0.47, 2.2, H * 0.7 - i * 1.1, 1.8, 1.4, 0.95, i % 2 ? '#1f1a1a' : '#2c2625');
      }
      for (const [x, w, h] of [[-0.12, 0.03, 1.6], [-0.06, 0.05, 1.1], [0.01, 0.03, 1.9], [0.07, 0.05, 1.2]]) m.box(x * W, D * 0.3, 1.6, w * W, 1, h, '#2a1d15', 0.1, '#e8a552');
    });
    round(0, 0.9, cz, R * 0.79, 0);
    for (const side of [-1, 1]) for (let k = 0; k < 4; k++) {
      const w = W * (0.33 - k * 0.062);
      const [x0, x1] = [side * R * 0.84, side * (R * 0.82 + w - 0.3)];
      const y = 0.76 - k * 0.5;
      led(Math.max(x0, x1), Math.min(x0, x1), y, y, 1.8 + k * 2.5, 3.7 + k * 2.5, k % 2 ? 1 : 0);
      for (let i = 0; i < 5 - k; i++) light(side * (R * 0.95 + (i / 4) * w), y, 4.1 + k * 2.5, i % 2 ? '#9fc4ff' : '#ffdca8', 1.5);
    }
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      light(Math.cos(a) * R * 0.9, 1.9, cz + Math.sin(a) * R * 0.9, '#ffe0ac', 2.1);
      if (i % 4 === 0) light(Math.cos(a) * R * 0.9, 2.2, cz + Math.sin(a) * R * 0.9, '#5a3a18', 7);
    }
    for (let i = 0; i < 11; i++) light(-W * 0.42 + i * W * 0.084, D * 0.5, 2.2, '#8a4f18', 5);
    for (let i = 0; i < 8; i++) beams.push({ at: world([-W * 0.42 + i * W * 0.12, 0, 5 + (i % 3) * 2]), length: H * (1.1 + (i % 3) * 0.3), color: ['#ffd9a0', '#a8c8ff', '#ffe9cf', '#ffc98a'][i % 4], phase: i * 1.7 });
    return;
  }
  // Central Stage: lit towers, a half-round crown and two smaller suns.
  if (s.id === 'essence') {
    m.at(s.x, s.y, 0, s.facing, () => {
      m.box(0, 0.6, 0, W, D, 1.5, '#2b2228', 0, '#4a3a42');
      m.box(0, D / 2 + 0.7, 0.8, W * 0.98, 0.3, 0.4, '#ff9f7a', 1);
      m.box(0, -D * 0.2, 0, W * 0.98, D * 0.4, H * 0.52, '#2a2029', 0.03, '#3c3040');
      for (const [x, h] of [[-0.46, 0.72], [-0.25, 1], [0.25, 1], [0.46, 0.72]]) m.box(x * W, 0, 1.5, 2, 2, H * h - 1.5, '#3a2c3a', 0.08, '#6a4a5a');
      for (let i = 0; i < 18; i++) {
        const [a, b] = [(i / 18) * Math.PI, ((i + 1) / 18) * Math.PI];
        const p = (t: number, r: number, y: number): V3 => [Math.cos(t) * r, y, H * 0.56 + Math.sin(t) * r];
        m.quad(p(a, W * 0.21, 0.6), p(b, W * 0.21, 0.6), p(b, W * 0.21, -2), p(a, W * 0.21, -2), '#6a4f5c', 0.1);
      }
    });
    led(W * 0.2, -W * 0.2, 0.2, 0.2, 1.8, H * 0.53, 2);
    round(0, 0.5, H * 0.56, W * 0.2, 0, true);
    for (const side of [-1, 1]) {
      led(side * W * 0.35 + W * 0.085, side * W * 0.35 - W * 0.085, 0.3, 0.3, 1.9, H * 0.34, 2);
      round(side * W * 0.35, 0.4, H * 0.38, W * 0.075, 0, true);
      for (const [x, h] of [[0.25, 1], [0.46, 0.72]]) {
        led(side * x * W + 0.8, side * x * W - 0.8, 1.1, 1.1, 1.9, H * h - 0.6, 0);
        const n = Math.round(H * h * 0.9);
        for (let i = 0; i <= n; i++) for (const e of [-1.1, 1.1]) light(side * x * W + e, 1.2, 1.5 + (i / n) * (H * h - 1), '#d8ddff', 1.25);
        light(side * x * W, 0, H * h + 0.8, '#eef0ff', 3);
      }
    }
    for (let i = 0; i <= 20; i++) {
      const a = (i / 20) * Math.PI;
      light(Math.cos(a) * W * 0.215, 0.7, H * 0.56 + Math.sin(a) * W * 0.215, '#ffd9c8', 1.4);
      light(-W / 2 + (i / 20) * W, D / 2 + 0.4, 1.8, i % 2 ? '#ff5f6f' : '#ffb08a', 1.3);
    }
    for (let i = 0; i < 6; i++) beams.push({ at: world([-W * 0.46 + i * W * 0.184, 0, H * 0.8]), length: H * 1.5, color: ['#b8b0ff', '#ffb0c8', '#e0d8ff'][i % 3], phase: 5 + i * 1.9 });
    return;
  }

  const deck = Math.max(1.2, H * 0.085);
  const roof = H * 0.86;
  const t = Math.max(0.7, H * 0.062); // truss size
  const wing = W * 0.2;
  const inner = W / 2 - wing;
  const arch = (x: number): number => roof + t * 0.7 + Math.max(0, 1 - (x / inner) ** 2) * H * 0.2;

  m.at(s.x, s.y, 0, s.facing, () => {
    // Deck with a lit lip and a runway into the crowd.
    m.box(0, 0, 0, W, D, deck, '#3b302d', 0, '#5a4a43');
    m.box(0, D / 2 + 0.15, deck * 0.55, W * 0.98, 0.3, deck * 0.2, '#ffcf98', 1);
    // Back wall and side towers, cloth-dark so the screens carry the picture.
    m.box(0, -D * 0.28, 0, W * 0.98, D * 0.42, roof, '#2b2322', 0, '#3a302d');
    // The screen's light on the deck.
    m.quad([-inner, -D * 0.06, deck + 0.05], [inner, -D * 0.06, deck + 0.05], [inner, D * 0.3, deck + 0.05], [-inner, D * 0.3, deck + 0.05], '#5a3a1c', 0.5);
    for (const side of [-1, 1]) {
      const x = side * (W / 2 - wing / 2);
      m.box(x, -D * 0.12, deck, wing * 0.92, D * 0.7, H * 0.62, '#332a28', 0, '#4a3d38');
      m.box(x, -D * 0.12, deck + H * 0.62, wing * 0.8, D * 0.56, H * 0.1, '#3f3430');
      // Hanging line arrays, and subs on the ground.
      for (let i = 0; i < 7; i++) {
        m.box(side * inner, D / 2 + 0.6 - i * i * 0.05, roof - t - (i + 1) * H * 0.052, W * 0.05, 1.5, H * 0.045, i % 2 ? '#1f1a1a' : '#2c2625');
      }
      m.box(side * inner * 0.72, D / 2 + 1.3, 0, W * 0.2, 1.6, deck * 0.9, '#221c1c');
    }
    // Roof: eight lattice towers, a lattice grid and a shallow vaulted skin.
    const ys = [-D / 2 + t, D / 2 - t * 0.6];
    for (const x of [-W / 2 + t, -inner, inner, W / 2 - t]) {
      for (const y of ys) m.truss([x, y, 0], [x, y, roof], t, STEEL);
      m.truss([x, ys[0], roof], [x, ys[1], roof], t, STEEL);
    }
    for (const y of [ys[0], 0, ys[1]]) m.truss([-W / 2, y, roof], [W / 2, y, roof], t, STEEL);
    const n = 12;
    for (let i = 0; i < n; i++) {
      const x0 = -W / 2 + (i / n) * W;
      const x1 = x0 + W / n;
      m.quad([x0, -D / 2, arch(x0)], [x1, -D / 2, arch(x1)], [x1, D * 0.3, arch(x1)], [x0, D * 0.3, arch(x0)], i % 2 ? '#4c505a' : '#40434c');
      // Underside, warm from the rig.
      m.quad([x0, D * 0.3, arch(x0) - 0.2], [x1, D * 0.3, arch(x1) - 0.2], [x1, -D / 2, arch(x1) - 0.2], [x0, -D / 2, arch(x0) - 0.2], '#8a5f48', 0.35);
      m.truss([x0, ys[1], arch(x0)], [x1, ys[1], arch(x1)], t * 0.8, STEEL);
      m.bar([x0, ys[1], roof], [x0, ys[1], arch(x0)], t * 0.16, STEEL_DARK);
    }
  });

  // Screens: the big one and two wings turned in.
  const z0 = deck + H * 0.06;
  led(inner - t * 0.4, -inner + t * 0.4, D * 0.06, D * 0.06, z0, roof - t * 0.4);
  led(W / 2 - t * 0.5, inner + t * 0.6, D * 0.34, D * 0.26, z0 + H * 0.02, deck + H * 0.6);
  led(-inner - t * 0.6, -W / 2 + t * 0.5, D * 0.26, D * 0.34, z0 + H * 0.02, deck + H * 0.6);

  // Lamps in the rig.
  const cols = Math.round(W / 2.6);
  for (let i = 0; i <= cols; i++) {
    const x = -W / 2 + (i / cols) * W;
    light(x, D / 2 - t * 0.2, roof - t * 0.5, '#ffd9a8', 0.9);
  }
  for (const side of [-1, 1]) {
    for (let k = 1; k < 8; k++) light(side * (W / 2 - t), D / 2 - t * 0.2, (k / 8) * roof, '#ffcf98', 0.5);
  }
}
