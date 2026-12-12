import { ThreeCanvas } from '@remotion/three';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { Img, staticFile } from 'remotion';
import { CatmullRomCurve3, Color, DataTexture, DoubleSide, Matrix4, Quaternion, Shape, Vector3 } from 'three';
import type { InstancedMesh } from 'three';
import { C, hash } from '../theme';
import { Cam, texture } from './common';
import type { CamSpec, V3 } from './common';

/**
 * Nibiru at night, our own low-poly drawing. Positions are metres east / north of the
 * centre, from docs/venue-research.md, the same source the app's map uses.
 * World axes: x = east, y = up, z = south.
 */
export const at = (east: number, north: number, up = 0): V3 => [east, up, -north];

export const PORTALS = [
  { id: 'tokyo', name: 'Portal Tokyo', east: -145, north: 183, world: 'tokyo', turn: 3.75 },
  { id: 'berlin', name: 'Portal Berlin', east: 26, north: 16, world: 'planet', turn: 3.6 },
  { id: 'planet', name: 'Portal Planete', east: -120, north: -14, world: 'planet', turn: 3.9 },
  { id: 'rio', name: 'Portal Rio', east: 77, north: -200, world: 'tokyo', turn: 3.4 },
] as const;

/** Walk from the main stage lawn to Portal Tokyo. */
export const ROUTE: [number, number][] = [
  [-62, -96],
  [-72, -50],
  [-66, -8],
  [-58, 40],
  [-76, 84],
  [-104, 122],
  [-130, 152],
  [-141, 168],
];

const PLANETS: [number, number, number, string][] = [
  [-168, 14, 9, '#E0B070'],
  [-196, -8, 6, '#C9745A'],
  [-150, -30, 5, '#6FA3CF'],
  [-205, 34, 7.5, '#B58AA5'],
  [-178, -46, 4, '#D9C29A'],
  [-222, 8, 4.5, '#7FB3A6'],
  [-160, 46, 4, '#CF8F6A'],
  [-214, -38, 5.5, '#8C8FC4'],
];

interface Box {
  p: V3;
  size: V3;
  turn: number;
  color: string;
}

function Instances({ items, shape, emissive = 0 }: { items: Box[]; shape: 'box' | 'cone' | 'ball'; emissive?: number }) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new Matrix4();
    const q = new Quaternion();
    const up = new Vector3(0, 1, 0);
    items.forEach((b, i) => {
      q.setFromAxisAngle(up, b.turn);
      m.compose(new Vector3(...b.p), q, new Vector3(...b.size));
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, new Color(b.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [items]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, items.length]} castShadow={!emissive} receiveShadow={!emissive} frustumCulled={false}>
      {shape === 'box' ? <boxGeometry /> : shape === 'cone' ? <coneGeometry args={[0.5, 1, 7]} /> : <icosahedronGeometry args={[0.5, 1]} />}
      {emissive ? <meshBasicMaterial toneMapped={false} /> : <meshStandardMaterial roughness={0.9} flatShading />}
    </instancedMesh>
  );
}

const inArena = (e: number, n: number) => e > -178 && e < 14 && n > -200 && n < -58;

