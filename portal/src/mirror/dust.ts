/** Mist, bubbles and sparks, from one pool. */
import { BufferAttribute, BufferGeometry, Points, ShaderMaterial } from 'three';
import type { Color } from 'three';
import { NOISE } from '../worlds/kit.ts';

const MAX = 420;

export type Grain = 'mist' | 'bubble' | 'spark';
const KIND: Record<Grain, number> = { mist: 0, bubble: 1, spark: 2 };
/** How fast the air stops each kind. */
const DRAG = [2.4, 1.2, 3.2];
/** Mist hangs and sinks, bubbles rise, sparks fall. */
const PULL = [-0.03, 0.22, -0.5];

export class Dust {
  readonly points: Points<BufferGeometry, ShaderMaterial>;
  private readonly speed = new Float32Array(MAX * 2);
  private readonly size = new Float32Array(MAX);
  private readonly life = new Float32Array(MAX);
  private readonly span = new Float32Array(MAX);
  private at = 0;

  constructor() {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(MAX * 3), 3));
    geo.setAttribute('look', new BufferAttribute(new Float32Array(MAX * 4), 4)); // colour, size
    geo.setAttribute('kind', new BufferAttribute(new Float32Array(MAX * 3), 3)); // kind, life left 0..1, seed
    this.points = new Points(
      geo,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: false,
        uniforms: { px: { value: 10 } },
        vertexShader: /* glsl */ `attribute vec4 look; attribute vec3 kind; uniform float px; varying vec3 c; varying vec3 k;
          void main() { c = look.rgb; k = kind; gl_PointSize = look.a * px; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); if (look.a <= 0.0) gl_Position = vec4(2.0); }`,
        fragmentShader: /* glsl */ `varying vec3 c; varying vec3 k; ${NOISE}
          void main() {
            vec2 p = gl_PointCoord * 2.0 - 1.0;
            float d = length(p);
            if (d > 1.0) discard;
            if (k.x < 0.5) {
              // A torn wisp that thins out as it grows, lit from above.
              float a = k.z * 6.28 + (1.0 - k.y) * 0.8;
              vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * p;
              float n = vnoise(q * 2.3 + k.z * 40.0) * 0.6 + vnoise(q * 5.1 + k.z * 90.0) * 0.4;
              float body = smoothstep(1.0, 0.1, d) * smoothstep(0.22, 0.85, n + 0.3 - d * 0.3);
              gl_FragColor = vec4(c * (0.8 - p.y * 0.25), body * 0.13 * smoothstep(0.0, 0.6, k.y) * smoothstep(1.0, 0.88, k.y));
            } else if (k.x < 1.5) {
              float shell = smoothstep(1.0, 0.82, d) * (0.16 + 0.75 * smoothstep(0.45, 0.92, d));
              float glint = smoothstep(0.34, 0.12, length(p - vec2(-0.35, -0.4)));
              gl_FragColor = vec4(c + glint, max(shell, glint) * smoothstep(0.0, 0.25, k.y));
            } else {
              float core = exp(-d * d * 22.0) + 0.35 * exp(-d * 4.5);
              gl_FragColor = vec4(mix(c, vec3(1.0), core * 0.6) * 1.6, core * smoothstep(1.0, 0.7, d) * smoothstep(0.0, 0.5, k.y));
            }
          }`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 30;
  }

  add(kind: Grain, x: number, y: number, vx: number, vy: number, size: number, color: Color, seconds: number): void {
    const i = this.at++ % MAX;
    const geo = this.points.geometry;
    geo.getAttribute('position').setXYZ(i, x, y, 0);
    geo.getAttribute('look').setXYZW(i, color.r, color.g, color.b, 0);
    geo.getAttribute('kind').setXYZ(i, KIND[kind], 1, Math.random());
    this.speed[i * 2] = vx;
    this.speed[i * 2 + 1] = vy;
    this.size[i] = size;
    this.life[i] = this.span[i] = seconds;
  }

  update(dt: number): void {
    const { position, look, kind } = this.points.geometry.attributes as Record<string, BufferAttribute>;
    let any = false;
    for (let i = 0; i < MAX; i++) {
      if (this.span[i] === 0) continue;
      any = true;
      this.life[i] = Math.max(0, this.life[i] - dt);
      const left = this.life[i] / this.span[i];
      const k = kind.getX(i);
      const slow = Math.exp(-dt * DRAG[k]);
      this.speed[i * 2] *= slow;
      this.speed[i * 2 + 1] = this.speed[i * 2 + 1] * slow + PULL[k] * dt;
      position.setXY(i, position.getX(i) + this.speed[i * 2] * dt, position.getY(i) + this.speed[i * 2 + 1] * dt);
      kind.setY(i, left);
      const grown = k === 0 ? 0.3 + 1.1 * Math.sqrt(1 - left) : Math.min(1, (1 - left) * 12);
      look.setW(i, left > 0 ? this.size[i] * grown : 0);
      if (left === 0) this.span[i] = 0;
    }
    if (!any) return;
    position.needsUpdate = look.needsUpdate = kind.needsUpdate = true;
  }
}
