/** The things people recognise NIBIRU by, simplified from the official photos: arch, globe, rides, domes, towers. */
import { placeById } from '@/data/places';
import { UNIT_M } from '@/data';
import { DOME_SPOTS, PLANETS, STAGES, drawn } from '../layout';
import type { ScenePlan } from '../layout';
import { mix } from '../geometry';
import type { Bulbs } from './models';
import { placer } from './models';
import type { Mesher, V3 } from './mesher';

/** A lit panel with writing: which row of the sign picture, and its corners from bottom-left as the reader sees it. */
export interface Sign {
  row: number;
  p: [V3, V3, V3, V3];
}

const PINK = '#ff6fb5';
const BLUE = '#5f9bff';
const WARM = '#ffc680';

interface Box {
  x: number;
  y: number;
  w: number;
  d: number;
  /** Compass bearing of its front (+y in its own frame). */
  facing: number;
}

const box = (id: string): Box => {
  const p = placeById(id);
  if (!p) throw new Error(`no place ${id}`);
  const [x, y] = drawn([p.east, p.north]);
  return { x, y, w: p.w / UNIT_M, d: p.d / UNIT_M, facing: -p.rot };
};

export function drawLandmarks(m: Mesher, bulbs: Bulbs, signs: Sign[], wires: number[], plan: ScenePlan): void {
  const at = (b: Box, draw: (light: (x: number, y: number, z: number, color: string, size: number) => void, world: (p: V3) => V3) => void): void => {
    const put = placer(b.x, b.y, b.facing);
    m.at(b.x, b.y, 0, b.facing, () =>
      draw(
        (x, y, z, color, size) => bulbs.add(...put(x, y), z, color, size),
        (p) => [...put(p[0], p[1]), p[2]],
      ),
    );
  };
  /** A sign standing on the front side of a thing: centre, size, and how far it leans back. */
  const sign = (world: (p: V3) => V3, row: number, x: number, y: number, z: number, w: number, h: number): void => {
    // The reader stands in front (+y), so left for them is +x here.
    signs.push({ row, p: [world([x + w / 2, y, z]), world([x - w / 2, y, z]), world([x - w / 2, y, z + h]), world([x + w / 2, y, z + h])] });
  };

  // ── north gate: the round striped arch ──
  {
    const b = { ...box('poarta-acces-1'), facing: 343 };
    at(b, (light, world) => {
      const [R, r, deep] = [12, 8.2, 2];
      const N = 26;
      for (let i = 0; i < N; i++) {
        const [a0, a1] = [(i / N) * Math.PI, ((i + 1) / N) * Math.PI];
        const p = (a: number, q: number, y: number): V3 => [Math.cos(a) * q, y, Math.sin(a) * q * 1.08];
        const c = i % 2 ? '#3a2b4a' : '#57406b';
        m.quad(p(a1, r, deep), p(a1, R, deep), p(a0, R, deep), p(a0, r, deep), c, 0.35);
        m.quad(p(a0, r, -deep), p(a0, R, -deep), p(a1, R, -deep), p(a1, r, -deep), c, 0.2);
        m.quad(p(a0, R, deep), p(a1, R, deep), p(a1, R, -deep), p(a0, R, -deep), i % 2 ? '#6f5a86' : '#8a729f', 0.12);
        m.quad(p(a1, r, deep), p(a0, r, deep), p(a0, r, -deep), p(a1, r, -deep), '#e77fb4', 0.5);
        for (const [q, color] of [[r + 0.25, PINK], [R - 0.3, BLUE]] as const) m.quad(p(a1, q - 0.16, deep + 0.05), p(a1, q + 0.16, deep + 0.05), p(a0, q + 0.16, deep + 0.05), p(a0, q - 0.16, deep + 0.05), color, 1);
        if (i % 2) light(...p(a0, (R + r) / 2, deep + 0.2), i % 4 === 1 ? '#4a2a52' : '#2c3560', 3.4);
      }
      sign(world, 0, 0, deep + 0.5, 8.3, 9.4, 4.1);
      m.box(0, deep + 0.2, 8.2, 9.8, 0.4, 4.3, '#241a30', 0.2);
    });
  }

  // ── south gate: the white canopy and the red globe ──
  at({ ...box('poarta-acces-2') }, (light) => {
    for (const side of [-1, 1]) {
      for (const [z0, z1, x0, x1] of [[5.2, 3.4, 0, side * 4.6], [3.4, 5, side * 4.6, side * 9.4]]) {
        const [lo, hi] = x0 < x1 ? [[x0, z0], [x1, z1]] : [[x1, z1], [x0, z0]];
        m.quad([lo[0], -5, lo[1]], [hi[0], -5, hi[1]], [hi[0], 5, hi[1]], [lo[0], 5, lo[1]], '#d8cdc2', 0.22);
      }
      for (const y of [-4.6, 4.6]) for (const x of [0.4, 4.6, 9]) m.box(side * x, y, 0, 0.25, 0.25, 4, '#6b625c');
      for (let i = 0; i < 5; i++) light(side * (1 + i * 1.9), 4.8, 3.3, WARM, 1.5);
    }
  });
  const [gx, gy] = drawn([75, -246]);
  at({ x: gx, y: gy, w: 0, d: 0, facing: 345 }, (light, world) => {
    m.tube(0, 0, 0, 0.8, 5.2, 5.2, 28, '#8f8279');
    m.tube(0, 0, 0.8, 0.84, 4.7, 4.7, 28, '#c8355e', 0.9);
    const R = 3.9;
    const on = (a: number, z: number): V3 => [Math.cos(a) * Math.sqrt(Math.max(0, 1 - z * z)) * R, Math.sin(a) * Math.sqrt(Math.max(0, 1 - z * z)) * R, 5 + z * R];
    // Rings that cross each other at odd angles, like the real lattice.
    for (let k = 0; k < 15; k++) {
      const [tilt, turn] = [0.35 + ((k * 0.618) % 1) * 2.4, k * 2.39996];
      let previous: V3 | null = null;
      for (let i = 0; i <= 20; i++) {
        const t = (i / 20) * Math.PI * 2;
        const [x, y, z] = [Math.cos(t), Math.sin(t) * Math.cos(tilt), Math.sin(t) * Math.sin(tilt)];
        const q: V3 = [(x * Math.cos(turn) - y * Math.sin(turn)) * R, (x * Math.sin(turn) + y * Math.cos(turn)) * R, 5 + z * R];
        if (previous) m.bar(previous, q, 0.2, k % 3 ? '#d84a7c' : '#a03a8a', 0.8, 3);
        previous = q;
      }
    }
    sign(world, 2, 0, 4.4, 2.6, 8.4, 2.5);
    light(0, 0, 4.6, '#7a1f3c', 12);
    for (let i = 0; i < 8; i++) light(...on((i / 8) * Math.PI * 2, -0.8), '#ff8fa8', 1.4);
  });

  // ── the rides ──
  at(box('pendul'), (light) => {
    const top = 13;
    for (const y of [-2.6, 2.6]) for (const s of [-1, 1]) {
      m.bar([s * 5.6, y, 0], [0, y * 0.5, top], 0.6, s > 0 ? '#3f9a5c' : '#c8423c', 0.35);
      for (let i = 1; i < 10; i++) light(s * 5.6 * (1 - i / 10), y * (1 - i / 20), (i / 10) * top, i % 2 ? '#8fb8ff' : PINK, 0.95);
    }
    m.bar([0, -1.6, top], [0, 1.6, top], 0.9, '#c8423c', 0.4);
    m.bar([0, 0, top], [4.2, 0, 4.4], 0.45, '#e0d8d0', 0.3);
    m.tube(4.4, 0, 3.2, 4.2, 1.9, 2.2, 14, '#c8423c', 0.5);
    for (let i = 0; i < 8; i++) light(4.4 + Math.cos(i * 0.785) * 2, Math.sin(i * 0.785) * 2, 3.8, '#ffd9a0', 1);
    m.box(0, 0, 0, 12, 7, 0.6, '#41507a', 0.25, '#58689a');
  });
  at(box('fly-tower'), (light) => {
    const top = 20;
    m.truss([0, 0, 0], [0, 0, top], 1.5, '#cfc6c0');
    for (let i = 0; i < 22; i++) light(i % 2 ? 0.8 : -0.8, 0.8, 0.6 + (i / 22) * top, i % 3 ? '#e6ecff' : BLUE, 1.15);
    m.tube(0, 0, 13.4, 14.4, 2.4, 1.4, 12, '#3f9a5c', 0.5);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      m.bar([Math.cos(a) * 2.2, Math.sin(a) * 2.2, 13.6], [Math.cos(a) * 5, Math.sin(a) * 5, 9.4], 0.08, '#d8d0c8', 0.2, 3);
      m.box(Math.cos(a) * 5, Math.sin(a) * 5, 8.8, 0.7, 0.7, 0.7, '#3f9a5c', 0.5);
    }
    light(0, 0, 14.2, '#3a7a50', 6);
    light(0, 0, top + 0.6, '#ffffff', 2.4);
    m.tube(0, 0, 0, 0.5, 5.4, 5.4, 24, '#5b4a66', 0.25);
  });
  at(box('enterprise'), (light) => {
    const tip = (a: number, r: number): V3 => [Math.cos(a) * r, Math.sin(a) * r * 0.86, 3.4 + Math.sin(a) * r * 0.5];
    for (let i = 0; i < 20; i++) {
      const [a, b] = [(i / 20) * Math.PI * 2, ((i + 1) / 20) * Math.PI * 2];
      m.bar(tip(a, 4.6), tip(b, 4.6), 0.36, '#7fd0e0', 0.7);
      m.bar(tip(a, 0.6), tip(a, 4.6), 0.16, '#d8e6ea', 0.5, 3);
      m.box(tip(a, 5)[0], tip(a, 5)[1], tip(a, 5)[2] - 0.5, 0.9, 0.9, 0.9, i % 2 ? '#e9e2da' : '#57b5c8', 0.5);
      light(...tip(a, 4.8), i % 2 ? '#9fe6ff' : '#ffffff', 1.2);
      light(...tip(a, 2.6), '#6fc8e0', 0.8);
    }
    m.bar([0, 0, 0], [0, 0, 3.4], 1.4, '#6a7a8a', 0.2);
    m.tube(0, 0, 0, 0.5, 5.6, 5.6, 24, '#40607a', 0.25);
  });
  // Go-karts.
  at(box('parc-de-distractii'), (light) => {
    m.box(0, 0, 0, 13.4, 6.6, 0.12, '#3c3a44', 0.05);
    for (const [rx, ry, color] of [[6.1, 2.8, '#d8d0c8'], [3.6, 0.9, '#c8423c']] as const) {
      for (let i = 0; i < 28; i++) {
        const [a, b] = [(i / 28) * Math.PI * 2, ((i + 1) / 28) * Math.PI * 2];
        m.bar([Math.cos(a) * rx, Math.sin(a) * ry, 0.3], [Math.cos(b) * rx, Math.sin(b) * ry, 0.3], 0.34, i % 2 ? color : '#f0e8e0', 0.3);
      }
    }
    for (let i = 0; i < 5; i++) m.box(Math.cos(i * 1.4) * 4.8, Math.sin(i * 1.4) * 1.9, 0.15, 0.9, 0.6, 0.4, ['#e0533c', '#3f8fe0', '#f0c23c'][i % 3], 0.6);
    for (const x of [-6.4, 0, 6.4]) light(x, 3.2, 3.4, '#f2f4ff', 2);
  });
  at(box('energy-games-roller-rink'), (light) => {
    const [w, d] = [18, 12.6];
    m.box(0, 0, 0, w, d, 0.2, '#4b4f9a', 0.45);
    m.box(0, 0, 0.2, w * 0.5, d * 0.36, 0.1, '#7a6fd0', 0.4);
    for (const [x, y, bw, bd] of [[0, d / 2, w, 0.25], [0, -d / 2, w, 0.25], [w / 2, 0, 0.25, d], [-w / 2, 0, 0.25, d]]) m.box(x, y, 0, bw, bd, 0.9, '#b9b4e0', 0.5);
    for (let i = 0; i < 9; i++) for (const y of [-1, 1]) light(-w / 2 + (i / 8) * w, (y * d) / 2, 1.2, i % 2 ? PINK : BLUE, 1.3);
  });
  for (const [id, color] of [['basketball-court', '#a8583c'], ['padel-court', '#3d6a8a'], ['padel-court-2', '#3d6a8a']] as const) {
    at(box(id), (light) => {
      const { w, d } = box(id);
      m.box(0, 0, 0, w, d, 0.12, color, 0.18);
      for (const [x, y, bw, bd] of [[0, 0, 0.12, d], [0, d / 2 - 0.3, w, 0.12], [0, -d / 2 + 0.3, w, 0.12], [w / 2 - 0.3, 0, 0.12, d], [-w / 2 + 0.3, 0, 0.12, d]]) m.box(x, y, 0.12, bw, bd, 0.02, '#f0e6da', 0.5);
      if (id !== 'basketball-court') for (const x of [-w / 2, w / 2]) m.box(x, 0, 0, 0.08, d, 1.6, '#8fb0c4', 0.3);
      for (const x of [-1, 1]) for (const y of [-1, 1]) {
        m.box((x * w) / 2, (y * d) / 2, 0, 0.16, 0.16, 4, '#5a524e');
        light((x * w) / 2, (y * d) / 2, 4.1, '#fff2e0', 2);
      }
    });
  }
  // The playground: nets, slides and three floors of coloured frames.
  at(box('hype-play'), (light) => {
    const colors = ['#d9558c', '#e08a3c', '#4f8fc8', '#55a06a', '#d8b23c', '#8a5fb0'];
    for (let i = 0; i < 26; i++) {
      const [x, y] = [-10 + (i % 4) * 6.6, -20 + Math.floor(i / 4) * 6.4];
      const h = 1.8 + ((i * 7) % 5) * 0.9;
      const c = colors[(i * 5) % 6];
      m.box(x, y, 0, 4.6, 4.2, h, mix(c, '#4a362c', 0.66), 0.08, mix(c, '#8a6a50', 0.6));
      for (const [px, py] of [[-2.3, -2.1], [2.3, 2.1]]) m.box(x + px, y + py, 0, 0.2, 0.2, h + 1.8, '#e6dacc', 0.2);
      if (i % 3 === 0) m.bar([x, y + 2, h], [x + 1.4, y + 5.4, 0.3], 0.9, mix(colors[(i + 2) % 6], '#6a5040', 0.3), 0.25);
      if (i % 2) light(x, y, h + 1.6, i % 4 === 1 ? '#ffb0d0' : WARM, 1.5);
    }
  });

  // ── towers with the zip line ──
  const towers = ['lidl-tower-1', 'lidl-tower-2'].map((id, k) => {
    const b = box(id);
    const size = 4.4;
    at({ ...b }, (light) => {
      for (let f = 0; f < 3; f++) {
        m.box(0, 0, f * 3, size, size, 2.8, f % 2 ? '#2c4878' : '#345488', 0.16);
        m.box(0, size / 2 + 0.06, f * 3 + 0.5, size * 0.66, 0.12, 1.8, f === 2 ? '#e8c24a' : '#ffd08a', 0.85);
        m.box(-size / 2 - 0.06, 0, f * 3 + 0.5, 0.12, size * 0.66, 1.8, f === 2 ? '#e8c24a' : '#ffd08a', 0.85);
      }
      m.box(0, 0, 9, size + 0.8, size + 0.8, 0.4, '#d8b04a', 0.3);
      for (const x of [-1, 1]) light((x * size) / 2, size / 2, 9.6, k ? WARM : '#fff0c0', 1.6);
    });
    return b;
  });
  for (const off of [-0.5, 0.5]) wires.push(towers[0].x + off, towers[0].y, 9.8, towers[1].x + off, towers[1].y, 9.2);

  // ── centre ──
  at(box('mina-square'), (light) => {
    const { w, d } = box('mina-square');
    m.box(0, 0, 0, w, d, 5, '#4a3f52', 0.12, '#5f5266');
    for (let i = 0; i < 8; i++) for (const s of [-1, 1]) {
      m.box((s * w) / 2, -d / 2 + (i + 0.5) * (d / 8), 0.5, 0.2, d / 11, 2, '#ffc673', 0.9);
      if (i % 2) light((s * w) / 2 + s * 0.3, -d / 2 + (i + 0.5) * (d / 8), 3.4, WARM, 1.4);
    }
    m.box(0, d / 2 + 0.06, 0.6, w * 0.7, 0.16, 3, '#ffb765', 0.9);
  });
  at(box('kent'), (light) => {
    const { w, d } = box('kent');
    m.box(0, 0, 0, w, d, 2.6, '#332b33', 0.08, '#6a5748');
    for (let i = 0; i < 12; i++) m.box(-w * 0.3 + (i % 3) * w * 0.3, -d * 0.42 + Math.floor(i / 3) * d * 0.28, 2.6, 0.9, 0.9, 0.5, '#c79a62', 0.35);
    for (let i = 0; i < 7; i++) light(-w / 2, -d / 2 + (i / 6) * d, 3.2, WARM, 1.3);
  });
  for (const [x, y, r] of DOME_SPOTS) {
    m.sphere(x, y, 0, r, 18, 7, (nx, ny, nz) => (Math.abs(Math.sin(Math.atan2(ny, nx) * 4)) < 0.16 ? [0.75, 0.38, 0.56] : [0.94 - nz * 0.12, 0.6, 0.76]), 0.5, true);
    bulbs.add(x, y, 1.5, '#6a2a4a', r * 3.4);
  }
  // The big shop at the east gate.
  at(box('lidl'), (light) => {
    const { w, d } = box('lidl');
    m.box(0, 0, 0, w, d, 3.6, '#7d8aa8', 0.06, '#5a5e6c');
    m.box(0, d / 2 + 0.06, 0.4, w * 0.8, 0.14, 2, '#ffe0a8', 0.95);
    m.box(0, d / 2 + 0.1, 2.6, w, 0.2, 0.7, '#f0cf3c', 0.7);
    for (let i = 0; i < 6; i++) light(-w / 2 + (i / 5) * w, d / 2 + 0.4, 3.7, '#fff0d0', 1.6);
  });
  at(box('cort-medical'), (light) => {
    const { w, d } = box('cort-medical');
    m.box(0, 0, 0, w * 0.9, d * 0.9, 2.2, '#e0d8d0', 0.25);
    const roof = (x: number): void => {
      m.quad([x - w * 0.23, d * 0.47, 2.2], [x, d * 0.47, 4.2], [x, -d * 0.47, 4.2], [x - w * 0.23, -d * 0.47, 2.2], '#d8cfc6', 0.2);
      m.quad([x, d * 0.47, 4.2], [x + w * 0.23, d * 0.47, 2.2], [x + w * 0.23, -d * 0.47, 2.2], [x, -d * 0.47, 4.2], '#efe7de', 0.24);
    };
    roof(-w * 0.23);
    roof(w * 0.23);
    for (const [bw, bh] of [[2.6, 0.8], [0.8, 2.6]]) m.box(0, d * 0.46, 1.7 - bh / 2, bw, 0.14, bh, '#e0423c', 0.85);
    light(0, d * 0.5, 2.6, '#ffffff', 2.4);
  });
  // Long tables in rows, and their strings of bulbs.
  at(box('beer-garden'), (light, world) => {
    const { w, d } = box('beer-garden');
    for (let r = 0; r < 9; r++) for (const x of [-0.28, 0.05]) {
      const y = -d * 0.36 + (r / 8) * d * 0.76;
      m.box(x * w, y, 0.5, w * 0.26, 0.8, 0.14, '#b07a44', 0.22);
      for (const s of [-0.8, 0.8]) m.box(x * w, y + s, 0.25, w * 0.26, 0.3, 0.12, '#8a5c34', 0.14);
    }
    for (let r = 0; r < 6; r++) {
      const y = -d * 0.4 + (r / 5) * d * 0.84;
      for (let i = 0; i <= 14; i++) light(-w * 0.46 + (i / 14) * w * 0.8, y, 4.2 - Math.sin((i / 14) * Math.PI) * 1.1, WARM, 1.1);
      wires.push(...world([-w * 0.46, y, 4.2]), ...world([w * 0.34, y, 4.2]));
    }
  });
  at(box('trenulet'), (light) => {
    for (let i = 0; i < 4; i++) {
      m.box(-3 + i * 2, 0, 0.3, 1.7, 1.2, i ? 0.8 : 1.5, i ? '#e6dcd0' : '#c8423c', 0.3);
      if (i) m.box(-3 + i * 2, 0, 1.7, 1.8, 1.3, 0.12, '#c8423c', 0.3);
      light(-3 + i * 2, 0.7, 1.5, WARM, 0.9);
    }
  });

  // ── Costinești: blocks of flats and hotels, some windows lit ──
  for (const [k, b] of plan.blocks.entries()) {
    at({ ...b }, () => {
      const wall = ['#8c7768', '#9a8272', '#7d6a60'][k % 3];
      m.box(0, 0, 0, b.w, b.d, b.h, wall, 0, '#4c433f');
      const [cols, floors] = [Math.round(b.w / 1.7), Math.round(b.h / 1.7)];
      for (let c = 0; c < cols; c++) for (let f = 0; f < floors; f++) for (const s of [-1, 1]) {
        const lit = (c * 31 + f * 17 + k * 7 + (s > 0 ? 3 : 0)) % 5 < 2;
        m.box(-b.w / 2 + (c + 0.5) * (b.w / cols), (s * b.d) / 2, 0.5 + (f * (b.h - 0.6)) / floors, 0.8, 0.1, 0.85, lit ? '#ffc873' : '#4a4346', lit ? 0.85 : 0.05);
      }
    });
  }
  for (const [i, [x, y]] of plan.tents.entries()) {
    m.at(x, y, 0, (i * 67) % 360, () => {
      const c = ['#b8793c', '#5f7f8c', '#8c8f4f', '#a8584a'][i % 4];
      m.quad([-1, -0.9, 0], [1, -0.9, 0], [1, 0, 1.3], [-1, 0, 1.3], c, 0.2);
      m.quad([1, 0.9, 0], [-1, 0.9, 0], [-1, 0, 1.3], [1, 0, 1.3], c, 0.3);
    });
    if (i % 2) bulbs.add(x, y, 0.7, '#a8662c', 3);
  }

  // Saturn's ring lies on its own globe.
  for (const p of PLANETS) {
    if (!p.ring) continue;
    const z = p.r * 0.95;
    const on = (a: number, q: number): V3 => [p.x + Math.cos(a) * q * p.r, p.y + Math.sin(a) * q * p.r * 0.94, z + Math.cos(a - 0.6) * q * p.r * 0.36];
    for (let i = 0; i < 40; i++) {
      const [a, b] = [(i / 40) * Math.PI * 2, ((i + 1) / 40) * Math.PI * 2];
      for (const [q0, q1, c] of [[1.22, 1.42, '#c79a7a'], [1.45, 1.74, '#e6cdb4']] as const) {
        m.quad(on(a, q0), on(a, q1), on(b, q1), on(b, q0), c, 0.4);
        m.quad(on(b, q0), on(b, q1), on(a, q1), on(a, q0), c, 0.25);
      }
    }
  }

  // The name above the Space Theater's screen.
  const theater = STAGES.find((s) => s.id === 'space');
  if (theater) at({ ...theater, w: theater.width, d: theater.depth }, (_light, world) => sign(world, 1, 0, 0.7, theater.height * 0.8, theater.width * 0.94, theater.height * 0.2));
}

