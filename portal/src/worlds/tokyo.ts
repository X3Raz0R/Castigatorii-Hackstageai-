/** A narrow alley of timber houses in the night rain, after docs/ui/08-portal.png. Everything is made here; no signs. */
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  PointLight,
  Quaternion,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import type { WebGLRenderer } from 'three';
import { NOISE, painted, seeded } from './kit.ts';
import { WindowCamera, target } from './world.ts';
import type { Eye, World } from './world.ts';

const FOG = new Color('#1c1a1a');
const FOG_NEAR = 10;
const FOG_FAR = 120;
const HALF_STREET = 2.75;
/** Where the two lamps stand. */
const LAMPS = [
  [-1.75, 4.35, -8.2],
  [-1.55, 4.35, -19],
] as const;

const fogGlsl = /* glsl */ `
  const vec3 FOG = vec3(${FOG.r.toFixed(4)}, ${FOG.g.toFixed(4)}, ${FOG.b.toFixed(4)});
  vec3 haze(vec3 c, float depth, float y) {
    float f = smoothstep(${FOG_NEAR.toFixed(1)}, ${FOG_FAR.toFixed(1)}, depth);
    vec3 warm = FOG * 1.5 + vec3(0.085, 0.045, 0.02) * exp(-max(y, 0.0) * 0.07);
    return mix(c, warm, f * 0.96);
  }
`;

const facadeVertex = /* glsl */ `
  varying vec3 vP; varying vec3 vN; varying float vDepth; varying float vY;
  uniform vec3 size;
  void main() {
    vP = position; vN = normal;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vY = position.y + size.y * 0.5;
    vec4 v = viewMatrix * w;
    vDepth = -v.z;
    gl_Position = projectionMatrix * v;
  }
`;

