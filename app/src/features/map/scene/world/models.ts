/** Every built thing of the map, drawn into shared meshers so it costs a handful of draw calls. */
import { mix } from '../geometry';
import type { Building, StagePlan } from '../layout';
import { rgb } from './mesher';
import type { Mesher, V3 } from './mesher';

/** Bulbs are collected separately: position, colour, size in metres. */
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

const WARM_GLASS = '#ffc078';
const STEEL = '#8d837c';
const STEEL_DARK = '#4b4442';

// ───────────────────────────── buildings ─────────────────────────────

export function drawBuilding(m: Mesher, bulbs: Bulbs, b: Building): void {
  const { w, d, h } = b;
  const put = placer(b.x, b.y, b.facing);
  m.at(b.x, b.y, 0, b.facing, () => {
    switch (b.kind) {
      case 'stall': {
        const wall = b.color;
        const dark = mix(wall, '#000000', 0.35);
        m.box(0, -0.5, 0, w, d - 1, h, wall, 0, mix(wall, '#f0dcc0', 0.3));
        if ((Math.round(b.x * 3) + Math.round(b.y * 5)) % 3 === 0) {
          // Parapet and a roof vent break the box up from above.
          m.box(0, -d / 2 + 0.2, h, w, 0.4, 0.55, dark);
          m.box(-w / 2 + 0.2, -0.5, h, 0.4, d - 1, 0.55, dark);
          m.box(w / 2 - 0.2, -0.5, h, 0.4, d - 1, 0.55, dark);
          m.box(w * 0.22, -d * 0.2, h, 1.3, 1.3, 0.9, '#9a8f86');
        } else {
          // Canvas gable, ridge along the counter, striped in the stall's colour.
          const bays = 5;
          const ridge = h + 2.1;
          const [y0, y1, yr] = [-d / 2 - 0.3, d / 2 - 0.7, -0.5];
          for (let i = 0; i < bays; i++) {
            const x0 = -w * 0.54 + (i / bays) * w * 1.08;
            const x1 = x0 + (w * 1.08) / bays;
            const c = i % 2 ? b.accent : '#eadbc4';
            m.quad([x0, y0, h - 0.1], [x1, y0, h - 0.1], [x1, yr, ridge], [x0, yr, ridge], c, 0.07);
            m.quad([x0, yr, ridge], [x1, yr, ridge], [x1, y1, h - 0.1], [x0, y1, h - 0.1], c, 0.07);
          }
          for (const s of [-1, 1]) {
            const x = s * w * 0.52;
            m.tri([x, s * y0, h], [x, s * y1, h], [x, yr, ridge], '#e9c08c', 0.45);
          }
        }
        // A lit hatch at the back, so the row is alive from behind too.
        m.quad([-w * 0.16, -d / 2 - 0.02, 1.3], [w * 0.16, -d / 2 - 0.02, 1.3], [w * 0.16, -d / 2 - 0.02, 2.9], [-w * 0.16, -d / 2 - 0.02, 2.9], WARM_GLASS, 0.9);
        // The lit kitchen behind the counter.
        const f = d / 2 - 1;
        m.quad([w * 0.43, f + 0.04, 1.5], [-w * 0.43, f + 0.04, 1.5], [-w * 0.43, f + 0.04, h * 0.76], [w * 0.43, f + 0.04, h * 0.76], WARM_GLASS, 1);
        for (const k of [-0.15, 0.16]) m.box(w * k, f + 0.1, 1.5, 0.16, 0.16, h * 0.76 - 1.5, dark);
        m.box(0, f + 0.5, 1.1, w * 0.92, 1, 0.34, '#d9b890');
        // Striped awning.
        const n = 6;
        for (let i = 0; i < n; i++) {
          const x0 = -w * 0.52 + (i / n) * w * 1.04;
          const x1 = x0 + (w * 1.04) / n;
          const c = i % 2 ? '#f0e0c8' : b.accent;
          m.quad([x1, f, h * 0.96], [x0, f, h * 0.96], [x0, f + 2.2, h * 0.7], [x1, f + 2.2, h * 0.7], c, 0.12);
          m.quad([x1, f + 2.2, h * 0.7], [x0, f + 2.2, h * 0.7], [x0, f + 2.2, h * 0.6], [x1, f + 2.2, h * 0.6], mix(c, '#000000', 0.2), 0.1);
        }
        for (let i = 0; i < 4; i++) {
          const [x, y] = put(-w * 0.45 + i * w * 0.3, f + 2.3);
          bulbs.add(x, y, h * 0.58, '#ffc58a', 0.9);
        }
        break;
      }
      case 'pagoda': {
        const r = w / 2;
        // Open sides glow from within; the cloth peaks in the middle.
        m.box(0, 0, 0, w * 0.9, d * 0.9, h * 0.62, '#f2b878', 0.78);
        for (const [x, y] of [[-r, -r], [r, -r], [r, r], [-r, r]]) m.box(x * 0.95, y * 0.95, 0, 0.35, 0.35, h * 0.7, '#e6dccd');
        const eave = h * 0.64;
        const ring = (k: number, z: number): V3[] => [[-r * k, -r * k, z], [r * k, -r * k, z], [r * k, r * k, z], [-r * k, r * k, z]];
        const lower = ring(1.1, eave);
        const upper = ring(1.1, eave + 0.7);
        const neck = ring(0.42, h + 0.5);
        const top: V3 = [0, 0, h + 3.2];
        for (let i = 0; i < 4; i++) {
          const j = (i + 1) % 4;
          m.quad(lower[i], lower[j], upper[j], upper[i], b.color, 0.2);
          m.quad(upper[i], upper[j], neck[j], neck[i], b.color, 0.16);
          m.tri(neck[i], neck[j], top, b.color, 0.1);
        }
        const [bx, by] = put(0, 0);
        bulbs.add(bx, by, h + 3.6, '#ffd9a8', 0.9);
        break;
      }
      case 'marquee': {
        const bays = Math.max(3, Math.round(w / 6));
        const eave = h * 0.52;
        m.box(0, 0, 0, w * 0.97, d * 0.94, eave, '#eeb67a', 0.62);
        const profile: [number, number][] = [[-d / 2 - 0.8, eave], [-d * 0.28, h * 0.86], [0, h], [d * 0.28, h * 0.86], [d / 2 + 0.8, eave]];
        for (let i = 0; i < bays; i++) {
          const x0 = -w / 2 + (i / bays) * w;
          const x1 = x0 + w / bays;
          const c = i % 2 ? b.color : mix(b.color, '#c9b49c', 0.3);
          for (let k = 0; k < 4; k++) {
            const [y0, z0] = profile[k];
            const [y1, z1] = profile[k + 1];
            m.quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z1], [x0, y1, z1], c, 0.12);
          }
          m.box(x0, d / 2 + 0.5, 0, 0.3, 0.3, eave, '#cfc2b2');
        }
        for (const s of [-1, 1]) {
          const p = profile.map(([y, z]): V3 => [(w / 2) * s, y, z]);
          for (let k = 1; k < 4; k++) m.tri(p[0], s > 0 ? p[k] : p[k + 1], s > 0 ? p[k + 1] : p[k], '#e6cfae', 0.35);
        }
        for (let i = 0; i <= bays; i++) {
          const [x, y] = put(-w / 2 + (i / bays) * w, d / 2 + 0.9);
          bulbs.add(x, y, eave + 0.3, '#ffc58a', 1);
        }
        break;
      }
      case 'hall': {
        m.box(0, 0, 0, w, d, h, b.color, 0, mix(b.color, '#e8d6c0', 0.2));
        m.box(0, 0, h, w * 0.96, d * 0.94, 0.5, mix(b.color, '#000000', 0.4));
        m.box(0, 0, h + 0.5, w * 0.9, d * 0.86, 0.12, '#a8805c');
        // Ribbon windows on all sides.
        const floors = Math.max(1, Math.floor(h / 4));
        for (let fl = 0; fl < floors; fl++) {
          const z = 1.2 + (fl * (h - 1)) / floors;
          const zh = Math.min(2.2, (h - 1) / floors - 1.2);
          const row = (len: number, at: (u: number, up: number) => V3): void => {
            const n = Math.max(2, Math.round(len / 3.4));
            for (let i = 0; i < n; i++) {
              const u0 = -len / 2 + ((i + 0.16) / n) * len;
              const u1 = -len / 2 + ((i + 0.84) / n) * len;
              const on = (i * 7 + fl * 5 + Math.abs(Math.round(b.x))) % 4 !== 0;
              m.quad(at(u0, 0), at(u1, 0), at(u1, zh), at(u0, zh), on ? WARM_GLASS : '#5d463a', on ? 0.92 : 0.2);
            }
          };
          row(w, (u, up) => [-u, d / 2 + 0.05, z + up]);
          row(w, (u, up) => [u, -d / 2 - 0.05, z + up]);
          row(d, (u, up) => [w / 2 + 0.05, u, z + up]);
          row(d, (u, up) => [-w / 2 - 0.05, -u, z + up]);
        }
        // Roof terrace: planters, parasols, vents.
        const n = Math.round((w * d) / 170);
        for (let i = 0; i < n; i++) {
          const x = -w * 0.38 + ((i * 0.618) % 1) * w * 0.76;
          const y = -d * 0.34 + ((i * 0.382 + 0.2) % 1) * d * 0.68;
          if (i % 3 === 0) m.box(x, y, h + 0.6, 2.6, 1.8, 1.1, '#9b8f86');
          else {
            m.tube(x, y, h + 0.6, h + 2.6, 0.12, 0.12, 4, '#6b5a4c', 0, false);
            m.tube(x, y, h + 2.4, h + 3.4, 2, 0, 8, i % 3 === 1 ? '#efe0c8' : b.accent, 0.08, false);
          }
        }
        // String lights around the roof edge.
        const around = 2 * (w + d);
        for (let i = 0; i < around / 2.4; i++) {
          let u = (i * 2.4) % around;
          let p: [number, number] = [-w / 2 + u, d / 2];
          if (u > w) p = [w / 2, d / 2 - (u -= w)];
          if (u > d && p[0] === w / 2) p = [w / 2 - (u -= d), -d / 2];
          if (u > w && p[1] === -d / 2) p = [-w / 2, -d / 2 + (u - w)];
          const [x, y] = put(...p);
          bulbs.add(x, y, h + 0.9, '#ffc58a', 1);
        }
        break;
      }
      case 'dome': {
        const light = rgb(b.color);
        const dark = rgb(mix(b.color, '#6a3f35', 0.5));
        m.sphere(0, 0, 0.2, w / 2, 12, 5, (nx, ny, nz) => ((Math.round((Math.atan2(ny, nx) / Math.PI) * 6) + Math.round(nz * 5)) % 2 === 0 ? light : dark), 0.5, true);
        m.tube(0, 0, 0, 0.5, w / 2 + 0.6, w / 2 + 0.6, 16, '#c9b49c');
        break;
      }
      case 'booth':
        m.box(0, 0, 0, w, d, h, '#8a7362', 0, b.accent);
        m.quad([w * 0.4, d / 2 + 0.05, 1.1], [-w * 0.4, d / 2 + 0.05, 1.1], [-w * 0.4, d / 2 + 0.05, h * 0.8], [w * 0.4, d / 2 + 0.05, h * 0.8], WARM_GLASS, 1);
        m.box(0, 0.4, h, w * 1.16, d * 1.3, 0.35, b.accent, 0.1);
        break;
    }
  });
}

