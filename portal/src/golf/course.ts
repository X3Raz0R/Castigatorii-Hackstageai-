/** The small planet with the three courses on it, one behind the other: the next tee is a walk ahead. */
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three';
import { NOISE, painted, seeded } from '../worlds/kit.ts';
import { HOLES, LAWN_R, TEE, moonAt } from './holes.ts';
import type { Hole } from './holes.ts';
import { CUP_R, height, lawn } from './physics.ts';

export const PLANET_R = 16;
/** The point of a course that sits on the planet's top. */
const TOP_Y = 4.4;
export const THIRD = (Math.PI * 2) / HOLES.length;

export const UP = new Vector3(0, 1, 0);
const FACE = new Vector3(0, 0, 1);

/** Wraps a point of the flat course over the top of the planet. */
export function wrap(x: number, y: number, h: number, out = new Vector3()): Vector3 {
  const a = x / PLANET_R;
  const b = (y - TOP_Y) / PLANET_R;
  return out.set(Math.sin(a), Math.cos(a) * Math.cos(b), -Math.cos(a) * Math.sin(b)).multiplyScalar(PLANET_R + h);
}

/** How far a direction from the planet's centre is from the nearest course's middle line, metres. */
function fromLawns(v: Vector3): number {
  const x = Math.asin(Math.max(-1, Math.min(1, v.x))) * PLANET_R;
  if (Math.abs(x) > 7) return 9;
  const b = Math.atan2(-v.z, v.y);
  let best = Infinity;
  HOLES.forEach((hole, i) => {
    const bi = Math.atan2(Math.sin(b - i * THIRD), Math.cos(b - i * THIRD));
    best = Math.min(best, lawn(hole, x, bi * PLANET_R + TOP_Y).d);
  });
  return best;
}

const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));

