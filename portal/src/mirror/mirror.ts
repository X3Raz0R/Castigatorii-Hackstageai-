/**
 * The portal as a mirror that changes you. One flat picture carries the camera,
 * the new clothes and the new place; heads and products are real 3D in front.
 */
import {
  Color,
  DataTexture,
  DirectionalLight,
  HemisphereLight,
  LinearFilter,
  Mesh,
  PMREMGenerator,
  PerspectiveCamera,
  PlaneGeometry,
  RGBAFormat,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  Texture,
  Vector4,
} from 'three';
import type { Group, WebGLRenderTarget, WebGLRenderer } from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { target } from '../worlds/world.ts';
import type { Eye, World } from '../worlds/world.ts';
import { Camera } from './camera.ts';
import { campaigns, custom, shirtSheet } from './campaigns.ts';
import type { BackKind, Campaign } from './campaigns.ts';
import { Dust } from './dust.ts';
import { MAX_PEOPLE, People } from './people.ts';
import type { Person } from './people.ts';
import { makeHead, makeItem } from './props.ts';
import type { HeadProp } from './props.ts';
import type { Seen } from './types.ts';

const DISTANCE = 7;
const SCAN_S = 1.15;
const LOOKBOOK_S = 5;

const flat = /* glsl */ `varying vec2 vP; void main() { vP = position.xy; gl_Position = vec4(position.xy, 0.9999, 1.0); }`;

const picture = /* glsl */ `
  #define PEOPLE ${MAX_PEOPLE}
  uniform sampler2D frame, mask, shirts, back;
  uniform vec4 bodyA[PEOPLE]; // shoulders' middle, half the shoulder line
  uniform vec4 bodyB[PEOPLE]; // way down to the hips, light of the cloth, strength
  uniform float hasFrame, hasMask, hasShirts, cloth, backOn, dim, scan, look;
  uniform vec3 accent;
  varying vec2 vP;

  vec3 film(vec3 c) { c *= 0.8; return clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0); }
  vec4 softMask(vec2 uv) {
    vec2 e = vec2(1.0 / 300.0, 0.0);
    return texture2D(mask, uv) * 0.36
      + (texture2D(mask, uv + e.xy) + texture2D(mask, uv - e.xy) + texture2D(mask, uv + e.yx) + texture2D(mask, uv - e.yx)) * 0.16;
  }

  void main() {
    vec2 uv = vec2(0.5 - vP.x * 0.5, 0.5 - vP.y * 0.5);
    vec3 real = texture2D(frame, uv).rgb;
    vec3 col = real;
    vec4 m = softMask(uv) * hasMask;
    float person = smoothstep(0.38, 0.62, m.a);

    if (backOn > 0.0) {
      vec3 b = film(texture2D(back, vP * 0.5 + 0.5).rgb);
      // The room's own light leaves an edge; a little of the new place wraps round it.
      float rim = person * (1.0 - smoothstep(0.62, 0.97, m.a));
      col = mix(b, mix(col, b * 1.15, rim * 0.55), person);
    }
    if (dim > 0.0) {
      float g = dot(col, vec3(0.3, 0.59, 0.11));
      vec2 c = vP - vec2(0.0, 0.25);
      vec3 night = mix(vec3(0.012, 0.008, 0.012), accent * 0.5, g * g) + accent * 0.16 * exp(-3.0 * dot(c, c));
      col = mix(col, night, (1.0 - person) * dim);
    }

    if (hasShirts > 0.0) {
      float best = 1e3, light = 0.5, strength = 0.0, column = 0.0;
      vec2 at = vec2(0.0);
      for (int i = 0; i < PEOPLE; i++) {
        vec4 A = bodyA[i], B = bodyB[i];
        float det = A.z * B.y - A.w * B.x;
        if (B.w <= 0.0 || abs(det) < 1e-5) continue;
        vec2 d = vP - A.xy;
        // -1..1 over the shoulders, 0..1 down to the hips
        vec2 q = vec2(d.x * B.y - d.y * B.x, A.z * d.y - A.w * d.x) / det;
        float away = length(vec2(q.x / 1.7, q.y - 0.45));
        if (away < best) { best = away; at = q; light = B.z; strength = B.w; column = float(i); }
      }
      // Sleeves belong to the shirt, trousers do not.
      float there = smoothstep(0.4, 0.62, m.r) * strength * smoothstep(1.75, 1.45, best) * (1.0 - smoothstep(1.02, 1.12, at.y));
      vec2 s = clamp(vec2(at.x / 2.55 + 0.5, (at.y + 0.22) / 1.36), 0.004, 0.996);
      float next = mod(floor(look) + column, 4.0);
      float wipe = fract(look) * 1.35 - 0.1;
      float pick = look > 0.0 && s.y > wipe ? mod(next + 3.0, 4.0) : next;
      vec3 print = texture2D(shirts, vec2((pick + s.x) * 0.25, 1.0 - s.y)).rgb;
      float lum = dot(sqrt(max(real, 0.0)), vec3(0.3, 0.59, 0.11));
      float fold = clamp(1.0 + (lum / max(light, 0.07) - 1.0) * mix(0.55, 1.0, smoothstep(0.08, 0.4, light)), 0.2, 1.9);
      vec3 worn = print * pow(fold, 1.55 * cloth) + pow(max(fold - 1.15, 0.0), 2.0) * 0.28 * cloth;
      if (look > 0.0) worn += accent * exp(-pow((s.y - wipe) * 34.0, 2.0));
      col = mix(col, worn, there);
    }

    // The change runs down the mirror as a line of light.
    float line = 1.06 - scan * 2.14;
    float done = smoothstep(-0.012, 0.012, vP.y - line);
    col = mix(real, col, done);
    if (scan < 1.0) col += (accent * 1.3 + 0.25) * (exp(-abs(vP.y - line) * 46.0) + 0.16 * exp(-max(vP.y - line, 0.0) * 7.0) * done);
    gl_FragColor = vec4(mix(vec3(0.012, 0.009, 0.011), col, hasFrame), 1.0);
  }
`;