// ─────────────────────────────── stages ──────────────────────────────

export interface LedQuad {
  /** Bottom-left, bottom-right, top-right, top-left as the crowd sees them. */
  p: [V3, V3, V3, V3];
  /** Where the quad sits in the picture that spans the whole stage, −1..1. */
  u0: number;
  u1: number;
}

export interface Beam {
  at: V3;
  length: number;
  color: string;
  phase: number;
}

export function drawStage(m: Mesher, bulbs: Bulbs, leds: LedQuad[], beams: Beam[], s: StagePlan): void {
  const { width: W, depth: D, height: H } = s;
  const put = placer(s.x, s.y, s.facing);
  const world = (p: V3): V3 => [...put(p[0], p[1]), p[2]];
  // Seen from the crowd, the stage's own right (+x) is on the left.
  const led = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number): void => {
    leds.push({ p: [world([x0, y0, z0]), world([x1, y1, z0]), world([x1, y1, z1]), world([x0, y0, z1])], u0: -x0 / (W / 2), u1: -x1 / (W / 2) });
  };
  const light = (x: number, y: number, z: number, color: string, size: number): void => {
    const [wx, wy] = put(x, y);
    bulbs.add(wx, wy, z, color, size);
  };

  // A free-standing screen with rows of benches.
  if (s.id === 'space') {
    m.at(s.x, s.y, 0, s.facing, () => {
      for (const x of [-W / 2, W / 2]) m.truss([x, 0, 0], [x, 0, H], 1.1, STEEL);
      m.truss([-W / 2, 0, H], [W / 2, 0, H], 1.1, STEEL);
      m.box(0, -0.4, 2.6, W - 2.4, 0.5, H - 4, '#2a2322');
      for (let r = 0; r < 5; r++) m.box(0, 6 + r * 3.4, 0, W * 0.8, 1, 0.7, '#94705a');
    });
    led(W / 2 - 1.4, -W / 2 + 1.4, 0.1, 0.1, 3, H - 1.8);
    return;
  }

  const big = H > 12;
  const deck = Math.max(1.2, H * 0.085);
  const roof = H * 0.86;
  const t = Math.max(0.7, H * 0.062); // truss size
  const wing = W * 0.17;
  const inner = W / 2 - wing;
  const arch = (x: number): number => roof + t * 0.7 + (1 - (x / (W / 2)) ** 2) * H * 0.2;

  m.at(s.x, s.y, 0, s.facing, () => {
    // Deck with a lit lip and a runway into the crowd.
    m.box(0, 0, 0, W, D, deck, '#3b302d', 0, '#5a4a43');
    m.box(0, D / 2 + 0.15, deck * 0.55, W * 0.98, 0.3, deck * 0.2, '#ffcf98', 1);
    m.box(0, D / 2 + H * 0.2, 0, W * 0.13, H * 0.4, deck, '#3b302d', 0, '#6d5a50');
    m.box(0, D / 2 + H * 0.4, deck * 0.6, W * 0.135, 0.3, deck * 0.18, '#ffcf98', 1);
    // Back wall and side towers, cloth-dark so the screens carry the picture.
    m.box(0, -D * 0.28, 0, W * 0.98, D * 0.42, roof, '#2b2322', 0, '#3a302d');
    // The screen's light on the deck.
    m.quad([-inner, -D * 0.06, deck + 0.05], [inner, -D * 0.06, deck + 0.05], [inner, D * 0.3, deck + 0.05], [-inner, D * 0.3, deck + 0.05], '#a3583a', 0.8);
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
      m.quad([x0, -D / 2, arch(x0)], [x1, -D / 2, arch(x1)], [x1, D * 0.3, arch(x1)], [x0, D * 0.3, arch(x0)], i % 2 ? '#6b5a52' : '#5d4d46');
      // Underside, warm from the rig.
      m.quad([x0, D * 0.3, arch(x0) - 0.2], [x1, D * 0.3, arch(x1) - 0.2], [x1, -D / 2, arch(x1) - 0.2], [x0, -D / 2, arch(x0) - 0.2], '#8a5f48', 0.35);
      m.truss([x0, ys[1], arch(x0)], [x1, ys[1], arch(x1)], t * 0.8, STEEL);
      m.bar([x0, ys[1], roof], [x0, ys[1], arch(x0)], t * 0.16, STEEL_DARK);
    }
    // The back, for whoever comes from the beach: cloth washed by five uplights.
    if (big) {
      const [nx, nz] = [15, 5];
      const back = -D * 0.5 - 0.1;
      const at = (i: number, k: number): V3 => [W * 0.49 - (i / nx) * W * 0.98, back, deck + (k / nz) * (roof - deck)];
      for (let i = 0; i < nx; i++) {
        for (let k = 0; k < nz; k++) {
          const lit = Math.exp(-(((i % 3) - 1) ** 2) * 0.8 - k * 0.55);
          m.quad(at(i, k + 1), at(i + 1, k + 1), at(i + 1, k), at(i, k), mix('#33292a', '#f08a4e', lit * 0.85), 0.25 + lit * 0.65);
        }
      }
    }
    // Barrier and the sound desk out in the crowd.
    if (big) {
      m.box(0, D / 2 + H * 0.46, 0, W * 0.86, 0.35, 1.1, '#9b8f86');
      const fy = D / 2 + s.crowd * 0.62;
      m.box(0, fy, 0, W * 0.12, W * 0.08, 2.2, '#3b302d', 0, '#5a4a43');
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        m.bar([x * W * 0.058, fy + y * W * 0.038, 0], [x * W * 0.058, fy + y * W * 0.038, 6.4], 0.4, STEEL);
      }
      m.box(0, fy, 6.2, W * 0.13, W * 0.09, 0.5, '#6b5a52');
    }
  });

  // Screens: the big one and two wings turned in.
  const z0 = deck + H * 0.06;
  led(inner - t * 0.4, -inner + t * 0.4, -D * 0.06, -D * 0.06, z0, roof - t * 0.4);
  led(W / 2 - t * 0.5, inner + t * 0.6, D * 0.34, D * 0.26, z0 + H * 0.02, deck + H * 0.6);
  led(-inner - t * 0.6, -W / 2 + t * 0.5, D * 0.26, D * 0.34, z0 + H * 0.02, deck + H * 0.6);

  // Lamps in the rig.
  const cols = Math.round(W / 2.6);
  for (let i = 0; i <= cols; i++) {
    const x = -W / 2 + (i / cols) * W;
    light(x, D / 2 - t * 0.2, roof - t * 0.5, '#ffd9a8', big ? 1.9 : 1.1);
    if (big) light(x, D / 2 - t * 0.2, arch(x) + t * 0.5, '#ffbf86', 1.5);
    if (big && i % 2 === 0) light(x, 0, roof - t * 0.6, '#ff9d78', 1.7);
  }
  for (const side of [-1, 1]) {
    for (let k = 1; k < 8; k++) light(side * (W / 2 - t), D / 2 - t * 0.2, (k / 8) * roof, '#ffcf98', big ? 1.3 : 0.7);
  }
  if (big) {
    const heads = s.id === 'main' ? 9 : 5;
    const colors = ['#ffd3a0', '#ff9c7a', '#ffe9cf', '#ffb48c'];
    for (let i = 0; i < heads; i++) {
      const x = -W * 0.42 + (i / (heads - 1)) * W * 0.84;
      beams.push({
        at: world([x, D / 2 - t, roof + (i % 2 ? 0 : H * 0.1)]),
        length: H * (2.5 + (i % 3) * 0.5),
        color: colors[i % colors.length],
        phase: i * 1.7 + (s.id === 'main' ? 0 : 5),
      });
    }
  }
}

