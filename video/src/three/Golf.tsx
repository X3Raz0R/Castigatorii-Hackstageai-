import { ThreeCanvas } from '@remotion/three';
import { useMemo } from 'react';
import { CircleGeometry, DoubleSide, PlaneGeometry, Shape } from 'three';
import type { BufferGeometry } from 'three';
import { C, hash, mix, seg } from '../theme';
import { Cam } from './common';
import type { CamSpec, V3 } from './common';

const R = 16;
const onPlanet = (x: number, z: number, up = 0): V3 => [x, Math.sqrt(R * R - x * x - z * z) - R + up, z];
const HOLE: [number, number] = [0.9, -1.6];
const CAM: CamSpec = { pos: [0, 3.6, 10.5], look: [0, 0.75, -1], fov: 40 };

const ballAt = (k: number): V3 =>
  onPlanet(mix(-1.9, HOLE[0], k) - Math.sin(k * Math.PI) * 0.75, mix(3.1, HOLE[1], k), 0.2);

/** Bends a flat mesh onto the planet: `place` turns a vertex's uv into x, z. */
function drape(g: BufferGeometry, up: number, place: (u: number, v: number) => [number, number]): BufferGeometry {
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) pos.setXYZ(i, ...onPlanet(...place(uv.getX(i), uv.getY(i)), up));
  g.computeVertexNormals();
  return g;
}
const fairway = drape(new PlaneGeometry(1, 1, 24, 80), 0.015, (u, v) => {
  const k = mix(-0.9, 1, v);
  const [x, , z] = ballAt(k);
  return [x + (u - 0.5) * 2.5, z];
});
const green = drape(new CircleGeometry(1, 72), 0.03, (u, v) => [HOLE[0] + (u - 0.5) * 3.4, HOLE[1] - (v - 0.5) * 3.4]);

/** One hole on a small green planet. `t` 0..1 = the shot, from club to hole. */
export function GolfCanvas({ size, t, frame }: { size: number; t: number; frame: number }) {
  const sunk = seg(t * 30, 0.965, 1, (v) => v);
  const ball = ballAt(t);
  const flag = useMemo(() => {
    const s = new Shape();
    s.moveTo(0, 0);
    s.lineTo(1.15, 0.36);
    s.lineTo(0, 0.74);
    return s;
  }, []);
  const props = useMemo(
    () =>
      Array.from({ length: 46 }, (_, i) => ({ x: -8 + hash(i) * 16, z: -9 + hash(i + 40) * 14, h: 0.7 + hash(i + 9) * 0.9, i })).filter(
        ({ x, z }) => Math.abs(x) > 2.9 + Math.max(0, z) * 0.12,
      ),
    [],
  );
  return (
    <ThreeCanvas width={size} height={size} shadows="percentage" gl={{ antialias: true }} dpr={1} flat>
      <Cam spec={CAM} />
      <color attach="background" args={['#15131C']} />
      <hemisphereLight args={['#C9CDE8', '#3E5A44', 1.7]} />
      <directionalLight position={[-7, 11, 6]} intensity={2.6} color="#FFE7CF" castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-9} shadow-camera-right={9} shadow-camera-top={9} shadow-camera-bottom={-9} />
      {Array.from({ length: 120 }, (_, i) => (
        <mesh key={i} position={[-24 + hash(i) * 48, 0 + hash(i + 1) * 20, -30]}>
          <circleGeometry args={[0.03 + hash(i + 2) * 0.06, 8]} />
          <meshBasicMaterial color={C.text} transparent opacity={0.3 + hash(i + 5) * 0.6} />
        </mesh>
      ))}
      <group position={[-4.4, 4.9, -18]} rotation={[0.3, 0, -0.3]}>
        <mesh>
          <sphereGeometry args={[2.3, 48, 48]} />
          <meshStandardMaterial color="#DDA678" roughness={0.9} />
        </mesh>
        <mesh rotation-x={2}>
          <ringGeometry args={[2.9, 3.9, 96]} />
          <meshStandardMaterial color="#EBD3AE" side={DoubleSide} />
        </mesh>
      </group>
      <mesh position={[0, -R, 0]} receiveShadow>
        <sphereGeometry args={[R, 128, 128]} />
        <meshStandardMaterial color="#5E8F6C" roughness={1} />
      </mesh>
      <mesh geometry={fairway} receiveShadow>
        <meshStandardMaterial color="#82B68E" roughness={1} />
      </mesh>
      <mesh geometry={green} receiveShadow>
        <meshStandardMaterial color="#97C6A0" roughness={1} />
      </mesh>
      {props.map(({ x, z, h, i }) => (
        <mesh key={i} position={onPlanet(x, z, h / 2 - 0.05)} rotation-z={-x / R} castShadow>
          <coneGeometry args={[h * 0.34, h, 7]} />
          <meshStandardMaterial color={['#2F5540', '#3A6349', '#294A39'][i % 3]} flatShading />
        </mesh>
      ))}
      <mesh position={onPlanet(HOLE[0], HOLE[1], 0.045)} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[0.3, 48]} />
        <meshBasicMaterial color="#16201A" />
      </mesh>
      <group position={onPlanet(HOLE[0], HOLE[1], 0)}>
        <mesh position-y={1.35} castShadow>
          <cylinderGeometry args={[0.035, 0.035, 2.7, 12]} />
          <meshStandardMaterial color={C.text} />
        </mesh>
        <mesh position={[0.02, 1.95, 0]} rotation-y={Math.sin(frame * 0.08) * 0.22}>
          <shapeGeometry args={[flag]} />
          <meshBasicMaterial color={C.pink} side={DoubleSide} />
        </mesh>
      </group>
      <mesh position={[ball[0], ball[1] + 0.03 - sunk * 0.4, ball[2]]} castShadow>
        <sphereGeometry args={[0.21, 32, 32]} />
        <meshStandardMaterial color="#FFFFFF" roughness={0.4} emissive="#555" />
      </mesh>
    </ThreeCanvas>
  );
}