export function makeSky(): Mesh {
  const sky = new Mesh(
    new SphereGeometry(300, 24, 16),
    new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      vertexShader: /* glsl */ `varying vec3 vD; void main() { vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `${NOISE} varying vec3 vD;
        void main() {
          vec3 d = normalize(vD - cameraPosition);
          vec3 c = vec3(0.022, 0.012, 0.022) + vec3(0.07, 0.024, 0.045) * fbm(d.xy * 3.0 + d.z * 2.0);
          vec2 g = vec2(atan(d.x, -d.z) * 90.0, d.y * 100.0);
          vec2 id = floor(g);
          float s = step(0.93, h21(id)) * (1.0 - smoothstep(0.03, 0.10 + 0.14 * h21(id + 3.0), length(fract(g) - 0.5)));
          c += s * vec3(1.0, 0.9, 0.82) * (0.4 + h21(id + 8.0));
          // Air: how high above the ground this ray passes.
          float air = max(0.0, length(cross(cameraPosition, d)) - ${PLANET_R.toFixed(1)});
          c += vec3(1.0, 0.42, 0.34) * 0.75 * exp(-air * 1.5) + vec3(0.42, 0.13, 0.24) * 0.5 * exp(-air * 0.38);
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  sky.renderOrder = -20;
  return sky;
}

/** A neighbour with a ring, far behind the horizon. */
export function makeNeighbour(): Group {
  const far = new Group();
  const skin = painted(64, 256, (g) => {
    const tints = ['#e2a678', '#f3d2a8', '#c9744c', '#eabd90', '#d88d60', '#f6dfbd'];
    for (let y = 0; y < 256; y += 1) {
      g.fillStyle = tints[Math.floor(Math.abs(Math.sin(y * 0.055) * 3 + Math.sin(y * 0.17))) % tints.length];
      g.fillRect(0, y, 64, 1);
    }
  });
  far.add(new Mesh(new SphereGeometry(5.5, 48, 32), new MeshStandardMaterial({ map: skin, roughness: 1 })));
  const ring = new Mesh(new RingGeometry(7.2, 10.4, 96), new MeshBasicMaterial({ color: '#b08d75', side: DoubleSide, transparent: true, opacity: 0.75 }));
  ring.rotation.x = Math.PI / 2;
  far.add(ring);
  far.rotation.set(0.95, 0, 0.42);
  return far;
}

export interface CourseParts {
  group: Group;
  cloth: Mesh<PlaneGeometry, ShaderMaterial>;
  stones: Mesh[];
  moon: Mesh | null;
}

export class Course {
  /** Turn it round x by THIRD per hole: that hole comes to the top. */
  readonly planet = new Group();
  readonly parts: CourseParts[];

  constructor() {
    this.planet.add(this.soil(), this.rocks());
    this.parts = HOLES.map((hole, i) => {
      const parts = this.course(hole, i);
      parts.group.rotation.x = -i * THIRD;
      this.planet.add(parts.group);
      return parts;
    });
  }

  private soil(): Mesh {
    const rnd = seeded(11);
    const craters = Array.from({ length: 130 }, () => ({
      d: new Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(),
      r: 0.035 + rnd() ** 2 * 0.13,
    })).filter(({ d, r }) => fromLawns(d) > LAWN_R + 0.4 + r * PLANET_R * 1.35);
    // Its poles lie at the sides, away from the courses.
    const geo = new SphereGeometry(1, 360, 200).rotateZ(Math.PI / 2);
    const p = geo.getAttribute('position') as BufferAttribute;
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      let h = -0.13 + 0.06 * Math.sin(v.x * 14 + v.z * 11) + 0.045 * Math.sin(v.z * 23 - v.y * 17);
      for (const c of craters) {
        const k = v.distanceTo(c.d) / c.r;
        if (k < 1.5) h += c.r * PLANET_R * (k < 1 ? 0.26 * (k * k - 0.72) : 0.073 * (1 - (k - 1) / 0.5));
      }
      // Sunk under the lawn, or it would show through the cup and the crater.
      h -= 0.9 * clamp((LAWN_R + 0.1 - fromLawns(v)) / 0.5);
      v.multiplyScalar(PLANET_R + h);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    geo.computeVertexNormals();
    const soil = new Mesh(geo, new MeshStandardMaterial({ color: '#c08a86', roughness: 1 }));
    soil.receiveShadow = true;
    return soil;
  }

  private rocks(): InstancedMesh {
    const rnd = seeded(5);
    const geo = new IcosahedronGeometry(1, 2);
    const p = geo.getAttribute('position') as BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const k = 1 + 0.16 * Math.sin(p.getX(i) * 4 + p.getY(i) * 3) + 0.1 * Math.sin(p.getZ(i) * 6);
      p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.78, p.getZ(i) * k);
    }
    geo.computeVertexNormals();
    const n = 260;
    const rocks = new InstancedMesh(geo, new MeshStandardMaterial({ color: '#94696c', roughness: 1 }), n);
    const m = new Matrix4();
    const q = new Quaternion();
    for (let i = 0; i < n; i++) {
      const s = 0.07 + rnd() ** 3 * 0.6;
      const d = new Vector3();
      do {
        const a = rnd() * Math.PI * 2;
        const x = (rnd() - 0.5) * 1.5;
        d.set(Math.sin(x), Math.cos(x) * Math.cos(a), Math.cos(x) * Math.sin(a));
      } while (fromLawns(d) < LAWN_R + 0.5 + s);
      q.setFromUnitVectors(UP, d).multiply(new Quaternion().setFromAxisAngle(UP, rnd() * 6));
      rocks.setMatrixAt(i, m.compose(d.multiplyScalar(PLANET_R + s * 0.15 - 0.12), q, new Vector3(s, s, s)));
    }
    rocks.castShadow = rocks.receiveShadow = true;
    rocks.frustumCulled = false;
    return rocks;
  }

  private course(hole: Hole, index: number): CourseParts {
    const group = new Group();
    const { cup, crater } = hole;

    const nx = 110;
    const ny = 220;
    const long = cup.y + 5.6;
    const geo = new PlaneGeometry(1, 1, nx, ny);
    const p = geo.getAttribute('position') as BufferAttribute;
    const flat = new Float32Array(p.count * 3);
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) * 7.6;
      const y = (p.getY(i) + 0.5) * long - 2.8;
      const { d } = lawn(hole, x, y);
      const drop = Math.max(0, d - LAWN_R - 0.24) * 2;
      let h = height(hole, x, y) - drop;
      if (crater) {
        const c = Math.hypot(x - crater.x, y - crater.y) / crater.r;
        h += c < 1 ? -0.62 * (1 - c * c) : 0.07 * Math.max(0, 1 - (c - 1) / 0.35);
      }
      wrap(x, y, h, v);
      p.setXYZ(i, v.x, v.y, v.z);
      flat.set([x, y, d], i * 3);
    }
    geo.setAttribute('flat3', new BufferAttribute(flat, 3));
    geo.computeVertexNormals();
    const grass = new MeshStandardMaterial({ roughness: 0.92 });
    const pit = new Vector3(crater?.x ?? 99, crater?.y ?? 99, crater?.r ?? 0.01);
    const flag = new Vector3(cup.x, cup.y, 0);
    grass.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { pit: { value: pit }, flagAt: { value: flag } });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 flat3; varying vec3 vFlat;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlat = flat3;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vFlat; uniform vec3 pit, flagAt;\n${NOISE}`)
        .replace(
          '#include <color_fragment>',
          `{
             float d = vFlat.z;
             if (d > ${(LAWN_R + 0.14).toFixed(2)}) discard;
             // Mown in bands, so a hill shows in how they bend.
             float band = smoothstep(-0.06, 0.06, sin(vFlat.y * 3.9));
             vec3 g = mix(vec3(0.070, 0.300, 0.105), vec3(0.125, 0.415, 0.140), band);
             // Finer round the flag, rougher along the kerb.
             float toFlag = length(vFlat.xy - flagAt.xy);
             g = mix(vec3(0.17, 0.50, 0.19), g, smoothstep(1.25, 1.32, toFlag));
             float rough = smoothstep(${(LAWN_R - 0.42).toFixed(2)}, ${(LAWN_R - 0.3).toFixed(2)}, d + 0.10 * vnoise(vFlat.xy * 7.0));
             g = mix(g, vec3(0.045, 0.215, 0.085), rough);
             // Blades: long noise along the cut, finer across it, faded where pixels are larger than grass.
             float near = clamp(1.4 - fwidth(vFlat.x) * 22.0, 0.0, 1.0);
             g *= mix(1.0, 0.62 + 0.76 * vnoise(vFlat.xy * vec2(70.0, 24.0)), 0.75 * near);
             g *= 0.88 + 0.24 * vnoise(vFlat.xy * 2.3);
             g *= 1.0 - 0.45 * smoothstep(${(LAWN_R - 0.16).toFixed(2)}, ${(LAWN_R + 0.01).toFixed(2)}, d);
             float c = length(vFlat.xy - pit.xy) / pit.z;
             vec3 dust = vec3(0.52, 0.27, 0.23) * (0.55 + 0.45 * smoothstep(0.3, 1.0, c));
             g = mix(dust, g, smoothstep(1.10, 1.22, c + 0.10 * vnoise(vFlat.xy * 9.0)));
             diffuseColor.rgb = g;
           }`,
        );
    };
    const mesh = new Mesh(geo, grass);
    mesh.receiveShadow = mesh.castShadow = true;
    group.add(mesh, this.kerb(hole));

    const onGround = (m: Mesh, x: number, y: number, h: number): void => {
      wrap(x, y, height(hole, x, y) + h, m.position);
      m.quaternion.setFromUnitVectors(FACE, m.position.clone().normalize());
      group.add(m);
    };
    onGround(new Mesh(new CircleGeometry(CUP_R, 40), new MeshBasicMaterial({ color: '#0d0708' })), cup.x, cup.y, 0.014);
    onGround(new Mesh(new RingGeometry(CUP_R, CUP_R + 0.06, 48), new MeshBasicMaterial({ color: '#fff6f2' })), cup.x, cup.y, 0.02);
    onGround(new Mesh(new RingGeometry(0.36, 0.41, 48), new MeshBasicMaterial({ color: '#cfe8cf' })), TEE.x, TEE.y, 0.016);

    group.add(this.tufts(hole, index));

    // ── what stands in the way ──
    const pink = new MeshStandardMaterial({ color: '#ff8fc0', roughness: 0.35 });
    const cream = new MeshStandardMaterial({ color: '#fff3ea', roughness: 0.5 });
    const stones = hole.bumpers.map((b) => {
      const m = new Mesh(new SphereGeometry(b.r, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.15, 1), pink);
      const band = new Mesh(new TorusGeometry(b.r, 0.055, 12, 40).rotateX(Math.PI / 2), cream);
      band.position.y = 0.06;
      m.add(band);
      m.castShadow = true;
      wrap(b.x, b.y, height(hole, b.x, b.y), m.position);
      m.quaternion.setFromUnitVectors(UP, m.position.clone().normalize());
      group.add(m);
      return m;
    });
    let moon: Mesh | null = null;
    if (hole.moon) {
      const rnd = seeded(3);
      const skin = painted(512, 256, (g) => {
        g.fillStyle = '#e9e2ee';
        g.fillRect(0, 0, 512, 256);
        for (let i = 0; i < 60; i++) {
          const r = 4 + rnd() ** 2 * 26;
          const x = rnd() * 512;
          const y = 30 + rnd() * 196;
          g.fillStyle = `rgba(150,136,164,${0.35 + rnd() * 0.4})`;
          g.beginPath();
          g.arc(x, y, r, 0, 7);
          g.fill();
        }
      });
      moon = new Mesh(new SphereGeometry(hole.moon.r, 40, 28), new MeshStandardMaterial({ map: skin, roughness: 0.9, emissive: '#6b5f80', emissiveIntensity: 0.35 }));
      moon.castShadow = true;
      group.add(moon);
      // The line it runs on tells where it will be.
      const rail = new InstancedMesh(new CircleGeometry(0.035, 12), new MeshBasicMaterial({ color: '#f3e9f6' }), 17);
      const m = new Matrix4();
      for (let i = 0; i < 17; i++) {
        const x = hole.moon.x + hole.moon.swing * (i / 8 - 1);
        const at = wrap(x, hole.moon.y, height(hole, x, hole.moon.y) + 0.025);
        rail.setMatrixAt(i, m.compose(at, new Quaternion().setFromUnitVectors(FACE, at.clone().normalize()), new Vector3(1, 1, 1)));
      }
      rail.frustumCulled = false;
      group.add(rail);
    }

    // A small portal of its own stands by every course.
    const gate = new Group();
    const steel = new MeshStandardMaterial({ color: '#d9cfcd', roughness: 0.5 });
    const ring = new Mesh(new TorusGeometry(0.78, 0.13, 20, 60), steel);
    const film = new Mesh(new CircleGeometry(0.72, 40), new MeshBasicMaterial({ color: ['#f2b58a', '#ff9ecb', '#9fd0ff'][index], side: DoubleSide }));
    ring.position.y = film.position.y = 0.92;
    gate.add(ring, film, new Mesh(new CylinderGeometry(0.42, 0.5, 0.14, 24), steel));
    wrap(cup.x - 3.5, cup.y - 1.2, -0.08, gate.position);
    gate.quaternion.setFromUnitVectors(UP, gate.position.clone().normalize()).multiply(new Quaternion().setFromAxisAngle(UP, 0.5));
    gate.traverse((o) => {
      o.castShadow = true;
    });
    group.add(gate);

    const { post, cloth } = makeFlag();
    wrap(cup.x, cup.y, height(hole, cup.x, cup.y), post.position);
    post.quaternion.setFromUnitVectors(UP, post.position.clone().normalize());
    group.add(post);
    return { group, cloth, stones, moon };
  }

  /** A round stone edge along the line where the ball bounces. */
  private kerb(hole: Hole): Mesh {
    const { middle } = hole;
    const r = LAWN_R + 0.11;
    const way = middle.map((_, i) => {
      const a = middle[Math.max(0, i - 1)];
      const b = middle[Math.min(middle.length - 1, i + 1)];
      return Math.atan2(b.x - a.x, b.y - a.y);
    });
    const around: [number, number][] = middle.map((m, i) => [m.x - Math.cos(way[i]) * r, m.y + Math.sin(way[i]) * r]);
    const cap = (i: number, from: number): void => {
      for (let k = 1; k < 12; k++) {
        const a = way[i] + from + (k / 12) * Math.PI;
        around.push([middle[i].x + Math.sin(a) * r, middle[i].y + Math.cos(a) * r]);
      }
    };
    cap(middle.length - 1, -Math.PI / 2);
    for (let i = middle.length - 1; i >= 0; i--) around.push([middle[i].x + Math.cos(way[i]) * r, middle[i].y - Math.sin(way[i]) * r]);
    cap(0, Math.PI / 2);
    const curve = new CatmullRomCurve3(around.map(([x, y]) => wrap(x, y, height(hole, x, y) + 0.03)), true);
    const mesh = new Mesh(new TubeGeometry(curve, 320, 0.14, 12, true), new MeshStandardMaterial({ color: '#f6e3d6', roughness: 0.75 }));
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }

  /** Long grass outside the kerb. */
  private tufts(hole: Hole, index: number): InstancedMesh {
    const blade = new BufferGeometry();
    const pts: number[] = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      pts.push(c * 0.3 - s * 0.16, 0, s * 0.3 + c * 0.16, c * 0.3 + s * 0.16, 0, s * 0.3 - c * 0.16, c * 0.75, 0.8 + (i % 3) * 0.2, s * 0.75);
    }
    blade.setAttribute('position', new BufferAttribute(new Float32Array(pts), 3));
    // All lit like the ground they stand on.
    blade.setAttribute('normal', new BufferAttribute(new Float32Array(pts.map((_, i) => (i % 3 === 1 ? 1 : 0))), 3));
    const grass = new MeshStandardMaterial({ side: DoubleSide, roughness: 1 });
    grass.onBeforeCompile = (s) => {
      // Both sides of a blade face the sky, or half of them would be black.
      s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    };
    const n = 620;
    const mesh = new InstancedMesh(blade, grass, n);
    const rnd = seeded(40 + index);
    const m = new Matrix4();
    const tint = new Color();
    for (let i = 0; i < n; i++) {
      let x = 0;
      let y = 0;
      let d = 0;
      do {
        x = (rnd() - 0.5) * 8;
        y = rnd() * (hole.cup.y + 6) - 3;
        d = lawn(hole, x, y).d;
      } while (d < LAWN_R + 0.33 || d > LAWN_R + 0.42 + rnd() ** 3 * 1.1);
      const s = 0.11 + rnd() * 0.13;
      const at = wrap(x, y, -0.14);
      const q = new Quaternion().setFromUnitVectors(UP, at.clone().normalize()).multiply(new Quaternion().setFromAxisAngle(UP, rnd() * 6));
      mesh.setMatrixAt(i, m.compose(at, q, new Vector3(s, s * (0.9 + rnd()), s)));
      mesh.setColorAt(i, tint.setRGB(0.08 + rnd() * 0.1, 0.3 + rnd() * 0.16, 0.1 + rnd() * 0.05));
    }
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }

  /** Every frame: flags, the moon, stones that were just hit. */
  move(index: number, t: number, clock: number, dt: number, party: boolean): void {
    const { cloth, moon, stones } = this.parts[index];
    cloth.material.uniforms.time.value = t;
    cloth.material.uniforms.party.value = party ? 1 : 0;
    for (const s of stones) s.scale.setScalar(1 + (s.scale.x - 1) * Math.exp(-dt * 7));
    const hole = HOLES[index];
    if (moon && hole.moon) {
      const at = moonAt(hole, clock);
      wrap(at.x, at.y, height(hole, at.x, at.y) + hole.moon.r * 0.94, moon.position);
      moon.rotation.z = -(at.x - hole.moon.x) / hole.moon.r;
    }
  }
}

function makeFlag(): { post: Group; cloth: Mesh<PlaneGeometry, ShaderMaterial> } {
  const post = new Group();
  const pole = new Mesh(new CylinderGeometry(0.032, 0.04, 2.5, 12), new MeshStandardMaterial({ color: '#fbf6f4', roughness: 0.5 }));
  pole.position.y = 1.25;
  pole.castShadow = true;
  const cloth = new Mesh(
    new PlaneGeometry(1.25, 0.8, 24, 8),
    new ShaderMaterial({
      side: DoubleSide,
      uniforms: { time: { value: 0 }, party: { value: 0 } },
      vertexShader: /* glsl */ `uniform float time, party; varying float vS; varying vec2 vUv;
        void main() {
          vUv = uv; vec3 p = position; float k = uv.x;
          float w = k * 7.0 - time * (5.0 + party * 5.0);
          p.z += sin(w) * 0.1 * k; p.y += cos(w * 0.7) * 0.035 * k;
          vS = cos(w) * k;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `varying float vS; varying vec2 vUv;
        void main() {
          if (abs(vUv.y - 0.5) > 0.5 * (1.0 - vUv.x * 0.96)) discard;
          gl_FragColor = vec4(vec3(1.0, 0.11, 0.36) * (1.05 + vS * 0.35), 1.0);
        }`,
    }),
  );
  cloth.position.set(0.64, 2.08, 0);
  post.add(pole, cloth);
  return { post, cloth };
}
