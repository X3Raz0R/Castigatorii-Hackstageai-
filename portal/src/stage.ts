/** The ring, the round screen inside it and everything that flies in front. */
import {
  ACESFilmicToneMapping,
  BufferAttribute,
  BufferGeometry,
  Color,
  LatheGeometry,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderer,
} from 'three';
import type { WebGLRenderTarget } from 'three';
import { NOISE } from './worlds/kit.ts';
import { target } from './worlds/world.ts';
import type { Eye, World } from './worlds/world.ts';

/** Stage units: the round screen has radius 1 and lies at z = 0. */
const OUTER = 1.13;
/** Outer diameter as a share of the window's height. */
const RING_SHARE = 0.955; // the face is closer than the screen, so it looks a little larger than this
/** Room kept beside the ring for the words and the code, in window heights: matters on 4:3 projectors. */
const SIDE = 0.23;
/**
 * With the phone mirrored on the same screen: its column at the left, in window
 * heights (a 360:780 window at 88% plus margins; must follow --col in style.css).
 */
export const PHONE_COLUMN = 0.446;
/** There the ring gives up a little, and its corners hold the words and the code. */
const MIRROR_SHARE = 0.9;
const MIRROR_ROOM = 1.36;
const CAMERA_Z = 3.5;
const IRIS_S = 1.15;
/** How far the viewer has moved sideways, shared with the ring's shader. */
const ringWalk = { value: 0 };

const discShader = /* glsl */ `
  uniform sampler2D tA, tB;
  uniform float reveal, toneA, toneB, flash, time;
  uniform vec4 ripples[3]; // x, y, age, strength
  varying vec2 vP;

  vec3 shade(sampler2D t, float tone, vec2 uv) {
    vec3 c = min(texture2D(t, uv).rgb, 40.0); // an infinite highlight times zero is not a number
    return mix(c, toneMapping(c), tone);
  }
  void main() {
    float r = length(vP);
    if (r > 1.01) discard;
    vec2 push = vec2(0.0);
    float crest = 0.0;
    for (int i = 0; i < 3; i++) {
      vec4 k = ripples[i];
      if (k.w <= 0.0) continue;
      vec2 d = vP - k.xy;
      float l = length(d) + 1e-4;
      float front = k.z * 1.9;
      float band = exp(-pow((l - front) * 5.5, 2.0)) * exp(-k.z * 2.3) * k.w;
      float wave = sin((l - front) * 26.0) * band;
      push += d / l * wave * 0.055;
      crest += wave;
    }
    vec2 uv = (vP + push) * 0.5 + 0.5;
    vec3 col;
    float edge = r - reveal;
    float aa = fwidth(r) * 1.2;
    if (reveal >= 1.1) col = shade(tB, toneB, uv);
    else {
      col = mix(shade(tB, toneB, uv), shade(tA, toneA, uv), smoothstep(-aa, aa, edge));
      col = mix(col, vec3(0.93, 0.87, 0.89), (1.0 - smoothstep(0.0, aa, abs(edge) - 0.004)) * step(0.001, reveal));
    }
    col += crest * 0.07 * vec3(1.0, 0.93, 0.86) + flash * 0.07 * vec3(1.0, 0.94, 0.88) * smoothstep(0.45, 1.0, r);
    // The screen sits behind the rim, so the rim shades it.
    col *= 1.0 - 0.5 * smoothstep(0.93, 1.0, r) * (1.0 - flash * 0.6);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`;

/**
 * The ring is one wide flat face of brushed steel between two polished bevels.
 * Brushing along the circle turns every lamp in the room into a cone of light,
 * so the shader paints those cones straight from the angle.
 */