// ─────────────────────────────── rides ───────────────────────────────

/** Drop tower, carousel and zip line next to the north-west entrance. */
export function drawRides(m: Mesher, bulbs: Bulbs): void {
  m.tube(-74, 172, 0, 1.2, 8, 7.6, 14, '#8a6448', 0.1);
  m.truss([-74, 172, 0], [-74, 172, 44], 2.4, '#a5988c');
  m.tube(-74, 172, 25, 28, 6, 6, 12, '#c4583a', 0.1);
  m.tube(-74, 172, 44, 47, 2.6, 0, 8, '#efe0c8', 0.2);
  for (let i = 0; i < 18; i++) bulbs.add(-74 + (i % 2 ? 1.6 : -1.6), 170.4, 2 + i * 2.4, '#ffd2a0', 1.5);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    bulbs.add(-74 + Math.cos(a) * 6.2, 172 + Math.sin(a) * 6.2, 26.5, '#ffb070', 1.4);
  }
  // Carousel: striped cone roof over a warm drum.
  const cx = -116;
  const cy = 199;
  m.tube(cx, cy, 0, 1, 10, 10, 18, '#94705a');
  m.tube(cx, cy, 1, 6.4, 3, 3, 10, '#ffc078', 0.9, false);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const b = ((i + 1) / 18) * Math.PI * 2;
    const p = (θ: number, r: number, z: number): V3 => [cx + Math.cos(θ) * r, cy + Math.sin(θ) * r, z];
    const c = i % 2 ? '#f0e0c8' : '#c4583a';
    m.tri(p(a, 11, 6.6), p(b, 11, 6.6), [cx, cy, 12], c, 0.16);
    m.quad(p(a, 11, 5.4), p(b, 11, 5.4), p(b, 11, 6.6), p(a, 11, 6.6), c, 0.3);
    bulbs.add(cx + Math.cos(a) * 11.2, cy + Math.sin(a) * 11.2, 6, '#ffd2a0', 1.3);
    if (i % 3 === 0) m.bar(p(a, 8, 1), p(a, 8, 6.4), 0.25, '#d9b890');
  }
  // Zip line between its two towers.
  for (const [x, y] of [[-74, -24], [-92, 66]]) {
    m.truss([x, y, 0], [x, y, 22], 1.8, '#a5988c');
    m.box(x, y, 22, 4.4, 4.4, 0.5, '#7a5640');
    bulbs.add(x, y, 24, '#ffd2a0', 2);
  }
  m.bar([-74, -24, 22.4], [-92, 66, 22.4], 0.22, '#cbbfae');
}

