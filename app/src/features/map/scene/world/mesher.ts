/**
 * Collects coloured triangles into one merged geometry. Local axes of every
 * placed thing: x = its right, y = the way it faces, z = up.
 */
import * as THREE from 'three';

export type V3 = [number, number, number];

const rgbCache = new Map<string, V3>();

/** #rrggbb → 0..1. The whole scene is shaded in display space, so no colour conversion. */
export function rgb(hex: string): V3 {
  let c = rgbCache.get(hex);
  if (!c) {
    const n = Number.parseInt(hex.slice(1), 16);
    c = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    rgbCache.set(hex, c);
  }
  return c;
}

export class Mesher {
  private pos: number[] = [];
  private nor: number[] = [];
  private tint: number[] = [];
  private ox = 0;
  private oy = 0;
  private oz = 0;
  private cos = 1;
  private sin = 0;

  /** Runs `draw` with the origin at (x, y, z), facing a compass bearing. */
  at(x: number, y: number, z: number, facing: number, draw: () => void): void {
    const saved = [this.ox, this.oy, this.oz, this.cos, this.sin] as const;
    const θ = (facing * Math.PI) / 180;
    this.ox = x;
    this.oy = y;
    this.oz = z;
    this.cos = Math.cos(θ);
    this.sin = Math.sin(θ);
    draw();
    [this.ox, this.oy, this.oz, this.cos, this.sin] = saved;
  }

  private push(p: V3, n: V3, c: V3, glow: number): void {
    const { cos, sin } = this;
    this.pos.push(this.ox + p[0] * cos + p[1] * sin, this.oy - p[0] * sin + p[1] * cos, this.oz + p[2]);
    this.nor.push(n[0] * cos + n[1] * sin, -n[0] * sin + n[1] * cos, n[2]);
    this.tint.push(Math.round(c[0] * 255), Math.round(c[1] * 255), Math.round(c[2] * 255), Math.round(glow * 255));
  }

  /** Counter-clockwise seen from outside. `glow` 0 = lit by the scene, 1 = a light itself. */
  tri(a: V3, b: V3, c: V3, color: string, glow = 0): void {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const n: V3 = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.hypot(...n);
    if (l < 1e-9) return;
    n[0] /= l;
    n[1] /= l;
    n[2] /= l;
    const t = rgb(color);
    this.push(a, n, t, glow);
    this.push(b, n, t, glow);
    this.push(c, n, t, glow);
  }

  quad(a: V3, b: V3, c: V3, d: V3, color: string, glow = 0): void {
    this.tri(a, b, c, color, glow);
    this.tri(a, c, d, color, glow);
  }

  /** Triangle with its own smooth normals (spheres, rings). */
  smooth(p: [V3, V3, V3], n: [V3, V3, V3], c: [V3, V3, V3], glow = 0): void {
    for (let i = 0; i < 3; i++) this.push(p[i], n[i], c[i], glow);
  }