function makeRing(): Mesh<LatheGeometry, ShaderMaterial> {
  // Radius, depth. From the inner wall, over the face, round the outer edge.
  const profile: [number, number][] = [
    [0.992, 0],
    [0.992, 0.085],
    [1.006, 0.116],
    [1.014, 0.12],
    [OUTER - 0.016, 0.12],
    [OUTER - 0.01, 0.115],
    [OUTER, 0.085],
    [OUTER, -0.2],
  ];
  // Double the points at the corners so the face stays flat and the bevels crisp.
  const pts = profile.flatMap(([r, z], i) => (i === 0 || i === profile.length - 1 ? [new Vector2(r, z)] : [new Vector2(r, z), new Vector2(r + 1e-5, z)]));
  const geo = new LatheGeometry(pts, 256);
  geo.rotateX(Math.PI / 2);
  const steel = new ShaderMaterial({
    side: 2,
    toneMapped: false,
    uniforms: { walk: ringWalk, flash: { value: 0 }, spill: { value: new Color() } },
    vertexShader: /* glsl */ `
      varying vec3 vP; varying vec3 vN;
      void main() { vP = position; vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      ${NOISE}
      uniform float walk, flash; uniform vec3 spill;
      varying vec3 vP; varying vec3 vN;
      const float PI = 3.14159265;
      // A cone of light: where, how wide.
      float cone(float a, float at, float w) { float d = abs(mod(a - at + PI, 2.0 * PI) - PI); return exp(-d * d / (w * w)); }
      vec3 room(float a) {
        vec3 c = vec3(0.060, 0.055, 0.052);
        c += vec3(0.88, 0.60, 0.38) * cone(a, 2.26 + walk * 0.10, 0.17); // the warm lamp, upper left
        c += vec3(0.22, 0.20, 0.19) * cone(a, 2.50 + walk * 0.16, 0.34);
        c += vec3(0.17, 0.16, 0.155) * cone(a, 1.30 + walk * 0.14, 0.26);
        c += vec3(0.62, 0.45, 0.31) * cone(a, 0.42 + walk * 0.12, 0.19); // right
        c += vec3(0.15, 0.14, 0.135) * cone(a, -0.05 + walk * 0.2, 0.22);
        c += vec3(0.50, 0.45, 0.41) * cone(a, -0.80 + walk * 0.12, 0.17); // lower right
        c += vec3(0.34, 0.26, 0.19) * cone(a, -1.55 + walk * 0.16, 0.20);
        c += vec3(0.55, 0.50, 0.46) * cone(a, -2.40 + walk * 0.12, 0.18); // lower left
        c += vec3(0.16, 0.15, 0.145) * cone(a, -3.0 + walk * 0.18, 0.2);
        return c;
      }
      void main() {
        float r = length(vP.xy), a = atan(vP.y, vP.x);
        float nz = abs(vN.z);
        // Scratches: long along the circle, hair thin across it. Two lengths of hair.
        float turn = a * 5.0;
        float hair = vnoise(vec2(r * 1150.0, turn * 3.0)) * 0.6 + vnoise(vec2(r * 520.0 + 40.0, turn * 1.3 + 7.0)) * 0.4;
        float fade = clamp(1.0 - fwidth(r) * 260.0, 0.35, 1.0);
        hair = mix(0.5, hair, fade);
        vec3 col;
        if (nz > 0.93) {
          // Every scratch tips the light a little its own way.
          col = room(a + (hair - 0.5) * 0.34) * (0.78 + 0.44 * hair);
          col *= 0.93 + 0.14 * smoothstep(1.01, 1.11, r);
          col *= 0.94 + 0.12 * vnoise(vec2(a * 9.0, r * 14.0));
        } else if (nz > 0.2) {
          // Bevels are polished: sharper, brighter, turned towards other lamps.
          bool inner = r < 1.06;
          col = room(a + (inner ? 2.9 : 0.35)) * (inner ? 0.9 : 1.5) + (inner ? 0.02 : 0.1);
          if (inner) col += spill * 0.07;
        } else {
          // The inside wall sees only the world behind it.
          col = r < 1.06 ? spill * (0.035 + 0.05 * smoothstep(0.02, 0.1, vP.z)) : vec3(0.03);
        }
        col += flash * vec3(0.42, 0.36, 0.30) * (0.45 + 0.55 * hair) * smoothstep(1.15, 0.98, r);
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  return new Mesh(geo, steel);
}

const SPARKS = 46;

export class Stage {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(40, 1, 0.3, 40);
  /** Half the window's width and height in stage units at z = 0, and how far right of its middle the ring stands. */
  view = { halfW: 2, halfH: 1.4, shiftX: 0 };
  private withPhone = false;
  private withTwin = false;

  private readonly disc: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly ring = makeRing();
  private readonly sparks: Points<BufferGeometry, ShaderMaterial>;
  private readonly sparkVelocity: Vector3[] = [];
  private a: WebGLRenderTarget;
  private b: WebGLRenderTarget;
  private world: World | null = null;
  private leaving: World | null = null;
  private reveal = 9;
  private flash = 0;
  private ripple = 0;
  private sparkAge = 9;
  private t = 0;
  private readonly eye: Eye = { x: 0, y: 0 };

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = true;
    this.scene.background = new Color('#0E0B0C');
    this.a = target(64, 4);
    this.b = target(64, 4);

    this.disc = new Mesh(
      new PlaneGeometry(2.02, 2.02),
      new ShaderMaterial({
        vertexShader: /* glsl */ `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: discShader,
        depthWrite: false,
        uniforms: {
          tA: { value: null },
          tB: { value: null },
          reveal: { value: 9 },
          toneA: { value: 1 },
          toneB: { value: 1 },
          flash: { value: 0 },
          time: { value: 0 },
          ripples: { value: [0, 1, 2].map(() => new Vector4(0, 0, 0, 0)) },
        },
      }),
    );
    this.disc.renderOrder = -10;

    const geo = new BufferGeometry();
    const size = new Float32Array(SPARKS);
    geo.setAttribute('position', new BufferAttribute(new Float32Array(SPARKS * 3), 3));
    for (let i = 0; i < SPARKS; i++) {
      size[i] = 0.5 + Math.random();
      this.sparkVelocity.push(new Vector3());
    }
    geo.setAttribute('size', new BufferAttribute(size, 1));
    this.sparks = new Points(
      geo,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { fade: { value: 0 }, px: { value: 6 } },
        vertexShader: /* glsl */ `attribute float size; uniform float px; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * px * 3.5 / -p.z; gl_Position = projectionMatrix * p; }`,
        fragmentShader: /* glsl */ `uniform float fade; void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(1.0, 0.93, 0.86, fade * smoothstep(0.5, 0.28, d)); }`,
      }),
    );
    this.sparks.frustumCulled = false;
    this.sparks.visible = false;
    this.sparks.renderOrder = 60;

    this.scene.add(this.disc, this.ring, this.sparks);
    this.resize();
    addEventListener('resize', () => this.resize());
  }

  /** The opening on the canvas, in its own pixels. */
  get opening(): { x: number; y: number; r: number } {
    const { width, height } = this.renderer.domElement;
    const r = height / 2 / this.view.halfH;
    return { x: width / 2 + this.view.shiftX * r, y: height / 2, r };
  }

  /** Right edge of the mirrored phone, in stage units from the ring's centre; null without one. */
  get phoneEdge(): number | null {
    return this.withPhone ? this.view.shiftX - this.view.halfW + PHONE_COLUMN * 2 * this.view.halfH : null;
  }

  /** Keeps a column free at the left for the mirrored phone. */
  set phone(on: boolean) {
    this.withPhone = on;
    this.resize();
  }

  /** Makes room at the left for a second, equal ring. */
  set pair(on: boolean) {
    if (on === this.withTwin) return;
    this.withTwin = on;
    this.resize();
  }

  /** Where that second opening goes, in page pixels. */
  get twin(): { left: number; r: number } {
    const r = innerHeight / 2 / this.view.halfH;
    return { left: innerWidth / 2 - this.view.shiftX * r, r };
  }

  get current(): World | null {
    return this.world;
  }

  resize(): void {
    const w = innerWidth;
    const h = innerHeight;
    this.renderer.setSize(w, h, false);
    const share = this.withTwin
      ? Math.min(0.76, (w / h) * 0.46)
      : this.withPhone
      ? Math.max(0.4, Math.min(MIRROR_SHARE, (w / h - PHONE_COLUMN) / MIRROR_ROOM))
      : Math.max(0.5, Math.min(RING_SHARE, w / h - SIDE * 2));
    const halfH = OUTER / share;
    this.view = { halfW: (halfH * w) / h, halfH, shiftX: this.withTwin ? (halfH * w) / h / 2 : this.withPhone ? PHONE_COLUMN * halfH : 0 };
    const px = Math.min(1500, Math.round(((h * share) / OUTER) * this.renderer.getPixelRatio()));
    this.a.setSize(px, px);
    this.b.setSize(px, px);
    this.sparks.material.uniforms.px.value = h * 0.0052 * this.renderer.getPixelRatio();
  }

  /** Draws a world once off screen, so its shaders and textures are ready before it is shown. */
  warm(world: World): void {
    world.update(0, 0, this.eye);
    world.prepare?.(this.renderer);
    this.renderer.setRenderTarget(this.a);
    this.renderer.render(world.scene, world.camera);
    this.renderer.setRenderTarget(null);
  }

  /** Opens `next` as a circle that grows from the middle. */
  show(next: World, instant = false): void {
    if (next === this.world) return;
    this.leaving = instant ? null : this.world;
    this.world = next;
    this.reveal = instant || !this.leaving ? 9 : 0;
  }

  impact(x: number, y: number, strength: number): void {
    if (this.world?.still) {
      // Paper on a wall: the rim answers softly, nothing ripples and nothing splashes.
      this.flash = Math.max(this.flash, 0.22 + strength * 0.2);
      this.world.onImpact?.(strength);
      return;
    }
    this.flash = 0.55 + strength * 0.45;
    const r = (this.disc.material.uniforms.ripples.value as Vector4[])[this.ripple++ % 3];
    r.set(x, y, 0, 0.65 + strength * 0.5);
    const pos = this.sparks.geometry.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < SPARKS; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = 0.5 + Math.random() * (1.1 + strength);
      pos.setXYZ(i, x + Math.cos(a) * 0.35, y + Math.sin(a) * 0.45, 0.05);
      this.sparkVelocity[i].set(Math.cos(a) * v, Math.sin(a) * v + 0.5, 0.4 + Math.random() * 1.2);
    }
    this.sparkAge = 0;
    this.world?.onImpact?.(strength);
  }

  private aim(): void {
    const { halfW, halfH, shiftX } = this.view;
    const ex = this.eye.x * 0.16;
    const ey = this.eye.y * 0.1;
    const k = this.camera.near / CAMERA_Z;
    this.camera.position.set(ex, ey, CAMERA_Z);
    this.camera.projectionMatrix.makePerspective(
      (-halfW - shiftX - ex) * k,
      (halfW - shiftX - ex) * k,
      (halfH - ey) * k,
      (-halfH - ey) * k,
      this.camera.near,
      this.camera.far,
    );
    this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
  }

  render(dt: number): void {
    this.t += dt;
    const t = this.t;
    // A slow figure of eight, so a still crowd sees depth.
    this.eye.x = Math.sin(t * 0.23) * 0.8 + Math.sin(t * 0.11 + 1) * 0.2;
    this.eye.y = Math.sin(t * 0.31 + 0.6) * 0.8;
    ringWalk.value = this.eye.x;
    this.aim();

    const u = this.disc.material.uniforms;
    if (this.reveal < 1.1) {
      this.reveal = Math.min(1.1, this.reveal + dt / IRIS_S);
      const p = this.reveal / 1.1;
      u.reveal.value = 1.1 * (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
      if (this.reveal >= 1.1) this.leaving = null;
    } else u.reveal.value = 9;

    for (const [world, rt, slot] of [
      [this.leaving, this.a, 'A'],
      [this.world, this.b, 'B'],
    ] as const) {
      if (!world) continue;
      world.update(dt, t, this.eye);
      world.prepare?.(this.renderer);
      this.renderer.setRenderTarget(rt);
      this.renderer.render(world.scene, world.camera);
      u[`t${slot}`].value = rt.texture;
      u[`tone${slot}`].value = world.toned ? 1 : 0;
    }
    this.renderer.setRenderTarget(null);

    this.flash *= Math.exp(-dt * 5.5);
    u.flash.value = this.flash;
    u.time.value = t;
    for (const r of u.ripples.value as Vector4[]) {
      r.z += dt;
      if (r.z > 2) r.w = 0;
    }
    this.ring.material.uniforms.flash.value = this.flash;
    if (this.world) (this.ring.material.uniforms.spill.value as Color).setRGB(...this.world.glow);

    this.sparkAge += dt;
    this.sparks.visible = this.sparkAge < 0.9;
    if (this.sparks.visible) {
      const pos = this.sparks.geometry.getAttribute('position') as BufferAttribute;
      this.sparkVelocity.forEach((v, i) => {
        v.multiplyScalar(Math.exp(-dt * 2.2));
        v.y -= dt * 1.6;
        pos.setXYZ(i, pos.getX(i) + v.x * dt, pos.getY(i) + v.y * dt, pos.getZ(i) + v.z * dt);
      });
      pos.needsUpdate = true;
      this.sparks.material.uniforms.fade.value = 0.9 * (1 - this.sparkAge / 0.9) ** 2;
    }
    this.renderer.render(this.scene, this.camera);
  }
}