/** Rows of the sign picture, dark plates with lit letters. */
export const SIGN_ROWS = 3;
export function paintSigns(): HTMLCanvasElement {
  const el = document.createElement('canvas');
  el.width = 1024;
  el.height = 256 * SIGN_ROWS;
  const c = el.getContext('2d');
  if (!c) throw new Error('no 2d canvas');
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const write = (text: string, y: number, px: number, color: string, glow: string, width: number): void => {
    c.font = `800 ${px}px system-ui, sans-serif`;
    c.shadowColor = glow;
    c.shadowBlur = 22;
    c.fillStyle = color;
    c.fillText(text, 512, y, width);
    c.shadowBlur = 0;
    c.fillText(text, 512, y, width);
  };
  const plate = (row: number, color: string): void => {
    c.fillStyle = color;
    c.fillRect(0, row * 256, 1024, 256);
  };
  plate(0, '#2a1c36');
  write('NIBIRU', 76, 150, '#fff0dc', '#ff8fc0', 940);
  write('FESTIVAL CITY', 194, 104, '#fff0dc', '#ff8fc0', 940);
  plate(1, '#e9e2f4');
  write('NIBIRU SPACE THEATER', 256 + 132, 150, '#d8304a', '#ff9fb0', 980);
  plate(2, '#3a1424');
  write('NIBIRU', 512 + 134, 230, '#ffe6cf', '#ff5f80', 960);
  return el;
}