/** Long tables of the beer garden, beach torches, beach bars and the lifeguard tower. */
export function drawFurniture(m: Mesher, bulbs: Bulbs): void {
  for (let r = 0; r < 4; r++) {
    for (let k = 0; k < 3; k++) {
      const x = -222 + k * 15;
      const y = 137 + r * 4.6;
      m.box(x, y, 0, 12, 1.4, 1.3, '#b98a5c');
      m.box(x, y - 1.4, 0, 12, 0.6, 0.7, '#8a6448');
      m.box(x, y + 1.4, 0, 12, 0.6, 0.7, '#8a6448');
    }
  }
  for (let y = -205; y <= 145; y += 17.5) {
    m.tube(293.5, y, 0, 3.6, 0.22, 0.3, 5, '#6b4a34');
    bulbs.add(293.5, y, 4.3, '#ffa45c', 2.6);
  }
  for (const [x, y] of [[277, -28], [276, 92], [276, -190]]) {
    m.tube(x, y, 0, 1.6, 4.6, 4.6, 10, '#94705a');
    m.tube(x, y, 1.6, 3.4, 2.4, 2.4, 10, '#ffc078', 1, false);
    m.tube(x, y, 3.4, 7.6, 7.4, 0.5, 12, '#c9a06a', 0.1, false);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      bulbs.add(x + Math.cos(a) * 7.2, y + Math.sin(a) * 7.2, 3.3, '#ffcb92', 1.1);
    }
  }
  m.at(318, 22, 0, 90, () => {
    for (const [x, y] of [[-1.4, -1.4], [1.4, -1.4], [1.4, 1.4], [-1.4, 1.4]]) m.bar([x * 1.3, y * 1.3, 0], [x, y, 4], 0.3, '#efe3d2');
    m.box(0, 0, 4, 4, 4, 2.4, '#efe3d2', 0.05, '#c4583a');
  });
}