const facadeFragment = /* glsl */ `
  ${NOISE}
  ${fogGlsl}
  varying vec3 vP; varying vec3 vN; varying float vDepth; varying float vY;
  uniform vec3 size, base, cloth;
  uniform vec2 cell;
  uniform float seed, lit, shop, balcony;

  float rect(vec2 f, vec2 lo, vec2 hi, vec2 aa) {
    vec2 a = smoothstep(lo - aa, lo + aa, f) * (1.0 - smoothstep(hi - aa, hi + aa, f));
    return a.x * a.y;
  }
  void main() {
    bool side = abs(vN.x) > 0.5;
    vec2 m = vec2((side ? vP.z : vP.x) + 40.0, vY);
    vec3 streetLight = vec3(1.0, 0.66, 0.42) * (0.46 * exp(-m.y * 0.17)) + vec3(0.30, 0.30, 0.31) * 0.09;
    // Lamps and windows opposite light the timber in pools.
    streetLight *= 0.55 + 0.9 * vnoise(vec2(m.x * 0.42 + seed, m.y * 0.35));
    float grime = 0.68 + 0.4 * vnoise(m * vec2(3.2, 0.4) + seed) + 0.16 * vnoise(m * vec2(26.0, 2.0));
    vec3 wall = base * streetLight * grime;
    // Boards, with a dark joint between them.
    float far0 = clamp(fwidth(m.x) * 7.0, 0.0, 1.0);
    wall *= mix(0.45 + 0.55 * smoothstep(0.0, 0.09, abs(fract(m.x * 4.2) - 0.5)), 0.85, far0);
    vec3 beam = vec3(0.135, 0.088, 0.058) * streetLight * (0.8 + 0.4 * vnoise(m * vec2(2.0, 30.0)));
    vec3 col = wall;
    if (abs(vN.y) > 0.5) {
      col = base * 0.02;
    } else if (shop > 0.5 && m.y < 3.1) {
      // Ground floor: sliding doors of wood and paper with a lamp behind them.
      float bay = 2.15;
      float id = floor(m.x / bay);
      vec2 f = vec2(fract(m.x / bay), m.y);
      float r = h11(id + seed * 3.1);
      vec2 aa = vec2(fwidth(m.x / bay), fwidth(m.y)) * 0.8 + 1e-4;
      float tall = step(0.5, h11(id * 2.9 + seed));
      float sill = mix(1.0, 0.45, tall);
      if (r > 0.24) {
        float glass = rect(f, vec2(0.1, sill), vec2(0.9, 2.32), aa);
        vec3 inside = mix(vec3(1.0, 0.30, 0.045), vec3(1.0, 0.44, 0.12), h11(id * 7.3 + seed));
        vec2 lampAt = (f - vec2(0.3 + 0.4 * h11(id * 5.1 + seed), 1.75)) * vec2(bay, 1.0);
        float light = 0.26 + 1.35 * exp(-dot(lampAt, lampAt) * 2.2);
        light *= 0.72 + 0.4 * vnoise(vec2(m.x * 2.4, m.y * 1.6) + seed);
        // Things standing inside, seen through the paper.
        light *= 1.0 - 0.5 * smoothstep(0.52, 0.62, vnoise(vec2(m.x * 3.1 + seed, 2.0))) * smoothstep(1.5, 1.05, m.y);
        vec2 n = vec2(f.x * 6.0, m.y * 2.9);
        vec2 na = fwidth(n) * 0.8 + 1e-4;
        vec2 w = 1.0 - smoothstep(vec2(0.045), vec2(0.045) + na, 0.5 - abs(fract(n) - 0.5));
        float lattice = max(w.x, w.y);
        float frame = 1.0 - smoothstep(0.02, 0.02 + aa.x, abs(f.x - 0.5));
        light *= 1.0 - 0.86 * mix(max(lattice, frame), 0.2, clamp(na.x * 1.4, 0.0, 1.0));
        col = mix(beam * 1.5, inside * light * 1.2, glass);
      } else {
        // Closed for the night: slats.
        float slat = 0.5 + 0.5 * smoothstep(0.1, 0.42, abs(fract(m.x * 9.0) - 0.5));
        col = mix(col, beam * 1.8 * slat, rect(f, vec2(0.06, 0.1), vec2(0.94, 2.35), aa));
      }
      float post = 1.0 - smoothstep(0.035, 0.035 + aa.x, min(f.x, 1.0 - f.x));
      float lintel = rect(vec2(0.5, m.y), vec2(0.0, 2.38), vec2(1.0, 2.62), vec2(0.01, aa.y));
      col = mix(col, beam * 1.25, max(post, lintel));
      col = mix(col, vec3(0.10, 0.095, 0.09) * streetLight, 1.0 - smoothstep(0.18, 0.18 + aa.y, m.y));
    } else {
      vec2 g = m / cell;
      vec2 id = floor(g);
      vec2 f = fract(g);
      vec2 aa = fwidth(g) * 0.8 + 1e-4;
      float r = h21(id + seed);
      float on = step(1.0 - lit, r);
      float pane = rect(f, vec2(0.16, 0.24), vec2(0.84, 0.8), aa);
      float bar = 1.0 - smoothstep(0.0, aa.x + 0.02, abs(f.x - 0.5) - 0.012);
      vec3 warm = mix(vec3(0.85, 0.27, 0.05), vec3(0.9, 0.42, 0.13), h21(id * 1.7 + seed));
      float lamp = mix(0.5, 1.25, smoothstep(0.25, 0.8, f.y)) * (0.4 + 1.2 * h21(id + 5.0 + seed));
      float blind = step(0.55, h21(id * 3.1 + seed));
      lamp *= mix(1.0, 0.75 + 0.2 * sin(f.x * 46.0), blind); // a drawn curtain
      float person = step(0.93, h21(id * 5.3 + seed)) * (1.0 - smoothstep(0.1, 0.13, length((f - vec2(0.36, 0.5)) * vec2(1.4, 1.0))));
      vec3 glass = mix(vec3(0.016, 0.021, 0.026) + vec3(0.05, 0.03, 0.02) * vnoise(m * 0.6), warm * lamp * (1.0 - person * 0.8), on);
      vec3 w = mix(col, glass * (1.0 - bar * 0.75), pane);
      // Balcony rails cross the lower part of the window.
      float rail = balcony * step(f.y, 0.36) * step(0.04, f.y);
      float bars = 0.35 + 0.65 * step(0.5, fract(m.x * 8.0));
      w = mix(w, wall * 1.35, rail * mix(bars, 0.65, clamp(aa.x * 12.0, 0.0, 1.0)));
      w *= 1.0 - 0.45 * balcony * smoothstep(0.86, 1.0, f.y);
      // Far away a window is smaller than a pixel: show the average instead of noise.
      float far = smoothstep(0.35, 0.9, max(aa.x, aa.y));
      col = mix(w, wall + vec3(1.0, 0.55, 0.24) * lit * 0.2, far);
    }
    gl_FragColor = vec4(haze(col, vDepth, vY), 1.0);
  }
`;