  /** Box on the ground plane of the current frame: centre x/y, bottom z. No bottom face. */
  box(x: number, y: number, z: number, w: number, d: number, h: number, color: string, glow = 0, top = color): void {
    const x0 = x - w / 2, x1 = x + w / 2, y0 = y - d / 2, y1 = y + d / 2, z1 = z + h;
    this.quad([x0, y0, z], [x1, y0, z], [x1, y0, z1], [x0, y0, z1], color, glow);
    this.quad([x1, y0, z], [x1, y1, z], [x1, y1, z1], [x1, y0, z1], color, glow);
    this.quad([x1, y1, z], [x0, y1, z], [x0, y1, z1], [x1, y1, z1], color, glow);
    this.quad([x0, y1, z], [x0, y0, z], [x0, y0, z1], [x0, y1, z1], color, glow);
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], top, glow);
  }

  /** Upright cylinder or cone. */
  tube(x: number, y: number, z0: number, z1: number, r0: number, r1: number, sides: number, color: string, glow = 0, cap = true): void {
    for (let i = 0; i < sides; i++) {
      const a = (i / sides) * Math.PI * 2;
      const b = ((i + 1) / sides) * Math.PI * 2;
      const p = (t: number, r: number, z: number): V3 => [x + Math.cos(t) * r, y + Math.sin(t) * r, z];
      this.quad(p(a, r0, z0), p(b, r0, z0), p(b, r1, z1), p(a, r1, z1), color, glow);
      if (cap && r1 > 0) this.tri([x, y, z1], p(a, r1, z1), p(b, r1, z1), color, glow);
    }
  }

  /** Bar between two points: square, or three-sided where nobody can tell. */
  bar(a: V3, b: V3, t: number, color: string, glow = 0, sides: 3 | 4 = 4): void {
    const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l = Math.hypot(...d);
    if (l < 1e-6) return;
    const ref: V3 = Math.abs(d[2] / l) > 0.9 ? [1, 0, 0] : [0, 0, 1];
    const cross = (p: V3, q: V3): V3 => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    const unit = (p: V3): V3 => {
      const m = Math.hypot(...p);
      return [p[0] / m, p[1] / m, p[2] / m];
    };
    const s = unit(cross(d, ref));
    const u = unit(cross(s, d));
    const c = (base: V3, i: number, j: number): V3 => [
      base[0] + (s[0] * i + u[0] * j) * (t / 2),
      base[1] + (s[1] * i + u[1] * j) * (t / 2),
      base[2] + (s[2] * i + u[2] * j) * (t / 2),
    ];
    const ring: [number, number][] = sides === 4 ? [[-1, -1], [1, -1], [1, 1], [-1, 1]] : [[-1.1, -0.8], [1.1, -0.8], [0, 1.2]];
    for (let k = 0; k < sides; k++) {
      const [i0, j0] = ring[k];
      const [i1, j1] = ring[(k + 1) % sides];
      this.quad(c(a, i1, j1), c(a, i0, j0), c(b, i0, j0), c(b, i1, j1), color, glow);
    }
  }

  /** Lattice truss: four chords and zig-zag webbing on two faces. */
  truss(a: V3, b: V3, size: number, color: string): void {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const up = Math.abs(b[2] - a[2]) / l > 0.9;
    const horizontal = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const s: V3 = up ? [size / 2, 0, 0] : [(-(b[1] - a[1]) / horizontal) * (size / 2), ((b[0] - a[0]) / horizontal) * (size / 2), 0];
    const u: V3 = up ? [0, size / 2, 0] : [0, 0, size / 2];
    const p = (base: V3, i: number, j: number): V3 => [base[0] + s[0] * i + u[0] * j, base[1] + s[1] * i + u[1] * j, base[2] + s[2] * i + u[2] * j];
    const bar = size * 0.13;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) this.bar(p(a, i, j), p(b, i, j), bar * 1.5, color, 0, 3);
    const n = Math.max(1, Math.round(l / (size * 1.25)));
    const mid = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    for (let k = 0; k < n; k++) {
      const f = k % 2 ? 1 : -1;
      this.bar(p(mid(k / n), f, -1), p(mid((k + 1) / n), -f, -1), bar, color, 0, 3);
      this.bar(p(mid(k / n), -1, f), p(mid((k + 1) / n), -1, -f), bar, color, 0, 3);
      this.bar(p(mid(k / n), 1, -f), p(mid((k + 1) / n), 1, f), bar, color, 0, 3);
    }
  }

  sphere(x: number, y: number, z: number, r: number, cols: number, rows: number, color: (nx: number, ny: number, nz: number) => V3, glow = 0, half = false): void {
    const n = (i: number, j: number): V3 => {
      const φ = (j / rows) * (half ? Math.PI / 2 : Math.PI);
      const θ = (i / cols) * Math.PI * 2;
      return [Math.sin(φ) * Math.cos(θ), Math.sin(φ) * Math.sin(θ), Math.cos(φ)];
    };
    const p = (m: V3): V3 => [x + m[0] * r, y + m[1] * r, z + m[2] * r];
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        const a = n(i, j), b = n(i, j + 1), c = n(i + 1, j + 1), d = n(i + 1, j);
        if (j < rows - 1 || half) this.smooth([p(a), p(b), p(c)], [a, b, c], [color(...a), color(...b), color(...c)], glow);
        if (j > 0) this.smooth([p(a), p(c), p(d)], [a, c, d], [color(...a), color(...c), color(...d)], glow);
      }
    }
  }

  get triangles(): number {
    return this.pos.length / 9;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(this.nor, (v) => Math.round(v * 127)), 3, true));
    g.setAttribute('tint', new THREE.BufferAttribute(Uint8Array.from(this.tint), 4, true));
    return g;
  }
}
