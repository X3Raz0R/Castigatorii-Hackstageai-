/** Mist, bubbles and sparks, from one pool. */
import { BufferAttribute, BufferGeometry, Points, ShaderMaterial } from 'three';
import type { Color } from 'three';

const MAX = 240;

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
    this.points = new Points(
      geo,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { px: { value: 10 } },
        vertexShader: /* glsl */ `attribute vec4 look; uniform float px; varying vec3 c; varying float crisp;
          void main() { c = look.rgb; crisp = step(0.0, look.a); gl_PointSize = abs(look.a) * px; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `varying vec3 c; varying float crisp;
          void main() {
            float d = length(gl_PointCoord - 0.5) * 2.0;
            if (d > 1.0) discard;
            float bubble = smoothstep(1.0, 0.7, d) * (0.35 + 0.65 * smoothstep(0.3, 0.9, d));
            gl_FragColor = vec4(c, mix(0.1 * (1.0 - d), bubble, crisp));
          }`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 8;
  }

  /** Negative size: a soft puff. Positive: a bubble or a spark. */
  add(x: number, y: number, vx: number, vy: number, size: number, color: Color, seconds: number): void {
    const i = this.at++ % MAX;
    this.points.geometry.getAttribute('position').setXYZ(i, x, y, 0.9);
    this.points.geometry.getAttribute('look').setXYZW(i, color.r, color.g, color.b, 0);
    this.speed.set([vx, vy], i * 2);
    this.size[i] = size;
    this.life[i] = this.span[i] = seconds;
  }

  update(dt: number): void {
    const pos = this.points.geometry.getAttribute('position');
    const look = this.points.geometry.getAttribute('look');
    for (let i = 0; i < MAX; i++) {
      if (this.span[i] === 0) continue;
      this.life[i] = Math.max(0, this.life[i] - dt);
      const k = this.life[i] / this.span[i];
      const soft = this.size[i] < 0;
      this.speed[i * 2] *= Math.exp(-dt * (soft ? 1.8 : 0.9));
      this.speed[i * 2 + 1] = this.speed[i * 2 + 1] * Math.exp(-dt * 1.2) + dt * (soft ? 0.05 : 0.25);
      pos.setXY(i, pos.getX(i) + this.speed[i * 2] * dt, pos.getY(i) + this.speed[i * 2 + 1] * dt);
      look.setW(i, this.size[i] * (soft ? (1.6 - k * 0.8) * Math.min(1, k * 2.5) : Math.min(1, k * 4)));
      if (this.life[i] === 0) this.span[i] = 0;
    }
    pos.needsUpdate = true;
    look.needsUpdate = true;
  }
}
