/** An orange world under a ringed giant: dunes, rock arches, dust that never settles. */
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Points,
  Quaternion,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { NOISE, seeded } from './kit.ts';
import { WindowCamera } from './world.ts';
import type { Eye, World } from './world.ts';

/** Where the light comes from: low, behind and to the left. */
const SUN = new Vector3(-0.72, 0.3, -0.42).normalize();
const HAZE = new Color('#d0693a');

const hazeGlsl = /* glsl */ `
  vec3 haze(vec3 c, float depth, vec3 dir) {
    float sun = pow(max(dot(dir, vec3(${SUN.x.toFixed(3)}, ${SUN.y.toFixed(3)}, ${SUN.z.toFixed(3)})), 0.0), 5.0);
    vec3 h = mix(vec3(0.46, 0.135, 0.045), vec3(1.0, 0.46, 0.17), sun);
    return mix(c, h, 1.0 - exp(-depth * 0.0105));
  }
`;

/** Height of the ground: long dunes with sharp crests, and a flat place to stand. */
function ground(x: number, z: number): number {
  const d = -z;
  const crest = (v: number): number => 1 - Math.abs(Math.sin(v));
  const a = crest(x * 0.045 + d * 0.052 + Math.sin(x * 0.03) * 1.3) ** 2 * 3.6;
  const b = crest(x * 0.12 - d * 0.085 + Math.sin(d * 0.06) * 1.1) ** 2 * 1.1;
  const far = Math.min(1, Math.max(0, (d - 7) / 34));
  return (a + b) * (0.12 + far) - 0.2 + Math.max(0, d - 70) * 0.03;
}

export class Planet implements World {
  readonly scene = new Scene();
  readonly camera: WindowCamera;
  readonly toned = true;
  readonly glow: [number, number, number] = [1, 0.52, 0.26];

  private readonly dust: Points<BufferGeometry, ShaderMaterial>;
  private readonly veils: Mesh<PlaneGeometry, ShaderMaterial>[] = [];
  private readonly giant: Group;
  private readonly giantSkin: ShaderMaterial;
  private readonly moons: { mesh: Mesh; r: number; v: number; a: number }[] = [];
  private gust = 0;
  private drift = 0;

  constructor() {
    const { scene } = this;
    const sun = new DirectionalLight('#ffc58e', 4.4);
    sun.position.copy(SUN).multiplyScalar(50);
    scene.add(sun, new HemisphereLight('#d9713f', '#5a1c10', 1.15));
    this.addSky();
    const { group, skin } = this.makeGiant();
    this.giant = group;
    this.giantSkin = skin;
    this.addGround();
    this.addRocks();
    this.dust = this.addDust();
    this.addVeils();

    const rig = new Group();
    rig.position.set(0, 2.5, 0);
    rig.rotation.set(0.09, 0, 0);
    scene.add(rig);
    this.camera = new WindowCamera(rig, 2.5, 3.9, 900);
  }