function useTown() {
  return useMemo(() => {
    const walls: Box[] = [];
    const windows: Box[] = [];
    const trees: Box[] = [];
    const tents: Box[] = [];
    const bulbs: Box[] = [];
    const tones = ['#4A3E42', '#3D3438', '#57474B', '#46393F', '#5E4B4A'];
    const lights = ['#FFD9A0', '#FFC58F', '#FFE6C2', '#FFB9A0'];
    let k = 1;
    const kiosk = (e: number, n: number, w: number, d: number, h: number, turn: number) => {
      k++;
      walls.push({ p: at(e, n, h / 2), size: [w, h, d], turn, color: tones[k % tones.length] });
      windows.push({ p: at(e, n, h * 0.42), size: [w * 0.86, h * 0.3, d + 0.5], turn, color: lights[k % lights.length] });
    };
    // Food row along the north promenade.
    for (let i = 0; i < 12; i++) kiosk(-40 + i * 11.6, 134 - i * 4.4 + Math.sin(i / 3) * 4, 9, 8, 4.5, 0.36);
    // Central cluster of shops, streets left open between the rows.
    for (let r = 0; r < 5; r++)
      for (let c = 0; c < 8; c++) {
        const e = -22 + c * 16 + hash(r * 9 + c) * 3;
        const n = -28 + r * 19 + hash(r + c * 5) * 3;
        if (Math.hypot(e - 26, n - 16) < 17 || hash(r * 31 + c * 7) < 0.14) continue;
        kiosk(e, n, 8 + hash(k) * 4, 7 + hash(k + 9) * 4, 3.5 + hash(k + 4) * 5, 0);
      }
    for (let i = 0; i < 9; i++) kiosk(118 - i * 1.2, 18 - i * 11, 8, 7, 4, 0.1);
    for (let i = 0; i < 4; i++) kiosk(-232 + i * 10, 186 + Math.sin(i) * 3, 7, 7, 4, 0);
    // Hype Play, the tall block and arena bars.
    kiosk(41, -150, 44, 30, 11, 0.1);
    kiosk(41, -46, 20, 34, 10, 0);
    kiosk(-168, -120, 12, 40, 6, 0);
    kiosk(4, -110, 10, 40, 6, 0);
    // Trees along paths, around lawns and by the planets.
    for (let i = 0; i < 520; i++) {
      const e = -262 + hash(i * 3.1) * 480;
      const n = -222 + hash(i * 7.7 + 2) * 448;
      if (inArena(e, n) || (e > -50 && e < 130 && n > -70 && n < 150) || Math.hypot(e + 185, n) < 60 || Math.hypot(e + 145, n - 175) < 34) continue;
      if (ROUTE.some(([re, rn]) => Math.hypot(e - re, n - rn) < 24) || Math.hypot(e + 152, n - 97) < 34 || e > 190 || (e > 105 && n > 0 && n < 80)) continue;
      const h = 6 + hash(i) * 7;
      trees.push({ p: at(e, n, h / 2), size: [h * 0.62, h, h * 0.62], turn: i, color: ['#2E4A3A', '#274134', '#36543F'][i % 3] });
    }
    for (let i = 0; i < 620; i++) {
      const e = -330 + (i % 31) * 16.5 + hash(i) * 5;
      const n = 262 + Math.floor(i / 31) * 10 + hash(i + 3) * 3;
      tents.push({ p: at(e, n, 1.6), size: [5.4, 3.2, 5.4], turn: hash(i) * 3, color: ['#6B4A52', '#4F5A63', '#7A5A4A', '#4A4F46', '#8A6A5A'][i % 5] });
    }
    // Promenade lamps.
    for (let i = 0; i < 46; i++) {
      const t = i / 45;
      const e = -135 + t * 300;
      bulbs.push({ p: at(e, 164 - t * 96 + Math.sin(t * 6) * 12, 5), size: [1.5, 1.5, 1.5], turn: 0, color: '#FFE2B8' });
      bulbs.push({ p: at(205 + Math.sin(i) * 2, -210 + i * 9.2, 4), size: [1.4, 1.4, 1.4], turn: 0, color: '#FFD3A8' });
    }
    return { walls, windows, trees, tents, bulbs };
  }, []);
}

function Disc({ e, n, r, color, y = 0.15 }: { e: number; n: number; r: number; color: string; y?: number }) {
  return (
    <mesh position={at(e, n, y)} rotation-x={-Math.PI / 2} receiveShadow>
      <circleGeometry args={[r, 64]} />
      <meshStandardMaterial color={color} roughness={1} />
    </mesh>
  );
}