/** Covers everything left of the split with the untouched picture. */
const half = /* glsl */ `
  uniform sampler2D frame; uniform float split, hasFrame;
  varying vec2 vP;
  void main() {
    if (vP.x > split + 0.005) discard;
    vec3 c = texture2D(frame, vec2(0.5 - vP.x * 0.5, 0.5 - vP.y * 0.5)).rgb * hasFrame;
    gl_FragColor = vec4(mix(c, vec3(0.94, 0.9, 0.88), smoothstep(split - 0.005, split - 0.003, vP.x)), 1.0);
  }
`;

/** What a sponsor would get in a report. Only numbers: no picture is ever kept. */
export interface Counts {
  people: number;
  /** Seconds in front of the portal, all people together. */
  seconds: number;
  raised: number;
}

export class Mirror implements World {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera((Math.atan(1 / DISTANCE) * 360) / Math.PI, 1, 1, 30);
  readonly toned = false;
  glow: [number, number, number] = [0.3, 0.25, 0.25];
  readonly cam = new Camera();
  /** Left of this the picture stays real, -1..1; null: all changed. */
  split: number | null = null;
  readonly counts = new Map<string, Counts>();
  /** The untouched picture, for the second ring. */
  onFrame: ((frame: ImageBitmap) => void) | null = null;
  trackMs = 0;