  private addSky(): void {
    const sky = new Mesh(
      new SphereGeometry(700, 32, 24),
      new ShaderMaterial({
        side: BackSide,
        depthWrite: false,
        vertexShader: /* glsl */ `varying vec3 vD; void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `${NOISE} varying vec3 vD;
          void main() {
            vec3 d = normalize(vD);
            float y = max(d.y, 0.0);
            float sun = max(dot(d, vec3(${SUN.x.toFixed(3)}, ${SUN.y.toFixed(3)}, ${SUN.z.toFixed(3)})), 0.0);
            vec3 c = mix(vec3(0.62, 0.19, 0.06), vec3(0.055, 0.014, 0.010), pow(y, 0.52) * 1.15);
            c += vec3(1.0, 0.43, 0.14) * (pow(sun, 5.0) * 0.42 + pow(sun, 60.0) * 0.9);
            // Thin high cloud, pulled into streaks.
            float cloud = fbm(vec2(atan(d.x, -d.z) * 5.0 + y * 3.0, y * 26.0));
            c += vec3(0.5, 0.17, 0.06) * smoothstep(0.5, 0.85, cloud) * (1.0 - smoothstep(0.05, 0.6, y)) * 0.55;
            // Stars show where the air is dark enough.
            vec2 g = vec2(atan(d.x, -d.z) * 120.0, asin(d.y) * 120.0);
            vec2 id = floor(g);
            float s = step(0.965, h21(id)) * (1.0 - smoothstep(0.02, 0.14 + 0.1 * h21(id + 2.0), length(fract(g) - 0.5 - (vec2(h21(id + 5.0), h21(id + 9.0)) - 0.5) * 0.5)));
            c += s * vec3(1.0, 0.86, 0.74) * smoothstep(0.16, 0.6, y) * (0.5 + h21(id + 1.0));
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    );
    sky.renderOrder = -20;
    this.scene.add(sky);
  }

  private makeGiant(): { group: Group; skin: ShaderMaterial } {
    const group = new Group();
    const R = 74;
    const inner = R * 1.32;
    const outer = R * 2.25;
    const tilt = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0.42).normalize(), 0.36);
    const axis = new Vector3(0, 1, 0).applyQuaternion(tilt);
    // The giant is lit from further to the side than the ground, so its night half shows.
    const light = new Vector3(-0.9, 0.28, 0.42).normalize();
    const shared = {
      light: { value: light },
      axis: { value: axis },
      centre: { value: new Vector3() },
      time: { value: 0 },
    };
    const air = /* glsl */ `
      // The lower part sinks into the planet's own air.
      vec3 air(vec3 c, float y) { return mix(vec3(0.60, 0.185, 0.06), c, smoothstep(-34.0, 82.0, y)); }
    `;
    const rings = /* glsl */ `
      float ringDensity(float r) {
        float k = (r - ${inner.toFixed(1)}) / ${(outer - inner).toFixed(1)};
        if (k < 0.0 || k > 1.0) return 0.0;
        float bands = 0.5 + 0.5 * sin(k * 46.0 + sin(k * 17.0) * 2.0);
        float gap = smoothstep(0.0, 0.018, abs(k - 0.56) - 0.028) * smoothstep(0.0, 0.01, abs(k - 0.83) - 0.008);
        return gap * mix(0.38, 0.95, bands) * smoothstep(0.0, 0.07, k) * smoothstep(1.0, 0.9, k) * (0.7 + 0.3 * vnoise(vec2(k * 190.0, 1.0)));
      }
    `;
    const vertexShader = /* glsl */ `varying vec3 vW; varying vec3 vN; varying vec3 vP;
      void main() { vP = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`;
    const skin = new ShaderMaterial({
      uniforms: shared,
      vertexShader,
      fragmentShader: /* glsl */ `${NOISE} ${rings} ${air}
        uniform vec3 light, axis, centre; uniform float time;
        varying vec3 vW; varying vec3 vN; varying vec3 vP;
        void main() {
          vec3 p = normalize(vP);
          float lat = p.y;
          float lon = atan(p.z, p.x) + time * 0.006;
          float warp = fbm(vec2(lon * 3.0, lat * 9.0)) - 0.5;
          float b = lat * 9.0 + warp * 0.9;
          float band = 0.5 + 0.5 * sin(b * 2.1 + sin(b * 0.9) * 1.6);
          float fine = fbm(vec2(lon * 2.2 + band, lat * 46.0 + warp * 4.0));
          vec3 c = mix(vec3(0.50, 0.17, 0.075), vec3(0.95, 0.66, 0.42), band);
          c = mix(c, vec3(0.80, 0.36, 0.17), smoothstep(0.35, 0.75, fine) * 0.55);
          vec2 eye = vec2((lon - 1.95) * 1.0, (lat + 0.26) * 2.3);
          c = mix(c, vec3(0.70, 0.17, 0.065), 1.0 - smoothstep(0.1, 0.27, length(eye) + warp * 0.12));
          float l = dot(vN, light);
          // The rings throw their shadow across the cloud tops.
          float k = -dot(vW - centre, axis) / dot(light, axis);
          float shade = 1.0;
          if (k > 0.0) shade = 1.0 - 0.72 * ringDensity(length(vW - centre + light * k));
          vec3 v = normalize(cameraPosition - vW);
          float rim = pow(1.0 - max(dot(vN, v), 0.0), 3.0);
          vec3 lit = c * smoothstep(-0.12, 0.85, l) * 1.75 * shade + vec3(0.95, 0.38, 0.13) * rim * smoothstep(-0.2, 0.6, l) * 0.7;
          gl_FragColor = vec4(air(lit + vec3(0.055, 0.015, 0.01), vW.y), 1.0);
        }`,
    });
    const ball = new Mesh(new SphereGeometry(R, 96, 64), skin);
    const ringGeo = new RingGeometry(inner, outer, 200, 1);
    ringGeo.rotateX(-Math.PI / 2);
    const ring = new Mesh(
      ringGeo,
      new ShaderMaterial({
        uniforms: shared,
        side: DoubleSide,
        transparent: true,
        depthWrite: false,
        vertexShader,
        fragmentShader: /* glsl */ `${NOISE} ${rings} ${air}
          uniform vec3 light, axis, centre;
          varying vec3 vW; varying vec3 vP;
          void main() {
            float a = ringDensity(length(vP.xz));
            // Inside the giant's shadow?
            vec3 o = vW - centre;
            float along = dot(o, light);
            float off = length(o - light * along);
            float lit = along > 0.0 ? 1.0 : smoothstep(${(R * 0.97).toFixed(1)}, ${(R * 1.04).toFixed(1)}, off);
            vec3 c = mix(vec3(0.62, 0.33, 0.19), vec3(1.0, 0.78, 0.56), a) * mix(0.06, 1.35, lit);
            gl_FragColor = vec4(air(c, vW.y), a * 0.92 * smoothstep(-30.0, 40.0, vW.y + 30.0));
          }`,
      }),
    );
    ring.renderOrder = 1;
    group.add(ball, ring);
    group.quaternion.copy(tilt);
    group.position.set(62, 92, -430);
    shared.centre.value.copy(group.position);
    this.scene.add(group);

    const rock = new MeshStandardMaterial({ color: '#c98a66', roughness: 1 });
    for (const [size, r, a, v] of [
      [5.4, 205, 2.75, 0.012],
      [2.6, 150, 0.9, 0.02],
    ]) {
      const moon = new Mesh(new IcosahedronGeometry(size, 5), rock);
      this.scene.add(moon);
      this.moons.push({ mesh: moon, r, v, a });
    }
    return { group, skin };
  }

  private groundMaterial(color: string): MeshStandardMaterial {
    const m = new MeshStandardMaterial({ color, roughness: 1 });
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWorld;')
        .replace(
          '#include <project_vertex>',
          `vec4 wp = vec4(transformed, 1.0);
           #ifdef USE_INSTANCING
             wp = instanceMatrix * wp;
           #endif
           vWorld = (modelMatrix * wp).xyz;
           #include <project_vertex>`,
        );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vWorld;\n${NOISE}\n${hazeGlsl}`)
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
           {
             // Wind ripples in the sand, finer grain close by.
             vec2 q = vWorld.xz;
             float w = sin(q.x * 5.2 + q.y * 2.4 + vnoise(q * 0.7) * 5.0) * exp(-length(vWorld - cameraPosition) * 0.05);
             float g = vnoise(q * 15.0) - 0.5;
             normal = normalize(normal + (viewMatrix * vec4(0.16 * w + 0.16 * g, 0.0, 0.07 * w + 0.12 * g, 0.0)).xyz);
           }`,
        )
        .replace(
          '#include <opaque_fragment>',
          `vec3 toEye = vWorld - cameraPosition;
           outgoingLight *= 0.82 + 0.36 * fbm(vWorld.xz * 0.16 + vWorld.y * 0.3);
           outgoingLight = haze(outgoingLight, length(toEye), normalize(toEye));
           #include <opaque_fragment>`,
        );
    };
    return m;
  }

  private addGround(): void {
    const geo = new PlaneGeometry(340, 260, 260, 220);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -118);
    const p = geo.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setY(i, ground(p.getX(i), p.getZ(i)));
    geo.computeVertexNormals();
    this.scene.add(new Mesh(geo, this.groundMaterial('#b4532b')));
  }

  private addRocks(): void {
    const rnd = seeded(7);
    /** A boulder: an icosahedron pushed in and out, flattened underneath. */
    const boulder = (seed: number, detail: number, tall: number): IcosahedronGeometry => {
      const r = seeded(seed);
      const dirs = Array.from({ length: 12 }, () => new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize());
      const cuts = dirs.map(() => 0.62 + r() * 0.3);
      const geo = new IcosahedronGeometry(1, detail);
      const p = geo.getAttribute('position') as BufferAttribute;
      const v = new Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        // Planes slice the ball: facets like broken stone.
        dirs.forEach((d, k) => {
          const over = v.dot(d) - cuts[k];
          if (over > 0) v.addScaledVector(d, -over * 0.92);
        });
        p.setXYZ(i, v.x, v.y * tall, v.z);
      }
      geo.computeVertexNormals();
      return geo;
    };
    const stone = this.groundMaterial('#8f4226');
    const m = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    for (let k = 0; k < 4; k++) {
      const n = 46;
      const mesh = new InstancedMesh(boulder(20 + k, 3, 0.8), stone, n);
      for (let i = 0; i < n; i++) {
        const z = -7 - rnd() ** 1.6 * 110;
        let x = (rnd() - 0.5) * (14 + -z * 1.5);
        if (Math.abs(x) < 2.2 && z > -16) x += Math.sign(x || 1) * 3;
        const s = 0.12 + rnd() ** 3 * 1.7 + (rnd() > 0.93 ? 1.6 : 0);
        m.compose(new Vector3(x, ground(x, z) + s * 0.18, z), q.setFromAxisAngle(up, rnd() * 6), new Vector3(s * (0.8 + rnd() * 0.6), s, s));
        mesh.setMatrixAt(i, m);
      }
      mesh.frustumCulled = false;
      this.scene.add(mesh);
    }
    // Three tall stacks and an arch give the middle distance a scale.
    const stack = (x: number, z: number, r: number, h: number, seed: number): void => {
      const s = new Mesh(boulder(seed, 5, 1), stone);
      s.scale.set(r, h, r * 0.9);
      s.position.set(x, ground(x, z) + h * 0.45, z);
      s.rotation.y = seed;
      this.scene.add(s);
    };
    stack(-15, -36, 3.4, 8.5, 41);
    stack(-20.5, -41, 4.6, 5.2, 42);
    stack(-9.8, -33, 1.6, 3.1, 43);
    stack(25, -62, 5, 9, 44);
    stack(31, -66, 6, 5.5, 45);
    const arch: Mesh[] = [];
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12) * Math.PI;
      const s = new Mesh(boulder(60 + i, 3, 1), stone);
      const r = 1.7 + Math.abs(Math.cos(a)) * 1.2;
      s.scale.set(r, r * 1.1, r);
      s.position.set(13 + Math.cos(a) * 6.2, ground(13, -44) + Math.sin(a) * 8.2, -44 + Math.cos(a) * 2);
      s.rotation.set(i, i * 2, 0);
      arch.push(s);
    }
    this.scene.add(...arch);
  }

  private addDust(): Points<BufferGeometry, ShaderMaterial> {
    const n = 700;
    const rnd = seeded(3);
    const seed = new Float32Array(n * 3).map(() => rnd());
    const geo = new BufferGeometry();
    geo.setAttribute('position', new BufferAttribute(seed, 3));
    const dust = new Points(
      geo,
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { drift: { value: 0 }, time: { value: 0 } },
        vertexShader: /* glsl */ `uniform float drift, time; varying float vA;
          void main() {
            vec3 p = position;
            float z = 2.0 - p.z * 30.0;
            float x = mod(p.x * 34.0 + drift * (0.6 + p.y), 34.0) - 17.0;
            float y = 0.1 + p.y * p.y * 7.0 + sin(time * 0.6 + p.x * 40.0) * 0.25;
            vec4 v = viewMatrix * vec4(x, y, z, 1.0);
            vA = smoothstep(30.0, 6.0, -v.z) * smoothstep(0.6, 2.4, -v.z) * (0.25 + 0.5 * fract(p.x * 77.0));
            gl_PointSize = min(9.0, (14.0 + 26.0 * fract(p.y * 91.0)) / -v.z);
            gl_Position = projectionMatrix * v;
          }`,
        fragmentShader: /* glsl */ `varying float vA; void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(1.0, 0.66, 0.38, vA * smoothstep(0.5, 0.1, d)); }`,
      }),
    );
    dust.frustumCulled = false;
    dust.renderOrder = 6;
    this.scene.add(dust);
    return dust;
  }

  /** Sheets of blowing sand between the dunes. */
  private addVeils(): void {
    [14, 27, 46].forEach((d, i) => {
      const veil = new Mesh(
        new PlaneGeometry(d * 4, 5 + i * 3),
        new ShaderMaterial({
          transparent: true,
          depthWrite: false,
          uniforms: { drift: { value: 0 }, amount: { value: 0.42 } },
          vertexShader: /* glsl */ `varying vec2 vUv; varying vec2 vP; void main() { vUv = uv; vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: /* glsl */ `${NOISE} uniform float drift, amount; varying vec2 vUv; varying vec2 vP;
            void main() {
              float n = fbm(vec2(vP.x * 0.16 - drift * 0.16, vP.y * 0.5 + ${i}.0 * 7.0));
              float a = smoothstep(0.38, 0.9, n) * smoothstep(1.0, 0.1, vUv.y) * smoothstep(0.0, 0.15, vUv.y);
              gl_FragColor = vec4(${HAZE.r.toFixed(3)} * 1.3, ${HAZE.g.toFixed(3)} * 1.5, ${HAZE.b.toFixed(3)} * 1.3, a * amount);
            }`,
        }),
      );
      veil.position.set(0, 1.6 + i, -d);
      veil.renderOrder = 4 - i;
      this.veils.push(veil);
      this.scene.add(veil);
    });
  }

  onImpact(strength: number): void {
    this.gust = 1 + strength;
  }

  update(dt: number, t: number, eye: Eye): void {
    this.camera.look(eye.x * 0.75, eye.y * 0.35);
    this.gust *= Math.exp(-dt * 0.8);
    this.drift += dt * (1.1 + this.gust * 5);
    this.dust.material.uniforms.drift.value = this.drift;
    this.dust.material.uniforms.time.value = t;
    for (const v of this.veils) {
      v.material.uniforms.drift.value = this.drift;
      v.material.uniforms.amount.value = 0.42 + this.gust * 0.22;
    }
    this.giantSkin.uniforms.time.value = t;
    const c = this.giant.position;
    for (const m of this.moons) {
      const a = m.a + t * m.v;
      m.mesh.position.set(c.x + Math.cos(a) * m.r, c.y + Math.sin(a) * m.r * 0.16 + 18, c.z + 60 + Math.sin(a) * m.r * 0.5);
    }
  }
}