interface Building {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
}

interface Look {
  base: string;
  lit: number;
  street: boolean;
  balcony: boolean;
  cell: [number, number];
}

export class Tokyo implements World {
  readonly scene = new Scene();
  readonly camera: WindowCamera;
  readonly toned = true;
  readonly glow: [number, number, number] = [1, 0.66, 0.4];

  private readonly city = new Group();
  private readonly road: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly rain: LineSegments<BufferGeometry, ShaderMaterial>;
  private readonly mirror = target(640, 0);
  private readonly lanterns: InstancedMesh;
  private readonly lanternAt: { p: Vector3; s: number; phase: number }[] = [];
  private readonly walkers: { body: Group; v: number; phase: number }[] = [];
  private readonly rnd = seeded(20260815);
  private sway = 0;

  constructor() {
    const { scene, city } = this;
    scene.fog = new Fog(FOG, FOG_NEAR, FOG_FAR);
    scene.add(city, new HemisphereLight('#5a5653', '#7a4a28', 0.62));
    for (const [x, y, z, c, i] of [
      [LAMPS[0][0] + 0.4, 4.1, LAMPS[0][2] + 0.3, '#ffa04e', 34],
      [1.7, 1.9, -5.6, '#ff9a48', 9],
      [-1.7, 1.9, -3.9, '#ff9a48', 9],
      [1.6, 2.4, -15, '#ffa052', 16],
    ] as const) {
      const l = new PointLight(c, i, 14, 1.7);
      l.position.set(x, y, z);
      scene.add(l);
    }

    this.addSky();
    this.addBuildings();
    this.addPolesAndCables();
    this.addLamps();
    this.addPlants();
    this.addWalkers();
    this.lanterns = this.addLanterns();
    this.road = this.addRoad();
    this.rain = this.addRain();

    const rig = new Group();
    rig.position.set(0.1, 2.15, 0);
    rig.rotation.set(0.045, 0.02, 0);
    scene.add(rig);
    this.camera = new WindowCamera(rig, 2.55, 3.3);
  }