  private readonly people = new People();
  private readonly frame = { value: new Texture() as Texture | null };
  private bitmap: ImageBitmap | null = null;
  private lastSeen = 0;
  private readonly mask = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat);
  private readonly wall: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly half: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly heads = new Map<string, HeadProp>();
  private readonly items = new Map<string, Group>();
  private readonly held = new Map<string, number>();
  private readonly dust = new Dust();
  private readonly backs: Partial<Record<BackKind, World>>;
  private backTarget: WebGLRenderTarget | null = null;
  private index = 0;
  private scan = 0;
  private look = 0;
  private t = 0;
  private readonly eye: Eye = { x: 0, y: 0 };

  constructor(backs: Partial<Record<BackKind, World>>) {
    this.backs = backs;
    this.camera.position.z = DISTANCE;
    const tex = this.frame.value!;
    tex.colorSpace = SRGBColorSpace;
    tex.generateMipmaps = false;
    tex.minFilter = LinearFilter;
    tex.flipY = false;
    this.mask.magFilter = this.mask.minFilter = LinearFilter;
    const four = (): Vector4[] => Array.from({ length: MAX_PEOPLE }, () => new Vector4());
    const number = (value: number): { value: number } => ({ value });
    const hasFrame = number(0);
    this.wall = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        vertexShader: flat,
        fragmentShader: picture,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          frame: this.frame,
          mask: { value: this.mask },
          shirts: { value: null },
          back: { value: null },
          bodyA: { value: four() },
          bodyB: { value: four() },
          accent: { value: new Color() },
          hasFrame,
          hasMask: number(0),
          hasShirts: number(0),
          cloth: number(1),
          backOn: number(0),
          dim: number(0),
          scan: number(0),
          look: number(0),
        },
      }),
    );
    this.wall.renderOrder = -10;
    this.half = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({ vertexShader: flat, fragmentShader: half, transparent: true, depthTest: false, depthWrite: false, uniforms: { frame: this.frame, split: number(-2), hasFrame } }),
    );
    this.half.renderOrder = 50;
    for (const m of [this.wall, this.half]) m.frustumCulled = false;
    const sun = new DirectionalLight('#fff1e0', 2.1);
    sun.position.set(-2, 3, 4);
    this.scene.add(this.wall, this.half, this.dust.points, sun, new HemisphereLight('#fff4ea', '#5a3f48', 0.9));
    this.cam.onSeen = (seen) => this.take(seen);
  }

  get campaign(): Campaign {
    return campaigns[this.index];
  }

  /** People in front right now. */
  get present(): number {
    return this.people.list.length;
  }

  get tally(): Counts {
    let c = this.counts.get(this.campaign.id);
    if (!c) this.counts.set(this.campaign.id, (c = { people: 0, seconds: 0, raised: 0 }));
    return c;
  }

  choose(step: number): void {
    this.index = (this.index + step + campaigns.length) % campaigns.length;
    this.scan = 0;
    this.look = 0;
  }

  pick(id: string): void {
    const i = campaigns.findIndex((c) => c.id === id);
    if (i >= 0) this.choose(i - this.index);
  }

  /** The juror's brand changed: its shirt and its can are drawn again. */
  rebrand(): void {
    const own = campaigns.find((c) => c.id === 'brand')!;
    own.title = custom.name || 'Brandul tău';
    own.accent = custom.color;
    shirtSheet(own, true);
    this.held.clear();
  }

  private take(seen: Seen): void {
    const now = performance.now();
    const dt = this.lastSeen ? Math.min(0.2, (now - this.lastSeen) / 1000) : 0.03;
    this.lastSeen = now;
    this.trackMs = seen.ms;
    const tex = this.frame.value!;
    if (this.bitmap && this.bitmap.width !== seen.frame.width) tex.dispose();
    tex.image = seen.frame;
    tex.needsUpdate = true;
    this.bitmap?.close();
    this.bitmap = seen.frame;
    if (seen.mask) {
      if (this.mask.image.width !== seen.maskSize) this.mask.dispose();
      this.mask.image = { data: seen.mask, width: seen.maskSize, height: seen.maskSize };
      this.mask.needsUpdate = true;
    }
    const before = new Set(this.people.list.map((p) => p.id));
    const list = this.people.update(seen.bodies, seen.faces, dt);
    for (const p of list) if (!before.has(p.id)) this.tally.people++;
    this.tally.seconds += list.length * dt;
    this.onFrame?.(seen.frame);
  }

  update(dt: number, t: number, eye: Eye): void {
    this.t = t;
    this.eye.x = eye.x;
    this.eye.y = eye.y;
    this.cam.tick();
    const live = this.lastSeen > 0 && performance.now() - this.lastSeen < 5000;
    const c = this.campaign;
    const u = this.wall.material.uniforms;
    if (live) this.scan = Math.min(1, this.scan + dt / SCAN_S);
    const sheet = shirtSheet(c);
    u.shirts.value = sheet;
    u.hasShirts.value = sheet ? 1 : 0;
    u.hasFrame.value = live ? 1 : 0;
    u.hasMask.value = this.mask.image.width > 1 ? 1 : 0;
    u.cloth.value = c.cloth;
    u.backOn.value = this.backs[c.back] ? 1 : 0;
    u.dim.value = c.back === 'dim' ? 0.94 : 0;
    u.scan.value = this.scan;
    this.half.visible = this.split !== null;
    this.half.material.uniforms.split.value = this.split ?? -2;
    const accent = (u.accent.value as Color).set(c.accent);
    this.glow = [0.12 + accent.r * 0.3, 0.12 + accent.g * 0.3, 0.12 + accent.b * 0.3];
    if (c.lookbook && this.scan >= 1) {
      // Each shirt stays a while, then the next one is drawn down over it.
      this.look += dt / LOOKBOOK_S;
      const whole = Math.floor(this.look);
      u.look.value = 1 + whole + Math.min(0.999, (this.look - whole) * (LOOKBOOK_S / 0.9));
    } else u.look.value = 0;

    const bodyA = u.bodyA.value as Vector4[];
    const bodyB = u.bodyB.value as Vector4[];
    for (const b of bodyB) b.w = 0;
    const line = 1.06 - this.scan * 2.14;
    const used = new Set<object>();
    for (const p of live ? this.people.list : []) {
      bodyA[p.slot].set(...p.top, ...p.side);
      bodyB[p.slot].set(...p.down, p.light, Math.min(1, p.age * 4) * (1 - p.missing / 0.45));
      const head = this.headFor(c, p.slot);
      if (head && p.head.y > line) {
        used.add(head.root);
        const pop = Math.min(1, Math.min(p.age, (p.head.y - line) * 1.2) * 4);
        // What stands nearer is pushed away from the middle: pull it back.
        const k = 1 - 0.3 / DISTANCE;
        head.root.position.set(p.head.x * k, p.head.y * k, 0.3);
        head.root.rotation.set(p.head.pitch * 0.8, p.head.yaw, p.head.roll, 'YXZ');
        head.root.scale.setScalar(Math.max(0.001, p.head.r * head.scale * pop * (1 + Math.sin(pop * Math.PI) * 0.18)));
        head.act(p.head, t);
      }
      if (c.item !== 'none' && this.scan >= 1) for (const i of [0, 1]) this.hold(p, i, c, dt, used);
    }
    for (const h of this.heads.values()) h.root.visible = used.has(h.root);
    for (const [key, item] of this.items) {
      item.visible = used.has(item);
      if (!item.visible) this.held.delete(key);
    }
    this.dust.update(dt);
  }

  private headFor(c: Campaign, slot: number): HeadProp | null {
    if (c.heads === 'none') return null;
    const key = `${c.heads}${slot}`;
    let head = this.heads.get(key);
    if (!head) {
      head = makeHead(c.heads, slot, this.frame)!;
      this.heads.set(key, head);
      this.scene.add(head.root);
    }
    return head;
  }

  /** Raise a hand and the product is in it. */
  private hold(p: Person, side: number, c: Campaign, dt: number, used: Set<object>): void {
    const h = p.hands[side];
    const key = `${c.item}${p.slot}${side}`;
    let age = this.held.get(key);
    if (!h.up && age === undefined) return;
    let item = this.items.get(key);
    if (!item) {
      item = makeItem(c.item)!;
      this.items.set(key, item);
      this.scene.add(item);
    }
    const size0 = Math.hypot(...p.side) * 2 * 0.82;
    const tint = new Color(c.accent);
    const r = (): number => Math.random() - 0.5;
    if (age === undefined) {
      age = 0;
      this.tally.raised++;
      (item.userData.paint as ((own: boolean) => void) | undefined)?.(c.id === 'brand');
      for (let n = 0; n < 34; n++) this.dust.add(h.x, h.y + size0 * 0.2, r() * 2.2, r() * 2.2, 0.5 + Math.random(), tint, 0.5 + Math.random() * 0.5);
    }
    age = h.up ? Math.min(1, age + dt * 2.6) : age - dt * 5;
    if (age <= 0) {
      this.held.delete(key);
      return;
    }
    this.held.set(key, age);
    used.add(item);
    // Grows with a little overshoot.
    const size = size0 * Math.max(0.001, 1 + 2.7 * (age - 1) ** 3 + 1.7 * (age - 1) ** 2);
    const lean = Math.max(-0.45, Math.min(0.45, h.lean * 0.6));
    const z = 0.75;
    const k = 1 - z / DISTANCE;
    const x = h.x + Math.sin(lean) * size * 0.2;
    const y = h.y + size * 0.2;
    item.position.set(x * k, y * k, z);
    item.rotation.set(0.1, Math.sin(this.t * 1.3 + side) * 0.28 + (1 - age) * 5, -lean);
    item.scale.setScalar(size);
    if (!h.up || Math.random() > dt * 38) return;
    const mouth = (item.userData.mouth as number) * size;
    const mx = x + Math.sin(lean) * mouth;
    const my = y + Math.cos(lean) * mouth;
    if (c.item === 'perfume') {
      const way = h.x > p.head.x ? -1 : 1;
      this.dust.add(mx, my, way * (0.35 + Math.random() * 0.5), 0.12 + r() * 0.35, -(9 + Math.random() * 12), tint, 1.6);
      this.dust.add(mx, my, way * (0.3 + Math.random() * 0.7), 0.1 + r() * 0.5, 0.35 + Math.random() * 0.4, new Color('#ffe9c2'), 1.3);
    } else {
      this.dust.add(mx + r() * size * 0.35, my, r() * 0.35, 0.3 + Math.random() * 0.5, 0.5 + Math.random() ** 2 * 1.7, new Color('#ffffff').lerp(tint, Math.random() * 0.7), 1.4);
    }
  }

  prepare(renderer: WebGLRenderer): void {
    if (!this.scene.environment) {
      const maker = new PMREMGenerator(renderer);
      this.scene.environment = maker.fromScene(new RoomEnvironment(), 0.03).texture;
      this.scene.environmentIntensity = 0.55;
      maker.dispose();
    }
    this.dust.points.material.uniforms.px.value = renderer.domElement.height / 150;
    const back = this.backs[this.campaign.back];
    if (!back) return;
    this.backTarget ??= target(1024, 4);
    back.update(0.016, this.t, this.eye);
    back.prepare?.(renderer);
    renderer.setRenderTarget(this.backTarget);
    renderer.render(back.scene, back.camera);
    renderer.setRenderTarget(null);
    this.wall.material.uniforms.back.value = this.backTarget.texture;
  }
}
