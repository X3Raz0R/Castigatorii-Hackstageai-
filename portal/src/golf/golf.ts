/** Mini golf over three holes of a planet you could walk around in a minute. The phone is the club. */
import {
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { GolfPhoneEvent, GolfState, Guest } from '../../../shared/v2.ts';
import { sound } from '../sound.ts';
import { painted } from '../worlds/kit.ts';
import type { Eye, World } from '../worlds/world.ts';
import { loadBest, saveBest } from './best.ts';
import type { Best } from './best.ts';
import { Course, PLANET_R, THIRD, UP, makeNeighbour, makeSky, wrap } from './course.ts';
import { HOLES, LAWN_R, PAR, TEE } from './holes.ts';
import type { Hole } from './holes.ts';
import { Hud } from './hud.ts';
import { BALL_R, LONGEST, STEP, assisted, clearOfMoon, height, launch, lawn, resting, step, toCup } from './physics.ts';
import type { Ball, Rest } from './physics.ts';
import { tones } from './tones.ts';

/** Drawn larger than it rolls, to be seen from the back row. */
const BALL_SHOWN = BALL_R * 1.75;
const CLUB_S = 0.13;
/** Someone who walked away must not block the course; with people waiting even less. */
const AWAY_S = 60;
const AWAY_BUSY_S = 30;
/** The planet turns to the next hole. */
const TRAVEL_S = 2;
/** The word about a finished hole stays this long, and the total at the end. */
const NEXT_S = 4.2;
const TOTAL_AFTER_S = 2.8;
const AGAIN_S = 12;
const TRAIL = 46;

const metres = (m: number): string => `${m.toFixed(1).replace('.', ',')} m`;
/** Long names do not fit beside the ring. */
const short = (g: Guest): string => g.name.trim().split(/\s+/)[0].slice(0, 12);
const strokes = (n: number): string => (n === 1 ? 'O lovitură' : `${n} lovituri`);
const ease = (k: number): number => k * k * (3 - 2 * k);

export interface GolfHost {
  state(s: GolfState): void;
  label(text: string): void;
  celebrate(): void;
}

export class Golf implements World {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(40, 1, 0.3, 600);
  readonly toned = true;
  /** Plays from the laptop while rehearsing; a phone always goes first. */
  static readonly keyboard: Guest = { id: 'tastatura', name: '', hue: 0 };
  readonly glow: [number, number, number] = [0.8, 0.75, 0.62];

  private readonly host: GolfHost;
  private readonly hud = new Hud();
  private readonly course = new Course();
  private readonly ballMesh: Mesh;
  private readonly club = new Group();
  private readonly dots: InstancedMesh;
  private readonly trail: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly track: Vector3[] = [];
  private readonly confetti: InstancedMesh;
  private readonly bits: { p: Vector3; v: Vector3; spin: Vector3; a: number }[] = [];
  private confettiAge = 99;

  // ── the game ──
  private phase: GolfState['phase'] = 'waiting';
  private player: Guest | null = null;
  private readonly line: Guest[] = [];
  private index = 0;
  private scores: number[] = [];
  private shot = 1;
  private yaw = 0;
  private shownYaw = 0;
  private ball: Ball = resting(TEE);
  /** Where the ball was hit from: the crater gives it back here. */
  private from = { ...TEE };
  private swing: { power: number; yaw: number; felt: number; clock: number; hit: boolean } | null = null;
  /** Game clock, seconds: the moon runs on it. */
  private time = 0;
  private clock = 0;
  private idle = 0;
  /** 0..1: the ball goes down, into the cup or the crater. */
  private sinking = 0;
  private lost = false;
  private carry = 0;
  private travel = 1;
  /** A swing made while the planet still turned: played on arrival, never lost. */
  private early: GolfPhoneEvent | null = null;
  private turnFrom = 0;
  private turnTo = 0;
  private best: Best[] = loadBest();
  private mine: Best | undefined;
  private totalShown = false;
  /** Seconds a word about the last stroke still stays. */
  private wordLeft = 0;

  // ── the camera ──
  private head = 0;
  private readonly focus = { x: 0, y: 0 };
  private readonly eyeAt = new Vector3();
  private readonly lookAt = new Vector3();
  private fov = 40;
  private ready = false;
  private shownAt = 0;

  constructor(host: GolfHost) {
    this.host = host;
    const { scene } = this;
    const sun = new DirectionalLight('#ffe2c2', 3.6);
    sun.position.set(-13, PLANET_R + 11, 3);
    sun.target.position.set(0, PLANET_R - 1, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 4;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.03;
    Object.assign(sun.shadow.camera, { left: -8.5, right: 8.5, top: 7.5, bottom: -7.5, near: 1, far: 34 });
    const sky = makeSky();
    const neighbour = makeNeighbour();
    neighbour.position.set(30, -14, -112);
    scene.add(sun, sun.target, new HemisphereLight('#ffd9d6', '#5a3a4a', 1.15), sky, neighbour, this.course.planet);

    this.ballMesh = this.addBall();
    this.addClub();
    this.dots = this.addDots();
    this.trail = this.addTrail();
    this.confetti = this.addConfetti();
    this.placeBall(0);
    this.refreshPanel();

    // Nobody tells a world that it left the ring: it notices that it is not drawn any more.
    setInterval(() => {
      if (performance.now() - this.shownAt < 500) return;
      this.hud.show(false);
      tones.roll(0);
    }, 250);
  }

  private get hole(): Hole {
    return HOLES[this.index];
  }

  private get last(): boolean {
    return this.index === HOLES.length - 1;
  }

  // ── things that move ──

  private addBall(): Mesh {
    const skin = painted(256, 128, (g) => {
      g.fillStyle = '#fffaf6';
      g.fillRect(0, 0, 256, 128);
      g.fillStyle = '#ff7a3d';
      g.fillRect(0, 54, 256, 20);
    });
    const m = new Mesh(new SphereGeometry(BALL_SHOWN, 32, 20), new MeshStandardMaterial({ map: skin, roughness: 0.3, emissive: '#ffffff', emissiveMap: skin, emissiveIntensity: 0.14 }));
    m.castShadow = true;
    this.scene.add(m);
    return m;
  }

  private addClub(): void {
    const steel = new MeshStandardMaterial({ color: '#efe8e6', roughness: 0.3, metalness: 0.3 });
    const grip = new MeshStandardMaterial({ color: '#ff8fc0', roughness: 0.6 });
    const shaft = new Mesh(new CylinderGeometry(0.035, 0.035, 1.7, 12), steel);
    shaft.position.y = -1.0;
    const hand = new Mesh(new CylinderGeometry(0.06, 0.05, 0.55, 12), grip);
    const head = new Mesh(new CylinderGeometry(0.11, 0.11, 0.56, 20), steel);
    head.rotation.z = Math.PI / 2;
    head.position.set(0.1, -1.82, 0);
    const arm = new Group();
    arm.add(shaft, hand, head);
    arm.position.y = 1.98;
    arm.traverse((o) => {
      o.castShadow = true;
    });
    // Leans to the left, as if someone stood there, and leaves the ball in sight.
    const lean = new Group();
    lean.rotation.z = 0.62;
    lean.add(arm);
    this.club.add(lean);
    this.scene.add(this.club);
  }

  private addDots(): InstancedMesh {
    const dots = new InstancedMesh(new CircleGeometry(0.12, 24), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.96, toneMapped: false }), 14);
    dots.frustumCulled = false;
    this.scene.add(dots);
    return dots;
  }

  private addTrail(): Mesh<BufferGeometry, ShaderMaterial> {
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(TRAIL * 6), 3));
    geo.setAttribute('k', new BufferAttribute(new Float32Array(Array.from({ length: TRAIL * 2 }, (_, i) => 1 - Math.floor(i / 2) / (TRAIL - 1))), 1));
    const order: number[] = [];
    for (let i = 0; i + 1 < TRAIL; i++) order.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    geo.setIndex(order);
    const mesh = new Mesh(
      geo,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        vertexShader: /* glsl */ `attribute float k; varying float vK; void main() { vK = k; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `varying float vK; void main() { gl_FragColor = vec4(1.0, 0.82, 0.72, vK * vK * 0.75); }`,
      }),
    );
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return mesh;
  }

  private addConfetti(): InstancedMesh {
    const n = 170;
    const mesh = new InstancedMesh(new PlaneGeometry(0.1, 0.16), new MeshBasicMaterial({ side: DoubleSide, toneMapped: false }), n);
    const tints = ['#ff9ecb', '#ffe2b8', '#ffffff', '#7fe0a8', '#ff8a4b'].map((c) => new Color(c));
    for (let i = 0; i < n; i++) {
      mesh.setColorAt(i, tints[i % tints.length]);
      this.bits.push({ p: new Vector3(), v: new Vector3(), spin: new Vector3(), a: 0 });
    }
    mesh.visible = false;
    mesh.frustumCulled = false;
    this.scene.add(mesh);
    return mesh;
  }

  // ── the rules ──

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
      shots: this.hole.shots,
    });
    const at = `aura ${this.index + 1} din ${HOLES.length}`;
    this.host.label(this.phase === 'waiting' ? 'Golf' : this.player && name ? `${short(this.player)}, g${at}` : `G${at}`);
    this.refreshPanel();
  }

  private refreshPanel(): void {
    if (!this.player || this.totalShown) this.hud.best(this.best, this.mine);
    else this.hud.card(short(this.player), this.scores, this.index, this.line[0] && short(this.line[0]));
  }

  /** The planet always turns forwards, so the walk round it goes on. */
  private goTo(index: number): void {
    if (index !== this.index) {
      this.turnFrom = this.turnTo;
      this.turnTo += ((index - this.index + HOLES.length) % HOLES.length) * THIRD;
      this.travel = 0;
    }
    this.index = index;
    this.early = null;
    this.shot = 1;
    this.yaw = 0;
    this.swing = null;
    this.idle = 0;
    this.clock = 0;
    this.sinking = 0;
    this.lost = false;
    this.ball = resting(TEE);
    this.from = { ...TEE };
    this.track.length = 0;
    tones.roll(0); // whoever left may have left a rolling ball
    this.confettiAge = 99;
    this.say('');
  }

  private begin(guest: Guest | null): void {
    this.player = guest;
    this.phase = guest ? 'aim' : 'waiting';
    this.scores = [];
    this.mine = undefined;
    this.totalShown = false;
    this.best = loadBest();
    this.goTo(0);
    this.tell();
  }

  private next(): void {
    if (this.last) return this.begin(this.line.shift() ?? null);
    this.goTo(this.index + 1);
    this.phase = 'aim';
    this.tell();
  }

  private say(title: string, line = '', kind: 'win' | 'plain' = 'plain', seconds = 1e9): void {
    this.hud.big(title, line, kind);
    this.wordLeft = title ? seconds : 0;
  }

  /** From a phone, or from the keyboard while rehearsing. */
  phone(guest: Guest, ev: GolfPhoneEvent): void {
    const mine = this.player?.id === guest.id;
    if (ev.e === 'leave') {
      const i = this.line.findIndex((g) => g.id === guest.id);
      if (i >= 0) this.line.splice(i, 1);
      // A finished game keeps its total on the ring; next() hands the course on by itself.
      if (mine && this.last && (this.phase === 'sunk' || this.phase === 'over')) return;
      if (mine) this.begin(this.line.shift() ?? null);
      else this.refreshPanel();
      return;
    }
    if (ev.e === 'join') {
      if (!this.player || this.player === Golf.keyboard) this.begin(guest);
      else if (mine && (this.phase === 'sunk' || this.phase === 'over')) {
        // On to the next hole at once; after the last one, again, behind everyone who waits.
        if (this.last) this.line.push(guest);
        this.next();
      } else {
        if (!mine && !this.line.some((g) => g.id === guest.id)) this.line.push(guest);
        this.tell();
      }
      return;
    }
    if (!this.player || (this.player === Golf.keyboard && !mine)) this.begin(guest);
    if (this.player?.id !== guest.id) return;
    this.idle = 0;
    if (this.phase !== 'aim' || this.swing) return;
    if (this.travel < 1 && ev.e === 'swing') {
      this.early = ev;
      return;
    }
    this.yaw = Math.max(-70, Math.min(70, ev.yaw));
    if (ev.e === 'swing') {
      this.strike(Math.min(1, Math.max(0.04, ev.power)), this.yaw, this.shot);
      this.phase = 'rolling';
      this.tell();
    }
  }

  private strike(power: number, yaw: number, kindness: number): void {
    this.from = { x: this.ball.x, y: this.ball.y };
    this.swing = { ...assisted(this.hole, this.ball, kindness, power, yaw, this.time + CLUB_S), felt: power, clock: 0, hit: false };
    this.carry = 0;
    this.say('');
  }

  private finish(rest: Rest): void {
    const { hole } = this;
    const felt = this.swing;
    this.swing = null;
    this.clock = 0;
    tones.roll(0);
    if (!this.player) {
      // The demo ball: a putt or three, then the next hole.
      this.shot++;
      if (rest === 'sunk') this.sinking = 0.0001;
      return;
    }
    if (rest === 'sunk') {
      this.phase = 'sunk';
      this.sinking = 0.0001;
      this.scores[this.index] = this.shot;
      sound.cup();
      this.burst();
      this.host.celebrate();
      const over = this.shot - hole.par;
      const title = this.shot === 1 ? 'Din prima!' : over < 0 ? 'Sub par!' : over === 0 ? 'Par!' : 'În gaură!';
      this.say(title, `${strokes(this.shot)}, par ${hole.par}`, 'win');
    } else if (this.shot >= hole.shots) {
      this.phase = 'over';
      this.scores[this.index] = hole.shots + 1;
      tones.miss();
      this.say('Aproape', this.last ? 'Gata jocul' : 'Mergem la gaura următoare');
    } else {
      const left = toCup(hole, clearOfMoon(hole, this.ball));
      const way = Math.hypot(this.ball.x - this.from.x, this.ball.y - this.from.y);
      const tooFar = felt !== null && rest === 'stopped' && this.ball.y > hole.cup.y + 0.2;
      this.shot++;
      this.phase = 'aim';
      this.yaw = 0;
      this.idle = 0;
      if (rest === 'lost') this.say('În crater!', 'Mingea se întoarce. Ocolește-l', 'plain', 2.6);
      else this.say(left < 1 ? 'La un pas!' : tooFar ? 'Prea tare' : way < 2 ? 'Mai tare!' : 'Mai e puțin', `${metres(left)} până la steag`, 'plain', 2.2);
    }
    if (this.last && this.phase !== 'aim') this.record();
    this.tell();
  }

  private get total(): number {
    return this.scores.reduce((s, n) => s + n, 0);
  }

  private record(): void {
    const { player } = this;
    // Rehearsals from the keyboard are nobody's score.
    if (!player || player === Golf.keyboard || this.scores.length < HOLES.length) return;
    this.mine = { id: player.id, name: short(player) || 'Cineva', total: this.total, at: Date.now() };
    this.best = saveBest(this.mine);
  }

  private showTotal(): void {
    this.totalShown = true;
    const over = this.total - PAR;
    const place = this.mine ? this.best.findIndex((b) => b.id === this.mine!.id && b.at === this.mine!.at) + 1 : 0;
    const par = over === 0 ? 'La par' : over < 0 ? `Cu ${-over} sub par` : `Cu ${over} peste par`;
    tones.final();
    if (place > 0 || over <= 0) this.burst();
    this.say(place === 1 ? 'Locul 1 azi!' : `Total ${this.total}`, place === 1 ? `Total ${this.total}. ${par}` : place > 0 ? `${par}. Locul ${place} azi` : par, 'win');
    this.refreshPanel();
  }

  private burst(): void {
    this.confettiAge = 0;
    const { cup } = this.hole;
    const at = wrap(cup.x, cup.y, 0.4);
    const up = at.clone().normalize();
    for (const b of this.bits) {
      b.p.copy(at);
      b.v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(4.4).addScaledVector(up, 3 + Math.random() * 4.5);
      b.spin.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      b.a = Math.random() * 6;
    }
  }

  onImpact(): void {
    // A photo landing here is enough of an event; the planet keeps still.
  }

  update(dt: number, t: number, eye: Eye): void {
    this.play(dt);
    this.pose(dt, t, eye);
    if (dt === 0) return; // only warming up
    this.shownAt = performance.now();
    this.hud.show(true);
    this.words(dt);
  }

  /** The rules alone. They go on while another world is on screen, so no phone waits for ever. */
  play(dt: number): void {
    this.time += dt;
    this.travel = Math.min(1, this.travel + dt / TRAVEL_S);
    if (this.early && this.player && this.travel === 1) {
      const swing = this.early;
      this.early = null;
      this.phone(this.player, swing);
    }
    if (this.player) {
      this.idle += dt;
      if (this.phase === 'aim' && this.idle > (this.line.length ? AWAY_BUSY_S : AWAY_S)) this.begin(this.line.shift() ?? null);
    }
    if (this.phase === 'sunk' || this.phase === 'over') {
      this.clock += dt;
      if (this.last && !this.totalShown && this.clock > TOTAL_AFTER_S) this.showTotal();
      if (this.clock > (this.last ? AGAIN_S : NEXT_S)) this.next();
    }
    if (this.phase === 'waiting' && !this.swing && this.travel === 1) this.demo(dt);
    if (this.swing) this.roll(dt, this.swing);
    else if (this.sinking === 0) {
      const to = clearOfMoon(this.hole, this.ball);
      const k = 1 - Math.exp(-dt * 8);
      this.ball.x += (to.x - this.ball.x) * k;
      this.ball.y += (to.y - this.ball.y) * k;
    }
    if (this.sinking > 0 && this.sinking < 1) {
      this.sinking = Math.min(1, this.sinking + dt * (this.lost ? 1.4 : 4));
      const to = this.lost ? this.hole.crater! : this.hole.cup;
      const k = Math.min(1, dt * (this.lost ? 5 : 14));
      this.ball.x += (to.x - this.ball.x) * k;
      this.ball.y += (to.y - this.ball.y) * k;
      if (this.sinking === 1 && this.lost) {
        this.sinking = 0;
        this.lost = false;
        this.ball = resting(this.from);
        this.track.length = 0;
        this.finish('lost');
      }
    }
  }

  /** Nobody plays: a ball rolls now and then, and the planet walks from hole to hole. */
  private demo(dt: number): void {
    this.clock += dt;
    if (this.clock < 3.2) return;
    if (this.sinking === 1 || this.shot > 3) this.goTo((this.index + 1) % HOLES.length);
    else if (this.sinking === 0) {
      const far = toCup(this.hole, this.ball);
      this.strike(Math.min(0.9, 0.1 + far / 16), (this.index === 1 && this.shot === 1 ? 14 : 0) + (Math.random() - 0.5) * 8, 4);
    }
  }

  private roll(dt: number, swing: NonNullable<Golf['swing']>): void {
    const quiet = !this.player;
    swing.clock += dt;
    if (!swing.hit) {
      if (swing.clock < CLUB_S) return;
      swing.hit = true;
      this.ball = launch(this.hole, this.ball, swing.power, swing.yaw, this.time);
      this.track.length = 0;
      if (!quiet) sound.putt(swing.felt);
    }
    if (this.lost) return;
    this.carry += dt;
    while (this.carry >= STEP) {
      this.carry -= STEP;
      let r = step(this.hole, this.ball, STEP);
      const { knock } = this.ball;
      if (knock) {
        if (knock.by === 'stone') {
          const near = this.hole.bumpers.map((b) => Math.hypot(b.x - this.ball.x, b.y - this.ball.y));
          this.course.parts[this.index].stones[near.indexOf(Math.min(...near))].scale.setScalar(1.35);
        }
        if (!quiet) {
          if (knock.by === 'kerb') sound.putt(0.1);
          else tones.boing(knock.v);
        }
      }
      if (swing.clock > LONGEST && r === 'rolling') r = 'stopped';
      if (r === 'rolling') continue;
      this.carry = 0;
      if (r === 'lost') {
        this.lost = true;
        this.sinking = 0.0001;
        tones.roll(0);
        if (!quiet) tones.fall();
      } else this.finish(r);
      return;
    }
    if (!quiet) tones.roll(Math.hypot(this.ball.vx, this.ball.vy));
  }

  // ── what is seen ──

  private words(dt: number): void {
    const { hole, hud } = this;
    if (this.wordLeft > 0) {
      this.wordLeft -= dt;
      if (this.wordLeft <= 0) this.say('');
    }
    hud.power(this.swing && this.player ? this.swing.felt : null);
    const far = metres(toCup(hole, this.ball));
    if (this.phase === 'waiting') return hud.caption('Scanează și joacă', 'Telefonul tău e crosa');
    if (this.phase === 'aim') {
      const name = this.player && short(this.player);
      const title = this.shot > 1 ? `Lovitura ${this.shot} din ${hole.shots}` : this.index === 0 && name ? `${name}, lovește!` : `Gaura ${this.index + 1}: ${hole.name}`;
      return hud.caption(title, `Par ${hole.par}, ${far} până la steag`, this.shot - 1, hole.shots);
    }
    if (this.phase === 'rolling') return hud.caption(this.swing && this.swing.felt > 0.75 ? 'Tare!' : this.swing && this.swing.felt < 0.25 ? 'Ușor' : 'Se duce', `${far} până la steag`, this.shot, hole.shots);
    const sofar = this.total - HOLES.slice(0, this.scores.length).reduce((s, h) => s + h.par, 0);
    hud.caption(`Total ${this.total}`, sofar === 0 ? 'La par până acum' : sofar < 0 ? `${-sofar} sub par` : `${sofar} peste par`, 0, 0);
  }

  private placeBall(dt: number): void {
    const b = this.ball;
    const down = this.sinking * (this.lost ? 1 : 0.75);
    const at = wrap(b.x, b.y, height(this.hole, b.x, b.y) + BALL_SHOWN - down);
    const move = at.clone().sub(this.ballMesh.position);
    this.ballMesh.position.copy(at);
    const axis = at.clone().normalize().cross(move);
    if (dt > 0 && axis.lengthSq() > 1e-9 && move.length() < 1) {
      this.ballMesh.quaternion.premultiply(new Quaternion().setFromAxisAngle(axis.normalize(), move.length() / BALL_SHOWN));
    }
    if (this.swing?.hit && dt > 0) {
      this.track.unshift(wrap(b.x, b.y, height(this.hole, b.x, b.y) + 0.05));
      this.track.length = Math.min(this.track.length, TRAIL);
    } else this.track.length = Math.max(0, this.track.length - 2);
  }

  private drawTrail(): void {
    const { track, trail } = this;
    trail.visible = track.length > 2;
    if (!trail.visible) return;
    const p = trail.geometry.getAttribute('position') as BufferAttribute;
    const side = new Vector3();
    for (let i = 0; i < TRAIL; i++) {
      const j = Math.min(i, track.length - 1);
      const at = track[j];
      const a = track[Math.max(0, j - 1)];
      const b = track[Math.min(track.length - 1, j + 1)];
      side.subVectors(a, b).cross(at).normalize().multiplyScalar(BALL_SHOWN * 0.75 * (1 - i / TRAIL));
      p.setXYZ(i * 2, at.x + side.x, at.y + side.y, at.z + side.z);
      p.setXYZ(i * 2 + 1, at.x - side.x, at.y - side.y, at.z - side.z);
    }
    p.needsUpdate = true;
  }

  private pose(dt: number, t: number, eye: Eye): void {
    const { hole, ball } = this;
    const turning = this.travel < 1;
    this.course.planet.rotation.x = this.turnFrom + (this.turnTo - this.turnFrom) * ease(this.travel);
    this.course.move(this.index, t, this.time, dt, this.phase === 'sunk');
    this.ballMesh.visible = this.sinking < 1 && this.travel > 0.8;
    this.placeBall(dt);
    this.drawTrail();

    // ── club and aim ──
    this.shownYaw += (this.yaw - this.shownYaw) * (1 - Math.exp(-dt * 16));
    const straight = Math.atan2(hole.cup.x - ball.x, hole.cup.y - ball.y);
    const heading = straight + (this.shownYaw * Math.PI) / 180;
    const { swing } = this;
    const ready = this.phase === 'aim' || (this.phase === 'waiting' && !swing && this.sinking === 0);
    this.club.visible = !turning && (ready || (swing !== null && swing.clock < 0.55));
    if (this.club.visible) {
      if (!swing?.hit) {
        wrap(ball.x - Math.sin(heading) * 0.36, ball.y - Math.cos(heading) * 0.36, height(hole, ball.x, ball.y), this.club.position);
        this.club.quaternion.setFromUnitVectors(UP, this.club.position.clone().normalize()).multiply(new Quaternion().setFromAxisAngle(UP, -heading));
      }
      const back = 0.12 + Math.sin(t * 1.6) * 0.04;
      const wide = 0.3 + (swing?.felt ?? 0) * 0.9;
      const arc = swing ? (swing.clock < CLUB_S ? back + (-back - 0.12) * (swing.clock / CLUB_S) ** 2 : -0.12 - wide * (1 - Math.exp(-(swing.clock - CLUB_S) * 9))) : back;
      this.club.children[0].children[0].rotation.x = -arc;
    }
    const m = new Matrix4();
    const q = new Quaternion();
    const face = new Vector3(0, 0, 1);
    this.dots.visible = this.phase === 'aim' && !turning;
    if (this.dots.visible) {
      for (let i = 0; i < this.dots.count; i++) {
        const d = 0.6 + (i + ((t * 0.9) % 1)) * 0.42;
        const x = ball.x + Math.sin(heading) * d;
        const y = ball.y + Math.cos(heading) * d;
        const at = wrap(x, y, height(hole, x, y) + 0.035);
        const s = lawn(hole, x, y).d < LAWN_R ? Math.min(1, (d - 0.4) * 2) * (1.1 - d / 7.5) : 0;
        this.dots.setMatrixAt(i, m.compose(at, q.setFromUnitVectors(face, at.clone().normalize()), new Vector3(s, s, s)));
      }
      this.dots.instanceMatrix.needsUpdate = true;
    }

    // ── party ──
    this.confettiAge += dt;
    this.confetti.visible = this.confettiAge < 4.5;
    if (this.confetti.visible) {
      this.bits.forEach((b, i) => {
        const up = b.p.clone().normalize();
        b.v.addScaledVector(up, -4.6 * dt).multiplyScalar(Math.exp(-dt * 1.4));
        b.p.addScaledVector(b.v, dt);
        if (b.p.length() < PLANET_R + 0.05) b.p.setLength(PLANET_R + 0.05);
        else b.a += dt * 7;
        const s = Math.min(1, (4.5 - this.confettiAge) * 1.5);
        this.confetti.setMatrixAt(i, m.compose(b.p, q.setFromAxisAngle(b.spin, b.a), new Vector3(s, s, s)));
      });
      this.confetti.instanceMatrix.needsUpdate = true;
    }

    this.film(dt, t, eye, straight);
  }

  /** Stands behind the ball, high enough that the flag is in front of the horizon, and frames both. */
  private film(dt: number, t: number, eye: Eye, straight: number): void {
    const { hole, ball, focus } = this;
    const near = (rate: number): number => (this.ready ? 1 - Math.exp(-dt * rate) : 1);
    const done = this.phase === 'sunk' || (this.phase === 'waiting' && this.sinking > 0);
    // While the ball rolls the view keeps its direction; a camera that turns hides how the ball curves.
    if (done) this.head += dt * 0.28;
    else if (!this.swing && this.phase !== 'over') {
      const want = straight + (this.phase === 'waiting' ? Math.sin(t * 0.17) * 0.22 : this.shownYaw * 0.004);
      this.head += Math.atan2(Math.sin(want - this.head), Math.cos(want - this.head)) * near(2);
    }
    const follow = near(this.swing ? 3.2 : 2.2);
    focus.x += (ball.x - focus.x) * follow;
    focus.y += (ball.y - focus.y) * follow;

    const sin = Math.sin(this.head);
    const cos = Math.cos(this.head);
    const ahead = Math.max(0, (hole.cup.x - focus.x) * sin + (hole.cup.y - focus.y) * cos);
    const back = 3.4 + ahead * 0.1;
    const arc = Math.min(1.2, (ahead + back) / PLANET_R + 0.09);
    const high = Math.max(3.5, PLANET_R / Math.cos(arc) - PLANET_R) + 4 * Math.sin(Math.PI * ease(this.travel));
    const want = wrap(focus.x - sin * back, focus.y - cos * back, high);

    const toBall = wrap(focus.x, focus.y, 0).sub(want).normalize();
    const toFlag = wrap(hole.cup.x, hole.cup.y, 2.5).sub(want).normalize();
    const apart = toBall.angleTo(toFlag);
    const open = Math.min(0.95, Math.max(0.44, apart / 0.5));
    const up = want.clone().normalize();
    // The ball stands above the words, the flag under the top of the ring.
    const look = toBall.add(toFlag).normalize().addScaledVector(up, -open * 0.085);
    const aim = want.clone().addScaledVector(look.normalize(), 10);

    const k = near(4);
    this.eyeAt.lerp(want, k);
    this.lookAt.lerp(aim, k);
    this.fov += ((open * 180) / Math.PI - this.fov) * near(2.5);
    this.ready = true;

    const right = new Vector3().subVectors(this.lookAt, this.eyeAt).cross(up).normalize();
    this.camera.position.copy(this.eyeAt).addScaledVector(right, eye.x * 0.45).addScaledVector(up, eye.y * 0.25);
    this.camera.up.copy(up);
    this.camera.lookAt(this.lookAt);
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
  }
}