  private addSky(): void {
    const sky = new Mesh(
      new PlaneGeometry(1300, 900),
      new ShaderMaterial({
        depthWrite: false,
        side: DoubleSide,
        vertexShader: /* glsl */ `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `${NOISE} varying vec2 vP; void main() {
          float y = clamp(vP.y / 150.0, 0.0, 1.0);
          vec3 low = vec3(0.090, 0.066, 0.050), high = vec3(0.030, 0.031, 0.034);
          vec3 c = mix(low, high, pow(y, 0.42));
          c *= 0.75 + 0.6 * fbm(vP * vec2(0.012, 0.03));
          gl_FragColor = vec4(c, 1.0);
        }`,
      }),
    );
    sky.position.set(0, 0, -230);
    sky.renderOrder = -10;
    this.city.add(sky);
  }

  private building(b: Building, look: Look): void {
    const cloth = ['#8f2a1f', '#223a44', '#d8c7a4', '#70421f'][Math.floor(this.rnd() * 4)];
    const mesh = new Mesh(
      new BoxGeometry(b.w, b.h, b.d),
      new ShaderMaterial({
        vertexShader: facadeVertex,
        fragmentShader: facadeFragment,
        uniforms: {
          size: { value: new Vector3(b.w, b.h, b.d) },
          base: { value: new Color(look.base) },
          cloth: { value: new Color(cloth) },
          cell: { value: look.cell },
          seed: { value: Math.floor(this.rnd() * 900) / 10 },
          lit: { value: look.lit },
          shop: { value: look.street ? 1 : 0 },
          balcony: { value: look.balcony ? 1 : 0 },
        },
      }),
    );
    mesh.position.set(b.x, b.h / 2, b.z);
    this.city.add(mesh);
  }

  /** Fired clay tiles: round ridges running down, rows stepping across. */
  private tiles(): MeshLambertMaterial {
    const map = painted(256, 256, (g) => {
      for (let x = 0; x < 256; x++) {
        const k = Math.abs(Math.sin((x / 256) * Math.PI * 8));
        g.fillStyle = `rgb(${38 + k * 92}, ${35 + k * 84}, ${34 + k * 78})`;
        g.fillRect(x, 0, 1, 256);
      }
      for (let y = 0; y < 8; y++) {
        const s = g.createLinearGradient(0, y * 32, 0, y * 32 + 32);
        s.addColorStop(0, '#0009');
        s.addColorStop(0.3, '#0000');
        g.fillStyle = s;
        g.fillRect(0, y * 32, 256, 32);
      }
    });
    map.wrapS = map.wrapT = RepeatWrapping;
    return new MeshLambertMaterial({ map });
  }

  private addBuildings(): void {
    const { rnd, city } = this;
    const walls = ['#8d7358', '#76604a', '#a08a6c', '#65513f', '#b3a084'];
    const wood = new MeshLambertMaterial({ color: '#3b2415' });
    const tiles = this.tiles();
    const rafters: Matrix4[] = [];
    const roof = (x: number, y: number, z: number, side: number, out: number, d: number): void => {
      // A slab that leans into the alley, its tiles running down to the edge.
      const geo = new BoxGeometry(out, 0.09, d);
      const uv = geo.getAttribute('uv') as BufferAttribute;
      const p = geo.getAttribute('position') as BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getZ(i) * 0.95, p.getX(i) * 0.9);
      const slab = new Mesh(geo, tiles);
      slab.position.set(x - side * out * 0.36, y, z);
      slab.rotation.z = side * 0.42;
      const lip = new Mesh(new CylinderGeometry(0.06, 0.06, d, 8), tiles);
      lip.rotation.x = Math.PI / 2;
      lip.position.set(x - side * out * 0.815, y - out * 0.2, z);
      city.add(slab, lip);
      for (let k = 0; k < d / 0.6; k++) {
        rafters.push(
          new Matrix4().compose(
            new Vector3(x - side * out * 0.36, y - 0.1, z - d / 2 + 0.3 + k * 0.6),
            new Quaternion().setFromEuler(new Euler(0, 0, side * 0.42)),
            new Vector3(out * 0.92, 0.07, 0.06),
          ),
        );
      }
    };
    for (const side of [-1, 1]) {
      let z = 3;
      while (z > -62) {
        const d = 4.4 + rnd() * 2.6;
        const h = 5.5 + rnd() * 1.3;
        const setback = rnd() * 0.45;
        const x = side * (HALF_STREET + setback);
        this.building(
          { x: x + side * 4, z: z - d / 2, w: 8, h, d: d - 0.1 },
          { base: walls[Math.floor(rnd() * walls.length)], lit: 0.5 + rnd() * 0.25, street: true, balcony: rnd() > 0.45, cell: [1.45 + rnd() * 0.5, 2.6] },
        );
        roof(x, 2.95, z - d / 2, side, 1.15, d * 0.94);
        roof(x + side * 0.25, h + 0.12, z - d / 2, side, 1.75, d);
        z -= d;
      }
    }
    const beams = new InstancedMesh(new BoxGeometry(1, 1, 1), wood, rafters.length);
    rafters.forEach((r, i) => beams.setMatrixAt(i, r));
    beams.frustumCulled = false;
    city.add(beams);
    // Blocks of flats behind the roofs, most people asleep.
    for (let i = 0; i < 14; i++) {
      const h = 22 + rnd() * 34;
      this.building(
        { x: (i - 5.5) * 9 + (rnd() - 0.5) * 5, z: -70 - rnd() * 46, w: 8 + rnd() * 7, h, d: 10 },
        { base: '#8a847d', lit: 0.13 + rnd() * 0.12, street: false, balcony: false, cell: [2.3, 3.1] },
      );
    }
  }

  /** Old street lamps: a glass box under a cap, and the light they leave in the rain. */
  private addLamps(): void {
    const iron = new MeshLambertMaterial({ color: '#2a2522' });
    const pane = new MeshBasicMaterial({ color: new Color('#ffb35a').multiplyScalar(2.6) });
    const halo = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: /* glsl */ `varying vec2 vP; void main() { vP = position.xy; vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); c.xy += position.xy; gl_Position = projectionMatrix * c; }`,
      fragmentShader: /* glsl */ `varying vec2 vP; void main() { float r = length(vP) / 2.4; gl_FragColor = vec4(vec3(1.0, 0.52, 0.2) * (exp(-r * 4.2) * 0.8 + exp(-r * 20.0) * 1.2) * smoothstep(1.0, 0.5, r), 1.0); }`,
    });
    for (const [x, y, z] of LAMPS) {
      const lamp = new Group();
      const glass = new Mesh(new CylinderGeometry(0.19, 0.13, 0.42, 6), pane);
      const cap = new Mesh(new ConeGeometry(0.29, 0.2, 6), iron);
      cap.position.y = 0.31;
      const foot = new Mesh(new CylinderGeometry(0.14, 0.1, 0.07, 6), iron);
      foot.position.y = -0.24;
      lamp.add(glass, cap, foot);
      for (let i = 0; i < 6; i++) {
        const bar = new Mesh(new CylinderGeometry(0.012, 0.012, 0.44, 4), iron);
        const a = (i / 6) * Math.PI * 2;
        bar.position.set(Math.sin(a) * 0.165, 0, Math.cos(a) * 0.165);
        lamp.add(bar);
      }
      const pole = new Mesh(new CylinderGeometry(0.045, 0.06, y + 0.7, 8), iron);
      pole.position.set(-0.75, -y / 2 + 0.35, 0);
      const arm = new Mesh(new CylinderGeometry(0.025, 0.025, 0.8, 6), iron);
      arm.rotation.z = Math.PI / 2;
      arm.position.set(-0.38, 0.52, 0);
      const hook = new Mesh(new CylinderGeometry(0.015, 0.015, 0.16, 4), iron);
      hook.position.y = 0.46;
      const glow = new Mesh(new PlaneGeometry(4.8, 4.8), halo);
      glow.renderOrder = 4;
      lamp.add(pole, arm, hook, glow);
      lamp.position.set(x, y, z);
      this.city.add(lamp);
    }
  }

  /** Pots by the doors and green hanging over the eaves. */
  private addPlants(): void {
    const { rnd, city } = this;
    const bushes: [number, number, number, number][] = [
      [-2.35, 0.95, -4.4, 0.62],
      [-2.45, 2.0, -4.9, 0.5],
      [2.25, 1.05, -4.7, 0.72],
      [2.35, 1.75, -5.1, 0.55],
      [2.3, 0.8, -7.4, 0.5],
      [-2.3, 0.85, -8.8, 0.5],
      [-2.4, 3.75, -6.4, 0.75],
      [-2.5, 4.15, -10.5, 0.8],
      [2.3, 0.9, -11.5, 0.55],
      [-2.2, 0.8, -14, 0.5],
      [2.45, 3.6, -13, 0.6],
    ];
    const EACH = 230;
    const leaf = new PlaneGeometry(0.1, 0.17);
    const leaves = new InstancedMesh(leaf, new MeshLambertMaterial({ side: DoubleSide }), bushes.length * EACH);
    const pot = new MeshLambertMaterial({ color: '#5f5c50' });
    const m = new Matrix4();
    const q = new Quaternion();
    const tint = new Color();
    let n = 0;
    for (const [x, y, z, r] of bushes) {
      for (let i = 0; i < EACH; i++) {
        // Leaves sit in the outer part of the bush, where the light is.
        const d = new Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize().multiplyScalar(r * (0.45 + 0.55 * Math.sqrt(rnd())));
        const lump = 0.8 + 0.3 * Math.sin(d.x * 9 + x) * Math.cos(d.y * 8 + z);
        const s = 0.7 + rnd() * 0.8;
        m.compose(
          new Vector3(x + d.x * 0.85 * lump, y + d.y * 1.15 * lump, z + d.z * lump),
          q.setFromEuler(new Euler(rnd() * 3, rnd() * 6, rnd() * 6)),
          new Vector3(s, s, s),
        );
        leaves.setMatrixAt(n, m);
        leaves.setColorAt(n++, tint.setHSL(0.3 + rnd() * 0.09, 0.5, 0.09 + rnd() * 0.13));
      }
      if (y < 1.2) {
        const box = new Mesh(new BoxGeometry(0.55, 0.46, 0.62), pot);
        box.position.set(x, 0.23, z);
        city.add(box);
      }
    }
    leaves.frustumCulled = false;
    city.add(leaves);
  }

  private addPolesAndCables(): void {
    const { rnd, city } = this;
    const wood = new MeshLambertMaterial({ color: '#4a443f' });
    const pts: number[] = [];
    const rope = (a: Vector3, b: Vector3, sag: number): void => {
      const n = 14;
      for (let i = 0; i < n; i++) {
        for (const k of [i / n, (i + 1) / n]) {
          pts.push(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k - Math.sin(k * Math.PI) * sag, a.z + (b.z - a.z) * k);
        }
      }
    };
    let prev: Vector3 | null = null;
    for (let z = -10.5; z > -58; z -= 12) {
      const pole = new Mesh(new CylinderGeometry(0.1, 0.14, 9.4, 10), wood);
      pole.position.set(2.3, 4.7, z);
      const bar = new Mesh(new BoxGeometry(1.7, 0.1, 0.1), wood);
      bar.position.set(2.3, 8.5, z);
      const can = new Mesh(new CylinderGeometry(0.26, 0.26, 0.8, 12), wood);
      can.position.set(1.98, 7.5, z);
      city.add(pole, bar, can);
      const top = new Vector3(2.3, 8.55, z);
      if (prev) {
        for (const o of [-0.75, -0.3, 0.3, 0.75]) {
          rope(new Vector3(prev.x + o, prev.y, prev.z), new Vector3(top.x + o, top.y, top.z), 0.55 + rnd() * 0.3);
        }
      }
      rope(top, new Vector3(-HALF_STREET - 0.2, 5.9 + rnd() * 0.8, z - 2 - rnd() * 4), 0.5);
      rope(top, new Vector3(-HALF_STREET - 0.2, 5.4 + rnd() * 0.6, z + 2), 0.7);
      prev = top;
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(new Float32Array(pts), 3));
    city.add(new LineSegments(geo, new LineBasicMaterial({ color: '#050606' })));
  }

  private addWalkers(): void {
    const coat = ['#26292b', '#3b2d27', '#4a4640', '#20282c', '#5a3327'];
    const brolly = ['#dfe7e6', '#b98a56'];
    const cap = new SphereGeometry(0.62, 16, 5, 0, Math.PI * 2, 0, 0.95);
    const torso = new CapsuleGeometry(0.2, 0.72, 4, 10);
    const leg = new CapsuleGeometry(0.075, 0.62, 3, 6);
    const head = new SphereGeometry(0.12, 10, 8);
    const skin = new MeshLambertMaterial({ color: '#8c6a55' });
    [
      [0.9, -21, -0.3],
      [-0.6, -27, 0.3],
    ].forEach(([x, z, v], i) => {
      const body = new Group();
      const cloth = new MeshLambertMaterial({ color: coat[i] });
      const t = new Mesh(torso, cloth);
      t.position.y = 1.12;
      const hd = new Mesh(head, skin);
      hd.position.y = 1.66;
      const l1 = new Mesh(leg, cloth);
      const l2 = new Mesh(leg, cloth);
      l1.position.set(-0.09, 0.4, 0);
      l2.position.set(0.09, 0.4, 0);
      const clear = brolly[i] === '#dfe7e6';
      const u = new Mesh(
        cap,
        new MeshLambertMaterial({ color: brolly[i], side: DoubleSide, transparent: clear, opacity: clear ? 0.5 : 1, emissive: '#2a211b' }),
      );
      u.position.set(0.1, 1.5, 0);
      u.rotation.z = -0.08;
      body.add(l1, l2, t, hd, u);
      body.position.set(x, 0, z);
      this.city.add(body);
      this.walkers.push({ body, v, phase: i * 1.7 });
    });
  }

  private addLanterns(): InstancedMesh {
    const { rnd } = this;
    // Paper lanterns by a few doors.
    for (const [x, z] of [
      [-2.05, -3.5],
      [2.0, -6.3],
      [-1.95, -11.6],
      [2.0, -14.2],
      [-1.95, -17],
      [2.0, -23],
      [-2.0, -26],
      [2.0, -32],
      [-2.0, -36],
    ]) {
      this.lanternAt.push({ p: new Vector3(x, 2.28, z), s: 0.19, phase: rnd() * 6 });
    }
    const mesh = new InstancedMesh(
      new SphereGeometry(1, 16, 12),
      new ShaderMaterial({
        vertexShader: /* glsl */ `varying vec3 vP; varying vec3 vC; varying float vDepth; varying float vF;
          void main() {
            vP = position; vC = instanceColor;
            vec4 v = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
            vDepth = -v.z;
            vF = abs(normalize((modelViewMatrix * instanceMatrix * vec4(normal, 0.0)).xyz).z);
            gl_Position = projectionMatrix * v;
          }`,
        fragmentShader: /* glsl */ `${fogGlsl} varying vec3 vP; varying vec3 vC; varying float vDepth; varying float vF;
          void main() {
            float rib = 0.82 + 0.18 * sin(vP.y * 26.0);
            vec3 c = vC * (0.35 + 1.15 * pow(max(vF, 0.0), 1.4)) * rib;
            c = mix(c, vec3(0.02), step(0.9, abs(vP.y)));
            gl_FragColor = vec4(haze(c, vDepth, 3.0), 1.0);
          }`,
      }),
      this.lanternAt.length,
    );
    const paper = new Color('#ffbf78').multiplyScalar(2);
    this.lanternAt.forEach((_, i) => mesh.setColorAt(i, paper));
    mesh.frustumCulled = false;
    this.city.add(mesh);
    return mesh;
  }

  private addRoad(): Mesh<PlaneGeometry, ShaderMaterial> {
    const geo = new PlaneGeometry(30, 130);
    geo.rotateX(-Math.PI / 2);
    const road = new Mesh(
      geo,
      new ShaderMaterial({
        uniforms: { mirror: { value: this.mirror.texture }, time: { value: 0 }, kick: { value: 0 } },
        vertexShader: /* glsl */ `varying vec4 vClip; varying vec3 vW; varying float vDepth;
          void main() {
            vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
            vec4 v = viewMatrix * w; vDepth = -v.z;
            gl_Position = projectionMatrix * v; vClip = gl_Position;
          }`,
        fragmentShader: /* glsl */ `
          ${NOISE}
          ${fogGlsl}
          uniform sampler2D mirror; uniform float time, kick;
          varying vec4 vClip; varying vec3 vW; varying float vDepth;
          vec2 drops(vec2 p, float s) {
            vec2 q = p * s, id = floor(q), f = fract(q) - 0.5;
            float r = h21(id);
            float age = fract(time * (0.7 + r * 0.6) + r * 9.0);
            vec2 d = f - (vec2(h21(id + 3.0), h21(id + 7.0)) - 0.5) * 0.5;
            float l = length(d);
            float ring = sin((l - age * 0.42) * 60.0) * exp(-pow((l - age * 0.42) * 16.0, 2.0)) * (1.0 - age);
            return d / (l + 1e-3) * ring;
          }
          void main() {
            vec2 uv = vClip.xy / vClip.w * 0.5 + 0.5;
            float near = exp(-vDepth * 0.09);
            float wet = smoothstep(0.42, 0.6, fbm(vW.xz * vec2(0.55, 0.3) + 3.0));
            vec2 rough = vec2(vnoise(vW.xz * 22.0), vnoise(vW.xz * 19.0 + 9.0)) - 0.5;
            vec2 n = drops(vW.xz, 1.9) + drops(vW.xz + 4.7, 3.1) * 0.7;
            vec2 bend = (rough * mix(0.030, 0.006, wet) + n * (0.011 + kick * 0.02)) * near;
            // Wet asphalt smears lights downwards; puddles keep them sharp.
            float smear = mix(0.085, 0.014, wet) * (0.35 + near);
            vec3 refl = vec3(0.0);
            float sum = 0.0;
            for (int i = 0; i < 9; i++) {
              float k = float(i) / 8.0 - 0.5;
              float w = 1.0 - abs(k) * 1.3;
              refl += texture2D(mirror, clamp(uv + bend + vec2(rough.y * 0.012 * near, k * smear), 0.002, 0.998)).rgb * w;
              sum += w;
            }
            refl /= sum;
            float graze = mix(0.5, 0.95, smoothstep(1.0, 18.0, vDepth));
            vec3 asphalt = vec3(0.020, 0.019, 0.019) * (0.6 + 0.8 * vnoise(vW.xz * 40.0));
            float lane = smoothstep(0.07, 0.05, abs(abs(vW.x) - 2.2)) * (0.35 + 0.65 * vnoise(vW.xz * 6.0));
            asphalt += lane * vec3(0.075, 0.064, 0.054);
            vec3 c = asphalt + refl * graze * mix(0.8, 1.35, wet);
            gl_FragColor = vec4(haze(c, vDepth, 0.0), 1.0);
          }`,
      }),
    );
    road.position.z = -55;
    this.scene.add(road);
    return road;
  }

  private addRain(): LineSegments<BufferGeometry, ShaderMaterial> {
    const n = 1500;
    const seed = new Float32Array(n * 6);
    const end = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      const s = [this.rnd(), this.rnd(), this.rnd()];
      seed.set(s, i * 6);
      seed.set(s, i * 6 + 3);
      end[i * 2 + 1] = 1;
    }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(seed, 3));
    geo.setAttribute('end', new BufferAttribute(end, 1));
    const rain = new LineSegments(
      geo,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { time: { value: 0 } },
        vertexShader: /* glsl */ `attribute float end; uniform float time; varying float vA;
          void main() {
            vec3 p = position;
            float y = mod(p.y * 13.0 - time * (9.0 + p.x * 3.0), 13.0);
            vec3 w = vec3((p.x - 0.5) * 15.0 + y * 0.05, y + end * (0.22 + p.z * 0.2), 1.6 - p.z * 30.0);
            w.x += end * 0.012;
            vec4 e = viewMatrix * vec4(w, 1.0);
            vA = (0.1 + 0.2 * p.y) * smoothstep(34.0, 3.0, -e.z) * (1.0 - end * 0.7);
            gl_Position = projectionMatrix * e;
          }`,
        fragmentShader: /* glsl */ `varying float vA; void main() { gl_FragColor = vec4(0.95, 0.84, 0.74, vA); }`,
      }),
    );
    rain.frustumCulled = false;
    rain.renderOrder = 5;
    this.scene.add(rain);
    return rain;
  }

  onImpact(strength: number): void {
    this.sway = 0.6 + strength * 0.6;
  }

  update(dt: number, t: number, eye: Eye): void {
    this.camera.look(eye.x * 0.62, eye.y * 0.26);
    this.sway *= Math.exp(-dt * 0.9);
    this.road.material.uniforms.time.value = t;
    this.road.material.uniforms.kick.value = this.sway;
    this.rain.material.uniforms.time.value = t;

    const m = new Matrix4();
    const size = new Vector3();
    this.lanternAt.forEach(({ p, s, phase }, i) => {
      const a = Math.sin(t * 1.3 + phase) * 0.05 + Math.sin(t * 6 + phase * 0.3) * this.sway * 0.42;
      m.makeRotationZ(a);
      m.scale(size.set(s * 1.15, s * 0.95, s * 1.15));
      m.setPosition(p.x + Math.sin(a) * 0.3, p.y - 0.02, p.z);
      this.lanterns.setMatrixAt(i, m);
    });
    this.lanterns.instanceMatrix.needsUpdate = true;

    for (const w of this.walkers) {
      w.body.position.z += w.v * dt * 1.6;
      if (w.body.position.z > -14) w.body.position.z = -44;
      if (w.body.position.z < -45) w.body.position.z = -15;
      const step = t * 5.2 + w.phase;
      w.body.position.y = Math.abs(Math.sin(step)) * 0.035;
      w.body.children[0].rotation.x = Math.sin(step) * 0.42;
      w.body.children[1].rotation.x = -Math.sin(step) * 0.42;
    }
  }

  /** The street upside down, as the wet road will show it. */
  prepare(renderer: WebGLRenderer): void {
    this.road.visible = false;
    this.rain.visible = false;
    this.city.scale.y = -1;
    renderer.setRenderTarget(this.mirror);
    renderer.render(this.scene, this.camera);
    this.city.scale.y = 1;
    this.road.visible = true;
    this.rain.visible = true;
  }
}
