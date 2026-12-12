/** Mini golf on a planet you could walk around in a minute. The phone is the club. */
import {
  BackSide,
  BufferAttribute,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import type { GolfPhoneEvent, GolfState, Guest } from '../../../shared/v2.ts';
import { sound } from '../sound.ts';
import { NOISE, painted, seeded } from '../worlds/kit.ts';
import { WindowCamera } from '../worlds/world.ts';
import type { Eye, World } from '../worlds/world.ts';
import { BALL_R, CUP_R, HOLE, LAWN_R, SHOTS, STEP, TEE, assisted, height, launch, lawn, step } from './physics.ts';
import type { Ball } from './physics.ts';

const PLANET_R = 9.5;
/** Drawn larger than it rolls, to be seen from the back row. */
const BALL_SHOWN = BALL_R * 1.8;
/** The point of the course that sits on the planet's top. */
const TOP_Y = 4.4;
const AGAIN_S = 8;
const CLUB_S = 0.13;
/** Someone who walked away must not block the hole. */
const AWAY_S = 60;

const UP = new Vector3(0, 1, 0);

/** Wraps a point of the flat course over the planet. */
function wrap(x: number, y: number, h: number, out = new Vector3()): Vector3 {
  const a = x / PLANET_R;
  const b = (y - TOP_Y) / PLANET_R;
  return out.set(Math.sin(a), Math.cos(a) * Math.cos(b), -Math.cos(a) * Math.sin(b)).multiplyScalar(PLANET_R + h);
}

export interface GolfHost {
  state(s: GolfState): void;
  label(text: string): void;
  celebrate(): void;
}

export class Golf implements World {
  readonly scene = new Scene();
  readonly camera: WindowCamera;
  readonly toned = true;
  /** Plays from the laptop while rehearsing; a phone always goes first. */
  static readonly keyboard: Guest = { id: 'tastatura', name: '', hue: 0 };
  readonly glow: [number, number, number] = [0.95, 0.75, 0.72];

  private readonly host: GolfHost;
  private readonly rig = new Group();
  private readonly ballMesh: Mesh;
  private readonly club = new Group();
  private readonly dots: InstancedMesh;
  private readonly flag: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly confetti: InstancedMesh;
  private readonly bits: { p: Vector3; v: Vector3; spin: Vector3; a: number }[] = [];
  private confettiAge = 99;

  private phase: GolfState['phase'] = 'waiting';
  private player: Guest | null = null;
  private readonly line: Guest[] = [];
  private shot = 1;
  private yaw = 0;
  private shownYaw = 0;
  private ball: Ball = { ...TEE, vx: 0, vy: 0, knocked: false, slow: 0 };
  private swing: { power: number; yaw: number; clock: number; hit: boolean } | null = null;
  private clock = 0;
  private idle = 0;
  private sinking = 0;
  private carry = 0;

  constructor(host: GolfHost) {
    this.host = host;
    const { scene, rig } = this;
    const sun = new DirectionalLight('#ffe6cf', 3.5);
    sun.position.set(-11, 19, 5);
    sun.target.position.set(0, PLANET_R, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 5;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
    scene.add(sun, sun.target, new HemisphereLight('#f3d3cb', '#6a4a48', 1.25));

    this.addSky();
    this.addPlanet();
    this.addLawn();
    this.addProps();
    this.ballMesh = this.addBall();
    this.addClub();
    this.dots = this.addDots();
    this.flag = this.addFlag();
    this.confetti = this.addConfetti();

    rig.position.set(0.2, PLANET_R + 10.6, 11.4);
    rig.rotation.set(-0.805, 0, 0);
    scene.add(rig);
    this.camera = new WindowCamera(rig, 1.8, 5.4, 600);
    this.placeBall(0);
  }

  // ── scenery ──

  private addSky(): void {
    const sky = new Mesh(
      new SphereGeometry(300, 24, 16),
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        vertexShader: /* glsl */ `varying vec3 vD; void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `${NOISE} varying vec3 vD;
          void main() {
            vec3 d = normalize(vD);
            vec3 c = mix(vec3(0.045, 0.018, 0.018), vec3(0.012, 0.009, 0.010), smoothstep(-0.9, 0.1, d.y));
            c += vec3(0.06, 0.026, 0.02) * fbm(d.xy * 3.0 + d.z * 2.0);
            vec2 g = vec2(atan(d.x, -d.z) * 70.0, d.y * 80.0);
            vec2 id = floor(g);
            float s = step(0.93, h21(id)) * (1.0 - smoothstep(0.03, 0.10 + 0.12 * h21(id + 3.0), length(fract(g) - 0.5)));
            c += s * vec3(1.0, 0.9, 0.82) * (0.35 + h21(id + 8.0));
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    );
    sky.renderOrder = -20;
    this.scene.add(sky);
  }

  private addPlanet(): void {
    const rnd = seeded(11);
    const craters = Array.from({ length: 70 }, () => ({
      d: new Vector3(rnd() - 0.5, rnd() - 0.35, rnd() - 0.5).normalize(),
      r: 0.05 + rnd() ** 2 * 0.17,
    })).filter(({ d, r }) => {
      // None under the lawn.
      const x = Math.asin(d.x) * PLANET_R;
      const y = Math.atan2(-d.z, d.y) * PLANET_R + TOP_Y;
      return d.y < 0 || lawn(x, y).d > LAWN_R + 0.35 + r * PLANET_R * 1.3;
    });
    const geo = new IcosahedronGeometry(1, 90);
    const p = geo.getAttribute('position') as BufferAttribute;
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      let h = -0.13 + 0.045 * Math.sin(v.x * 9 + v.z * 7) + 0.035 * Math.sin(v.z * 15 - v.y * 11);
      for (const c of craters) {
        const k = v.distanceTo(c.d) / c.r;
        if (k < 1.5) h += c.r * PLANET_R * (k < 1 ? 0.26 * (k * k - 0.72) : 0.073 * (1 - (k - 1) / 0.5));
      }
      if (v.y > 0) {
        // Sunk under the lawn, or it would show through the bowl of the cup.
        const { d } = lawn(Math.asin(v.x) * PLANET_R, Math.atan2(-v.z, v.y) * PLANET_R + TOP_Y);
        h -= 0.6 * Math.min(1, Math.max(0, (LAWN_R + 0.1 - d) / 0.5));
      }
      v.multiplyScalar(PLANET_R + h);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    const soil = new Mesh(geo, new MeshStandardMaterial({ color: '#b98f8e', roughness: 1 }));
    soil.receiveShadow = true;
    soil.castShadow = true;
    this.scene.add(soil);

    // A neighbour with a ring, far behind the horizon.
    const far = new Group();
    const skin = painted(64, 256, (g) => {
      const tints = ['#e2a678', '#f3d2a8', '#c9744c', '#eabd90', '#d88d60', '#f6dfbd'];
      for (let y = 0; y < 256; y += 1) {
        g.fillStyle = tints[Math.floor(Math.abs(Math.sin(y * 0.055) * 3 + Math.sin(y * 0.17))) % tints.length];
        g.fillRect(0, y, 64, 1);
      }
    });
    far.add(new Mesh(new SphereGeometry(13, 48, 32), new MeshStandardMaterial({ map: skin, roughness: 1 })));
    const ring = new Mesh(new RingGeometry(17, 25, 96), new MeshBasicMaterial({ color: '#9c7c66', side: DoubleSide, transparent: true, opacity: 0.7 }));
    ring.rotation.x = Math.PI / 2;
    far.add(ring);
    far.rotation.set(0.35, 0, 0.42);
    far.position.set(27, -12, -118);
    this.scene.add(far);
  }

  private addLawn(): void {
    const nx = 150;
    const ny = 300;
    const geo = new PlaneGeometry(1, 1, nx, ny);
    const p = geo.getAttribute('position') as BufferAttribute;
    const flat = new Float32Array(p.count * 3);
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      const x = (p.getX(i) + 0.5) * 6.4 - 3.0;
      const y = (p.getY(i) + 0.5) * 14.6 - 2.8;
      const { d } = lawn(x, y);
      const k = (d - LAWN_R - 0.11) / 0.13;
      const kerb = Math.abs(k) < 1 ? 0.15 * Math.sqrt(1 - k * k) : 0;
      const drop = Math.max(0, d - LAWN_R - 0.24) * 2;
      wrap(x, y, height(x, y) * Math.min(1, Math.max(0, (LAWN_R + 0.9 - d) / 0.9)) + kerb - drop, v);
      p.setXYZ(i, v.x, v.y, v.z);
      flat.set([x, y, d], i * 3);
    }
    geo.setAttribute('flat3', new BufferAttribute(flat, 3));
    geo.computeVertexNormals();
    const grass = new MeshStandardMaterial({ roughness: 0.95 });
    grass.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 flat3; varying vec3 vFlat;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlat = flat3;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vFlat;\n${NOISE}`)
        .replace(
          '#include <color_fragment>',
          `{
             float d = vFlat.z;
             if (d > ${(LAWN_R + 0.3).toFixed(2)}) discard;
             float aa = fwidth(d);
             // Mown in bands, so a hill shows in how they bend.
             float band = smoothstep(-0.05, 0.05, sin(vFlat.y * 4.6));
             vec3 g = mix(vec3(0.155, 0.41, 0.315), vec3(0.205, 0.49, 0.375), band);
             g *= 0.90 + 0.2 * vnoise(vFlat.xy * 26.0);
             vec3 stone = vec3(0.86, 0.74, 0.66) * (0.9 + 0.1 * smoothstep(0.0, 0.06, abs(fract((vFlat.y + vFlat.x * 0.6) * 1.5) - 0.5)));
             diffuseColor.rgb = mix(g, stone, smoothstep(-aa, aa, d - ${LAWN_R.toFixed(2)} + 0.01));
           }`,
        );
    };
    const mesh = new Mesh(geo, grass);
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    this.scene.add(mesh);

    const onGround = (m: Mesh, x: number, y: number, h: number): void => {
      wrap(x, y, height(x, y) + h, m.position);
      m.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), m.position.clone().normalize());
      this.scene.add(m);
    };
    onGround(new Mesh(new CircleGeometry(CUP_R, 40), new MeshBasicMaterial({ color: '#120b0c' })), HOLE.x, HOLE.y, 0.012);
    onGround(new Mesh(new RingGeometry(CUP_R, CUP_R + 0.045, 40), new MeshStandardMaterial({ color: '#f7f0f2', roughness: 0.6 })), HOLE.x, HOLE.y, 0.016);
    onGround(new Mesh(new RingGeometry(0.3, 0.34, 40), new MeshStandardMaterial({ color: '#d8efe2', roughness: 1 })), TEE.x, TEE.y, 0.014);
  }

  private addProps(): void {
    const rnd = seeded(5);
    const stone = new MeshStandardMaterial({ color: '#8d6f70', roughness: 1 });
    const geo = new IcosahedronGeometry(1, 2);
    const p = geo.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const k = 1 + 0.16 * Math.sin(p.getX(i) * 4 + p.getY(i) * 3) + 0.1 * Math.sin(p.getZ(i) * 6);
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.78, p.getZ(i) * k);
    }
    geo.computeVertexNormals();
    const rocks = new InstancedMesh(geo, stone, 60);
    const m = new Matrix4();
    const q = new Quaternion();
    for (let i = 0; i < 60; i++) {
      let x = 0;
      let y = 0;
      do {
        x = (rnd() - 0.5) * 18;
        y = rnd() * 20 - 5;
      } while (lawn(x, y).d < LAWN_R + 0.65);
      const s = 0.08 + rnd() ** 3 * 0.55;
      const at = wrap(x, y, s * 0.15 - 0.12);
      q.setFromUnitVectors(UP, at.clone().normalize()).multiply(new Quaternion().setFromAxisAngle(UP, rnd() * 6));
      rocks.setMatrixAt(i, m.compose(at, q, new Vector3(s, s, s)));
    }
    rocks.castShadow = rocks.receiveShadow = true;
    this.scene.add(rocks);

    // A small portal of its own stands by the course.
    const gate = new Group();
    const steel = new MeshStandardMaterial({ color: '#d9cfcd', roughness: 0.5 });
    const ring = new Mesh(new TorusGeometry(0.78, 0.13, 20, 60), steel);
    ring.position.y = 0.92;
    const film = new Mesh(new CircleGeometry(0.72, 40), new MeshBasicMaterial({ color: '#f2b58a', side: DoubleSide }));
    film.position.y = 0.92;
    const foot = new Mesh(new CylinderGeometry(0.42, 0.5, 0.14, 24), steel);
    gate.add(ring, film, foot);
    wrap(-3.25, 8.1, -0.08, gate.position);
    gate.quaternion.setFromUnitVectors(UP, gate.position.clone().normalize()).multiply(new Quaternion().setFromAxisAngle(UP, 0.5));
    gate.traverse((o) => {
      o.castShadow = true;
    });
    this.scene.add(gate);
  }

  private addBall(): Mesh {
    const skin = painted(256, 128, (g) => {
      g.fillStyle = '#fffaf6';
      g.fillRect(0, 0, 256, 128);
      g.fillStyle = '#f08a4b';
      g.fillRect(0, 56, 256, 16);
    });
    const m = new Mesh(new SphereGeometry(BALL_SHOWN, 32, 20), new MeshStandardMaterial({ map: skin, roughness: 0.35 }));
    m.castShadow = true;
    this.scene.add(m);
    return m;
  }

  private addClub(): void {
    const steel = new MeshStandardMaterial({ color: '#e9e2e0', roughness: 0.3, metalness: 0.4 });
    const grip = new MeshStandardMaterial({ color: '#2a2225', roughness: 0.9 });
    const shaft = new Mesh(new CylinderGeometry(0.03, 0.03, 1.7, 12), steel);
    shaft.position.y = -1.0;
    const hand = new Mesh(new CylinderGeometry(0.05, 0.045, 0.55, 12), grip);
    const head = new Mesh(new CylinderGeometry(0.1, 0.1, 0.5, 20), grip);
    head.rotation.z = Math.PI / 2;
    head.position.set(0.1, -1.82, 0);
    const arm = new Group();
    arm.add(shaft, hand, head);
    arm.position.y = 1.98;
    arm.traverse((o) => {
      o.castShadow = true;
    });
    this.club.add(arm);
    this.scene.add(this.club);
  }

  private addDots(): InstancedMesh {
    const dots = new InstancedMesh(new CircleGeometry(0.075, 20), new MeshBasicMaterial({ color: '#fff6ee', transparent: true, opacity: 0.95 }), 12);
    dots.frustumCulled = false;
    this.scene.add(dots);
    return dots;
  }

  private addFlag(): Mesh<PlaneGeometry, ShaderMaterial> {
    const pole = new Mesh(new CylinderGeometry(0.028, 0.034, 2.5, 12), new MeshStandardMaterial({ color: '#fbf6f4', roughness: 0.5 }));
    const post = new Group();
    pole.position.y = 1.25;
    pole.castShadow = true;
    const cloth = new Mesh(
      new PlaneGeometry(0.98, 0.62, 24, 8),
      new ShaderMaterial({
        side: DoubleSide,
        uniforms: { time: { value: 0 }, party: { value: 0 } },
        vertexShader: /* glsl */ `uniform float time, party; varying float vS; varying vec2 vUv;
          void main() {
            vUv = uv; vec3 p = position; float k = uv.x;
            float w = k * 7.0 - time * (5.0 + party * 5.0);
            p.z += sin(w) * 0.085 * k; p.y += cos(w * 0.7) * 0.03 * k;
            vS = cos(w) * k;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: /* glsl */ `varying float vS; varying vec2 vUv;
          void main() {
            if (abs(vUv.y - 0.5) > 0.5 * (1.0 - vUv.x * 0.96)) discard;
            gl_FragColor = vec4(vec3(0.95, 0.17, 0.42) * (0.95 + vS * 0.32), 1.0);
          }`,
      }),
    );
    cloth.position.set(0.5, 2.18, 0);
    post.add(pole, cloth);
    wrap(HOLE.x, HOLE.y, height(HOLE.x, HOLE.y), post.position);
    post.quaternion.setFromUnitVectors(UP, post.position.clone().normalize());
    this.scene.add(post);
    return cloth;
  }

  private addConfetti(): InstancedMesh {
    const n = 90;
    const mesh = new InstancedMesh(new PlaneGeometry(0.17, 0.26), new MeshBasicMaterial({ side: DoubleSide }), n);
    const tints = ['#ffa0d1', '#ffe2b8', '#f7f0f2', '#7fc4a8', '#f08a4b'].map((c) => new Color(c));
    for (let i = 0; i < n; i++) {
      mesh.setColorAt(i, tints[i % tints.length]);
      this.bits.push({ p: new Vector3(), v: new Vector3(), spin: new Vector3(), a: 0 });
    }
    mesh.visible = false;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return mesh;
  }

  // ── the game ──

  get playing(): boolean {
    return this.player !== null;
  }

  /** Tells every phone where the game stands. */
  tell(): void {
    const name = this.player?.name ?? '';
    this.host.state({
      phase: this.phase,
      playerName: name,
      playerId: this.player?.id ?? null,
      shot: this.shot,
      shots: SHOTS,
    });
    const who = name ? `${name}, l` : 'L';
    if (this.phase === 'waiting') this.host.label('Golf');
    else if (this.phase === 'sunk') this.host.label(this.shot === 1 ? 'Din prima!' : `Din ${this.shot} lovituri!`);
    else if (this.phase === 'over') this.host.label('Aproape. Mai încearcă!');
    else this.host.label(`${who}ovitura ${this.shot} din ${SHOTS}`);
  }

  private begin(guest: Guest | null): void {
    this.player = guest;
    this.phase = guest ? 'aim' : 'waiting';
    this.shot = 1;
    this.yaw = 0;
    this.swing = null;
    this.idle = 0;
    this.sinking = 0;
    this.ball = { ...TEE, vx: 0, vy: 0, knocked: false, slow: 0 };
    this.tell();
  }

  /** From a phone, or from the keyboard while rehearsing. */
  phone(guest: Guest, ev: GolfPhoneEvent): void {
    const mine = this.player?.id === guest.id;
    if (ev.e === 'leave') {
      const i = this.line.findIndex((g) => g.id === guest.id);
      if (i >= 0) this.line.splice(i, 1);
      if (mine) this.begin(this.line.shift() ?? null);
      return;
    }
    if (ev.e === 'join') {
      if (!this.player || this.player === Golf.keyboard) this.begin(guest);
      else if (mine && (this.phase === 'sunk' || this.phase === 'over')) {
        // Again, after everyone who waits.
        this.line.push(guest);
        this.begin(this.line.shift()!);
      }
      else if (mine) this.tell();
      else {
        if (!this.line.some((g) => g.id === guest.id)) this.line.push(guest);
        this.tell();
      }
      return;
    }
    if (!this.player || (this.player === Golf.keyboard && !mine)) this.begin(guest);
    if (this.player?.id !== guest.id) return;
    this.idle = 0;
    if (this.phase !== 'aim' || this.swing) return;
    this.yaw = Math.max(-70, Math.min(70, ev.yaw));
    if (ev.e === 'swing') {
      this.swing = { ...assisted(this.ball, this.shot, Math.max(0.04, ev.power), this.yaw), clock: 0, hit: false };
      this.phase = 'rolling';
      this.tell();
    }
  }

  private finish(sunk: boolean): void {
    if (sunk) {
      this.phase = 'sunk';
      this.clock = 0;
      this.sinking = 0.0001;
      sound.cup();
      this.burst();
      this.host.celebrate();
    } else if (this.shot >= SHOTS) {
      this.phase = 'over';
      this.clock = 0;
    } else {
      this.shot++;
      this.phase = 'aim';
      this.yaw = 0;
    }
    this.swing = null;
    this.tell();
  }

  private burst(): void {
    this.confettiAge = 0;
    this.confetti.visible = true;
    const at = wrap(HOLE.x, HOLE.y, 0.5);
    const up = at.clone().normalize();
    for (const b of this.bits) {
      b.p.copy(at);
      b.v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(5).addScaledVector(up, 4.5 + Math.random() * 4);
      b.spin.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      b.a = Math.random() * 6;
    }
  }

  private placeBall(dt: number): void {
    const b = this.ball;
    const at = wrap(b.x, b.y, height(b.x, b.y) + BALL_SHOWN - this.sinking * 0.75);
    const move = at.clone().sub(this.ballMesh.position);
    this.ballMesh.position.copy(at);
    const up = at.clone().normalize();
    const axis = up.clone().cross(move);
    if (dt > 0 && axis.lengthSq() > 1e-9 && move.length() < 1) {
      this.ballMesh.quaternion.premultiply(new Quaternion().setFromAxisAngle(axis.normalize(), move.length() / (BALL_SHOWN)));
    }
  }

  onImpact(): void {
    // A photo landing here is enough of an event; the planet keeps still.
  }

  update(dt: number, t: number, eye: Eye): void {
    this.play(dt);
    this.pose(dt, t, eye);
  }

  /** The rules alone. They go on while another world is on screen, so no phone waits for ever. */
  play(dt: number): void {
    if (this.player) {
      this.idle += dt;
      if (this.phase === 'aim' && this.idle > AWAY_S) this.begin(this.line.shift() ?? null);
    }
    if (this.phase === 'sunk' || this.phase === 'over') {
      this.clock += dt;
      if (this.clock > AGAIN_S) this.begin(this.line.shift() ?? null);
    }
    if (this.swing) {
      this.swing.clock += dt;
      if (!this.swing.hit && this.swing.clock >= CLUB_S) {
        this.swing.hit = true;
        this.ball = launch(this.ball, this.swing.power, this.swing.yaw);
        sound.putt(this.swing.power);
      }
    }
    if (this.phase === 'rolling' && this.swing?.hit) {
      this.carry += dt;
      while (this.carry >= STEP) {
        this.carry -= STEP;
        const r = step(this.ball, STEP);
        if (this.ball.knocked) sound.putt(0.1);
        if (r !== 'rolling') {
          this.carry = 0;
          this.finish(r === 'sunk');
          break;
        }
      }
    }
    if (this.sinking > 0 && this.sinking < 1) {
      this.sinking = Math.min(1, this.sinking + dt * 4);
      this.ball.x += (HOLE.x - this.ball.x) * Math.min(1, dt * 14);
      this.ball.y += (HOLE.y - this.ball.y) * Math.min(1, dt * 14);
    }
  }

  private pose(dt: number, t: number, eye: Eye): void {
    this.ballMesh.visible = this.sinking < 1;
    this.placeBall(dt);

    // ── club and aim ──
    this.shownYaw += (this.yaw - this.shownYaw) * (1 - Math.exp(-dt * 16));
    const heading = Math.atan2(HOLE.x - this.ball.x, HOLE.y - this.ball.y) + (this.shownYaw * Math.PI) / 180;
    const aiming = this.phase === 'aim' || (this.swing !== null && !this.swing.hit);
    const showClub = aiming || (this.swing !== null && this.swing.clock < 0.55);
    this.club.visible = showClub || this.phase === 'waiting';
    if (this.club.visible) {
      const spot = this.swing?.hit ? this.club.position : wrap(this.ball.x - Math.sin(heading) * 0.3, this.ball.y - Math.cos(heading) * 0.3, height(this.ball.x, this.ball.y));
      this.club.position.copy(spot);
      const up = spot.clone().normalize();
      this.club.quaternion.setFromUnitVectors(UP, up).multiply(new Quaternion().setFromAxisAngle(UP, -heading));
      const s = this.swing;
      const back = 0.12 + Math.sin(t * 1.6) * 0.04;
      const arc = s ? (s.clock < CLUB_S ? back + (-back - 0.12) * (s.clock / CLUB_S) ** 2 : -0.12 - 0.95 * (1 - Math.exp(-(s.clock - CLUB_S) * 9))) : back;
      this.club.children[0].rotation.x = -arc;
    }
    const m = new Matrix4();
    const q = new Quaternion();
    const face = new Vector3(0, 0, 1);
    for (let i = 0; i < this.dots.count; i++) {
      const d = 0.5 + i * 0.34 + ((t * 0.5) % 1) * 0.34;
      const x = this.ball.x + Math.sin(heading) * d;
      const y = this.ball.y + Math.cos(heading) * d;
      const on = this.phase === 'aim' && lawn(x, y).d < LAWN_R;
      const at = wrap(x, y, height(x, y) + 0.03);
      const s = on ? Math.min(1, d) * (1 - i / (this.dots.count + 2)) : 0;
      this.dots.setMatrixAt(i, m.compose(at, q.setFromUnitVectors(face, at.clone().normalize()), new Vector3(s, s, s)));
    }
    this.dots.instanceMatrix.needsUpdate = true;

    // ── party ──
    this.flag.material.uniforms.time.value = t;
    this.flag.material.uniforms.party.value = this.phase === 'sunk' ? 1 : 0;
    this.confettiAge += dt;
    this.confetti.visible = this.confettiAge < 4;
    if (this.confetti.visible) {
      this.bits.forEach((b, i) => {
        const up = b.p.clone().normalize();
        b.v.addScaledVector(up, -5.5 * dt).multiplyScalar(Math.exp(-dt * 1.5));
        b.p.addScaledVector(b.v, dt);
        if (b.p.length() < PLANET_R + 0.05) b.p.setLength(PLANET_R + 0.05);
        else b.a += dt * 7;
        const s = Math.min(1, (4 - this.confettiAge) * 1.5);
        this.confetti.setMatrixAt(i, m.compose(b.p, q.setFromAxisAngle(b.spin, b.a), new Vector3(s, s, s)));
      });
      this.confetti.instanceMatrix.needsUpdate = true;
    }

    // ── camera: leans after the ball ──
    const follow = 1 - Math.exp(-dt * 1.6);
    this.rig.position.x += (0.2 + this.ball.x * 0.35 - this.rig.position.x) * follow;
    this.rig.position.z += (11.4 - this.ball.y * 0.16 - this.rig.position.z) * follow;
    this.camera.look(eye.x * 0.7, eye.y * 0.3);
  }
}