function Path({ points, width, color, y, t = 1 }: { points: [number, number][]; width: number; color: string; y: number; t?: number }) {
  const shape = useMemo(() => {
    const curve = new CatmullRomCurve3(points.map(([e, n]) => new Vector3(e, n, 0)));
    const pts = curve.getSpacedPoints(90).slice(0, Math.max(2, Math.round(90 * t)));
    const L: [number, number][] = [];
    const Rr: [number, number][] = [];
    pts.forEach((p, i) => {
      const q = pts[Math.min(i + 1, pts.length - 1)];
      const o = pts[Math.max(i - 1, 0)];
      const d = Math.hypot(q.x - o.x, q.y - o.y) || 1;
      const nx = (-(q.y - o.y) / d) * (width / 2);
      const ny = ((q.x - o.x) / d) * (width / 2);
      L.push([p.x + nx, p.y + ny]);
      Rr.unshift([p.x - nx, p.y - ny]);
    });
    const sh = new Shape();
    [...L, ...Rr].forEach(([x, yy], i) => (i ? sh.lineTo(x, yy) : sh.moveTo(x, yy)));
    return sh;
  }, [points, width, t]);
  return (
    <mesh position={[0, y, 0]} rotation-x={-Math.PI / 2} receiveShadow>
      <shapeGeometry args={[shape]} />
      <meshStandardMaterial color={color} roughness={1} side={DoubleSide} />
    </mesh>
  );
}

function Wheel({ turn }: { turn: number }) {
  const r = 25;
  return (
    <group position={at(-152, 97, 29)} rotation-y={0.5}>
      <group rotation-z={turn}>
        <mesh>
          <torusGeometry args={[r, 0.75, 8, 72]} />
          <meshBasicMaterial color="#FFE9F3" />
        </mesh>
        <mesh>
          <torusGeometry args={[r * 0.86, 0.3, 6, 72]} />
          <meshBasicMaterial color="#D9B8C6" />
        </mesh>
        {Array.from({ length: 9 }, (_, i) => (
          <mesh key={i} rotation-z={(i / 9) * Math.PI}>
            <boxGeometry args={[r * 2, 0.28, 0.28]} />
            <meshBasicMaterial color="#A98D98" />
          </mesh>
        ))}
        {Array.from({ length: 18 }, (_, i) => {
          const a = (i / 18) * Math.PI * 2;
          return (
            <mesh key={i} position={[Math.cos(a) * r, Math.sin(a) * r, 0]} rotation-z={-turn}>
              <boxGeometry args={[3, 3, 3]} />
              <meshBasicMaterial color={i % 3 ? '#FFE9F3' : '#F2C9A0'} />
            </mesh>
          );
        })}
      </group>
      {[-1, 1].map((d) => (
        <mesh key={d} position={[d * 7, -14.5, 0]} rotation-z={d * 0.45}>
          <boxGeometry args={[1.3, 32, 1.3]} />
          <meshStandardMaterial color="#8A787F" />
        </mesh>
      ))}
    </group>
  );
}

/** Beams fade out towards the sky. */
const beamFade = (() => {
  const data = new Uint8Array(64 * 4);
  for (let i = 0; i < 64; i++) data.fill(Math.round(255 * (1 - i / 63) ** 1.6), i * 4, i * 4 + 4);
  const t = new DataTexture(data, 1, 64);
  t.needsUpdate = true;
  return t;
})();

function Stage({ e, n, w, h, turn, f }: { e: number; n: number; w: number; h: number; turn: number; f: number }) {
  return (
    <group position={at(e, n)} rotation-y={turn}>
      <mesh position={[0, h / 2, 0]} castShadow>
        <boxGeometry args={[w, h, w * 0.5]} />
        <meshStandardMaterial color="#241C1F" roughness={0.8} />
      </mesh>
      <mesh position={[0, h * 0.5, w * 0.251]}>
        <planeGeometry args={[w * 0.84, h * 0.66]} />
        <meshBasicMaterial color="#F3C6DA" />
      </mesh>
      <mesh position={[0, h * 0.5, w * 0.253]}>
        <ringGeometry args={[h * 0.2, h * 0.24, 64]} />
        <meshBasicMaterial color="#FFF7FA" />
      </mesh>
      {[-1, 1].map((d) => (
        <mesh key={d} position={[d * w * 0.55, h * 0.58, 0]} castShadow>
          <boxGeometry args={[w * 0.08, h * 1.16, w * 0.3]} />
          <meshStandardMaterial color="#1A1416" />
        </mesh>
      ))}
      {[-0.4, -0.2, 0, 0.2, 0.4].map((x, i) => {
        const L = 92;
        return (
          <group key={x} position={[x * w, h, 0]} rotation={[0.35 + Math.sin(f * 0.02 + i) * 0.12, 0, -x * 0.9 + Math.sin(f * 0.027 + i * 2) * 0.14]}>
            <mesh position={[0, L / 2, 0]}>
              <cylinderGeometry args={[4.2, 0.5, L, 20, 1, true]} />
              <meshBasicMaterial color="#FFDCEB" alphaMap={beamFade} transparent opacity={0.24} depthWrite={false} side={DoubleSide} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

const PR = 11;
function PortalRing({ e, n, turn, map }: { e: number; n: number; turn: number; map: import('three').Texture }) {
  return (
    <group position={at(e, n, PR + 1.2)} rotation-y={turn}>
      <mesh castShadow>
        <torusGeometry args={[PR, 1.05, 16, 80]} />
        <meshStandardMaterial color="#2A2225" roughness={0.5} />
      </mesh>
      <mesh position-z={0.5}>
        <torusGeometry args={[PR - 0.7, 0.32, 10, 80]} />
        <meshBasicMaterial color={C.text} />
      </mesh>
      <mesh position-z={0.2}>
        <circleGeometry args={[PR - 0.6, 64]} />
        <meshBasicMaterial map={map} toneMapped={false} side={DoubleSide} />
      </mesh>
      <mesh position-y={-PR - 0.2} castShadow>
        <boxGeometry args={[11, 2.4, 5]} />
        <meshStandardMaterial color="#2A2225" />
      </mesh>
    </group>
  );
}

const SEA_LINES: Box[] = Array.from({ length: 260 }, (_, i) => ({
  p: at(262 + hash(i) * 620, -520 + hash(i + 50) * 1100, 0.3),
  size: [1.1, 0.1, 8 + hash(i + 7) * 34],
  turn: 0.08,
  color: ['#34505C', '#2A4450', '#46626B'][i % 3],
}));

/** `route` 0..1 draws the pink walking path. `frame` drives wheel, sea and stage lights. */
export function NibiruCanvas({ width, height, cam, frame, route = 0 }: { width: number; height: number; cam: CamSpec; frame: number; route?: number }) {
  const town = useTown();
  const sea = useMemo(
    () => SEA_LINES.map((l, i) => ({ ...l, p: [l.p[0] + Math.sin(frame * 0.02 + i) * 3, l.p[1], l.p[2]] as V3 })),
    [frame],
  );
  const dashes = useMemo(() => {
    const curve = new CatmullRomCurve3(ROUTE.map(([e, n]) => new Vector3(...at(e, n, 1.6))));
    const n = 38;
    return Array.from({ length: n }, (_, i) => {
      const p = curve.getPointAt((i + 0.5) / n);
      const d = curve.getTangentAt((i + 0.5) / n);
      return { p, a: Math.atan2(d.x, d.z) };
    });
  }, []);
  return (
    <ThreeCanvas width={width} height={height} shadows="percentage" gl={{ antialias: true }} dpr={1}>
      <Cam spec={cam} />
      <color attach="background" args={['#121016']} />
      <fog attach="fog" args={['#121016', 520, 1500]} />
      <hemisphereLight args={['#A9ADCB', '#4A3638', 1.9]} />
      <directionalLight
        position={[-260, 380, 180]}
        intensity={2.7}
        color="#FFE3CF"
        castShadow
        shadow-mapSize={[4096, 4096]}
        shadow-camera-left={-330}
        shadow-camera-right={330}
        shadow-camera-top={330}
        shadow-camera-bottom={-330}
        shadow-camera-far={1100}
        shadow-bias={-0.0006}
      />
      <pointLight position={at(-70, -120, 26)} intensity={5200} color="#FFB9D6" distance={190} />
      <pointLight position={at(150, 36, 20)} intensity={3000} color="#FFC9A0" distance={150} />
      <pointLight position={at(26, 30, 24)} intensity={3600} color="#FFCB97" distance={170} />
      <pointLight position={at(-185, 0, 34)} intensity={3600} color="#E9D6FF" distance={130} />
      <pointLight position={at(-140, 160, 24)} intensity={3000} color="#FFC9B0" distance={130} />

      {/* land, venue plate, beach, sea */}
      <mesh position={[-900, -0.6, 0]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[2260, 3200]} />
        <meshStandardMaterial color="#241E20" roughness={1} />
      </mesh>
      <mesh position={at(-22, -2, -0.35)} receiveShadow>
        <boxGeometry args={[486, 0.8, 462]} />
        <meshStandardMaterial color="#463A3E" roughness={1} />
      </mesh>
      <mesh position={[232, -0.3, 0]} rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[56, 3200]} />
        <meshStandardMaterial color="#A88563" roughness={1} />
      </mesh>
      <mesh position={[1256, -0.1, 0]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[2000, 3200]} />
        <meshStandardMaterial color="#1B3540" roughness={0.6} />
      </mesh>
      <mesh position={[257, 0, 0]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[5, 3200]} />
        <meshStandardMaterial color="#B9C2BE" roughness={1} />
      </mesh>
      <Instances items={sea} shape="box" emissive={1} />

      <Disc e={-108} n={-112} r={30} color="#3B6A4C" />
      <Disc e={-36} n={-112} r={30} color="#3B6A4C" />
      <Disc e={-185} n={0} r={60} color="#33593F" />
      <Disc e={-30} n={-34} r={18} color="#33593F" />
      <Disc e={26} n={16} r={17} color="#6A595D" />
      <Disc e={-145} n={176} r={26} color="#6A595D" />
      <Path points={[[-145, 183], [-76, 150], [0, 112], [90, 78], [170, 60]]} width={17} color="#6A595D" y={0.2} />
      <Path points={ROUTE} width={11} color="#6A595D" y={0.18} />
      <Path points={[[77, -207], [78, -120], [70, -60], [84, 10], [60, 90]]} width={12} color="#6A595D" y={0.19} />
      <Path points={[[-185, -62], [-120, -42], [-60, -44], [20, -62], [110, -70], [190, -60]]} width={12} color="#6A595D" y={0.21} />

      <Instances items={town.walls} shape="box" />
      <Instances items={town.windows} shape="box" emissive={1} />
      <Instances items={town.trees} shape="cone" />
      <Instances items={town.tents} shape="cone" />
      <Instances items={town.bulbs} shape="ball" emissive={1} />

      <Stage e={-70} n={-178} w={74} h={27} turn={Math.PI} f={frame} />
      <Stage e={186} n={36} w={44} h={18} turn={-Math.PI / 2} f={frame + 90} />
      <Wheel turn={frame * 0.004} />
      {PLANETS.map(([e, n, r, color]) => (
        <mesh key={`${e}${n}`} position={at(e, n, r)} castShadow receiveShadow>
          <icosahedronGeometry args={[r, 4]} />
          <meshStandardMaterial color={color} roughness={0.75} />
        </mesh>
      ))}
      <mesh position={at(-168, 14, 9)} rotation={[1.25, 0.25, 0]}>
        <ringGeometry args={[11.5, 15, 64]} />
        <meshStandardMaterial color="#E8CFA6" side={DoubleSide} />
      </mesh>

      {dashes.map(({ p, a }, i) =>
        (i + 1) / dashes.length <= route ? (
          <mesh key={i} position={p} rotation-y={a}>
            <boxGeometry args={[2.9, 0.9, 4.9]} />
            <meshBasicMaterial color={C.pink} toneMapped={false} />
          </mesh>
        ) : null,
      )}

      {PORTALS.map((p) => (
        <PortalRing key={p.id} e={p.east} n={p.north} turn={p.turn} map={texture(`photos/${p.world}.jpg`)} />
      ))}
    </ThreeCanvas>
  );
}

export const MAP_START: CamSpec = { pos: at(-335, 330, 235), look: at(-40, -10), fov: 42, near: 8 };

/** A pre-rendered picture of the map for small slices (npm run map-still). */
export function MapStill({ size }: { size: number }) {
  return <Img src={staticFile('photos/map.jpg')} style={{ position: 'absolute', width: size * 2, height: size * 2, objectFit: 'cover' }} />;
}
