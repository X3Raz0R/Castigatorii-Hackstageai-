import { ThreeCanvas } from '@remotion/three';
import { useMemo } from 'react';
import { useCurrentFrame } from 'remotion';
import { Color, DataTexture, DoubleSide, LinearFilter, RGBAFormat, SRGBColorSpace, ExtrudeGeometry, Shape, ShapeGeometry, Vector3 } from 'three';
import type { Texture } from 'three';
import { C, hash, inOut, mix, pop, seg } from '../theme';
import { Cam, texture } from './common';
import type { CamSpec, V3 } from './common';

/** The physical portal: radius of the screen and its centre, in metres. */
const PR = 3.2;
const PY = 3.9;

export const THROW_AT = 3.1;
export const LAND_AT = 4.75;

const roundRect = (w: number, h: number, r: number): Shape => {
  const s = new Shape();
  s.moveTo(-w / 2 + r, -h / 2);
  s.lineTo(w / 2 - r, -h / 2).absarc(w / 2 - r, -h / 2 + r, r, -Math.PI / 2, 0, false);
  s.lineTo(w / 2, h / 2 - r).absarc(w / 2 - r, h / 2 - r, r, 0, Math.PI / 2, false);
  s.lineTo(-w / 2 + r, h / 2).absarc(-w / 2 + r, h / 2 - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-w / 2, -h / 2 + r).absarc(-w / 2 + r, -h / 2 + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
};

/** Flat rounded rectangle, 1 unit wide, with 0..1 UVs. */
function cardGeometry(aspect: number, r: number): ShapeGeometry {
  const g = new ShapeGeometry(roundRect(1, aspect, r), 16);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) + 0.5, pos.getY(i) / aspect + 0.5);
  return g;
}

const CAM_A: CamSpec = { pos: [0, 1.55, 15], look: [0, 2.7, 0], fov: 36, shiftX: 370 };
const CAM_B: CamSpec = { pos: [0, 2.6, 11.2], look: [0, PY, 0], fov: 36, shiftX: 370 };

const lerp3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const between = (a: CamSpec, b: CamSpec, t: number): CamSpec => ({ ...a, pos: lerp3(a.pos, b.pos, t), look: lerp3(a.look, b.look, t) });

export function plazaCam(f: number): CamSpec {
  const drift: CamSpec = { ...CAM_A, pos: [0, 1.55, 15.5 - seg(f, 0, 4.7, (t) => t) * 0.5] };
  const near = between(drift, CAM_B, seg(f, 4.3, 8.6, inOut));
  return between(near, CAM_A, seg(f, 9.9, 12.3, inOut));
}

const PEOPLE: { x: number; z: number; k: number; h: number }[] = [
  { x: -2.6, z: 4.2, k: 1, h: 1.78 },
  { x: -1.75, z: 4.6, k: 2, h: 1.66 },
  { x: 2.1, z: 4.0, k: 3, h: 1.74 },
  { x: 3.0, z: 4.9, k: 5, h: 1.8 },
  { x: 3.9, z: 3.6, k: 4, h: 1.64 },
  { x: -4.2, z: 3.1, k: 5, h: 1.76 },
  { x: -5.6, z: 4.4, k: 2, h: 1.68 },
  { x: -6.6, z: 3.4, k: 1, h: 1.8 },
  { x: -8.2, z: 4.0, k: 4, h: 1.66 },
  { x: -9.3, z: 3.0, k: 3, h: 1.75 },
  { x: 5.0, z: 4.6, k: 1, h: 1.77 },
];

/**
 * One take: the phone in the foreground, the portal across the square. The photo leaves
 * the phone through its top edge and lands on the portal. Times are seconds in the scene.
 */
export function Plaza({ width = 1920, height = 1080 }: { width?: number; height?: number }) {
  const f = useCurrentFrame();
  const tex = [texture('photos/tokyo.jpg'), texture('photos/friends.jpg'), ...[1, 2, 3, 4, 5, 6].map((n) => texture(`photos/person-${n}.png`))];
  return (
    <ThreeCanvas width={width} height={height} gl={{ antialias: true }} dpr={1} flat>
      <Cam spec={plazaCam(f)} />
      <color attach="background" args={[C.bg]} />
      <fog attach="fog" args={[C.bg, 16, 60]} />
      <PlazaWorld f={f} tex={tex} />
    </ThreeCanvas>
  );
}

function PlazaWorld({ f, tex }: { f: number; tex: Texture[] }) {
  const geo = useMemo(
    () => ({
      card: cardGeometry(4 / 3, 0.055),
      phone: new ExtrudeGeometry(roundRect(0.095, 0.2, 0.0155), { depth: 0.008, bevelEnabled: true, bevelSize: 0.0018, bevelThickness: 0.0018, bevelSegments: 4, curveSegments: 20 }),
      screen: new ShapeGeometry(roundRect(0.089, 0.194, 0.0125), 20),
    }),
    [],
  );
  const landed = f >= LAND_AT * 30;
  const dim = mix(1, 0.3, seg(f, LAND_AT - 0.35, LAND_AT + 0.5));
  const glow = new Color('#F0A9A0').lerp(new Color('#FFC58F'), seg(f, LAND_AT - 0.3, LAND_AT + 0.4));

  // Phone, in the space of camera A: dips, then snaps up.
  const cam = plazaCam(f);
  const dip = seg(f, 2.45, 2.9, inOut) * (1 - seg(f, 2.9, 3.08, (t) => t * t));
  const up = seg(f, 2.92, THROW_AT, (t) => t * t) * (1 - pop(f, THROW_AT + 0.02, 18, 130));
  const away = seg(f, 4.4, 5.8, inOut) * (1 - seg(f, 10.6, 12.2, inOut));
  const phoneY = mix(-0.142, -0.34, away) - dip * 0.02 + up * 0.05;
  const phoneTilt = -0.16 + dip * 0.32 - up * 0.62;

  return (
    <>
      <ambientLight intensity={0.35} />
      <pointLight position={[0, PY, 2.4]} intensity={70} color={glow} distance={26} decay={1.7} />
      <Backdrop />

      <PortalBody city={tex[0]} dim={dim} f={f} />
      {/* wet-stone reflection: the same portal upside down, seen through the ground */}
      <group scale={[1, -1, 1]}>
        <PortalBody city={tex[0]} dim={dim} f={f} />
        {landed ? <Landed f={f} geo={geo.card} tex={tex[1]} /> : null}
      </group>
      <mesh rotation-x={-Math.PI / 2}>
        <planeGeometry args={[160, 160]} />
        <meshStandardMaterial color="#3A2E31" roughness={0.95} transparent opacity={0.87} />
      </mesh>

      {PEOPLE.map((p, i) => {
        const cheer = landed && [1, 3, 8].includes(i) && f > (LAND_AT + 0.25 + i * 0.05) * 30;
        const k = cheer ? 6 : p.k;
        const hop = cheer ? Math.abs(Math.sin((f - LAND_AT * 30) * 0.16 + i)) * 0.05 * (1 - seg(f, LAND_AT + 1, LAND_AT + 3)) : 0;
        const H = (p.h * 1200) / 850;
        return (
          <mesh key={i} position={[p.x + Math.sin(f * 0.02 + i * 2) * 0.015, H / 2 - 0.02 + hop, p.z]} renderOrder={2}>
            <planeGeometry args={[(H * 800) / 1200, H]} />
            <meshBasicMaterial map={tex[k + 1]} transparent alphaTest={0.02} fog={false} toneMapped={false} />
          </mesh>
        );
      })}

      {landed ? <Landed f={f} geo={geo.card} tex={tex[1]} /> : <Flying f={f} geo={geo.card} tex={tex[1]} phoneY={phoneY} phoneTilt={phoneTilt} />}

      <InCamera cam={cam}>
        <group position={[0, phoneY, -0.62]} rotation-x={phoneTilt}>
          <mesh geometry={geo.phone} position-z={-0.0105}>
            <meshStandardMaterial color="#3A3236" roughness={0.4} metalness={0.5} emissive="#191315" />
          </mesh>
          <mesh geometry={geo.screen} position-z={0.0006}>
            <meshBasicMaterial color={C.bg} fog={false} />
          </mesh>
          <PhoneScreen f={f} city={tex[0]} photo={tex[1]} card={geo.card} />
        </group>
      </InCamera>
    </>
  );
}

/** Places children in camera space of `cam` (x right, y up, −z forward). */
function InCamera({ cam, children }: { cam: CamSpec; children: React.ReactNode }) {
  const pitch = Math.atan2(cam.look[1] - cam.pos[1], cam.pos[2] - cam.look[2]);
  return (
    <group position={cam.pos} rotation-x={pitch}>
      {children}
    </group>
  );
}

/** After the throw the phone shows the same circle the portal does. */
function PhoneScreen({ f, city, photo, card }: { f: number; city: Texture; photo: Texture; card: ShapeGeometry }) {
  const t = pop(f, LAND_AT - 0.1, 24, 160);
  if (f < THROW_AT * 30) return null;
  const r = 0.037 * Math.max(0.001, t);
  return (
    <group position={[0, 0.034, 0.0012]}>
      <mesh>
        <circleGeometry args={[r, 72]} />
        <meshBasicMaterial map={city} color={new Color(0.35, 0.35, 0.35)} fog={false} />
      </mesh>
      <mesh geometry={card} position-z={0.0004} scale={r * 1.08}>
        <meshBasicMaterial map={photo} fog={false} />
      </mesh>
      <mesh position-z={0.0006}>
        <ringGeometry args={[r * 0.975, r * 1.02, 96]} />
        <meshBasicMaterial color={C.text} fog={false} />
      </mesh>
    </group>
  );
}

const CARD_W = 3.45;

/** On the phone until THROW_AT, then through the air. Solved in camera A's space. */
function Flying({ f, geo, tex, phoneY, phoneTilt }: { f: number; geo: ShapeGeometry; tex: Texture; phoneY: number; phoneTilt: number }) {
  const u = seg(f, THROW_AT, LAND_AT, (t) => 1 - (1 - t) ** 2.1);
  const cam = plazaCam(f);
  const pitch = Math.atan2(cam.look[1] - cam.pos[1], cam.pos[2] - cam.look[2]);
  const w0 = 0.081;
  // Card on the phone: near the top of the screen, following the tilt.
  const lift = 0.034;
  const start = new Vector3(0, phoneY + Math.cos(phoneTilt) * lift, -0.62 + Math.sin(phoneTilt) * lift + 0.0016);
  const end = new Vector3(0, PY - cam.pos[1], 0.12 - cam.pos[2]).applyAxisAngle(new Vector3(1, 0, 0), -pitch);
  const d0 = -start.z;
  const d1 = -end.z;
  // Up first, away second: it leaves through the top edge of the phone.
  const d = Math.exp(mix(Math.log(d0), Math.log(d1), u ** 1.6));
  // Screen-space travel, with a small overshoot so it falls onto the portal.
  const slope = mix(start.y / d0, end.y / d1, u ** 0.8) + Math.sin(u * Math.PI) ** 2 * 0.035;
  const w = mix(w0 / d0, (CARD_W * 1.07) / d1, u) * d;
  const tumble = Math.sin(Math.min(1, u * 1.04) * Math.PI);
  return (
    <InCamera cam={cam}>
      <mesh
        geometry={geo}
        position={[Math.sin(u * Math.PI) * 0.012 * d, slope * d, -d]}
        rotation={[mix(phoneTilt, -pitch, u) - tumble * 0.75, tumble * 0.35, -tumble * 0.13]}
        scale={w}
        renderOrder={5}
      >
        <meshBasicMaterial map={tex} side={DoubleSide} fog={false} toneMapped={false} transparent depthTest={false} />
      </mesh>
    </InCamera>
  );
}

function Landed({ f, geo, tex }: { f: number; geo: ShapeGeometry; tex: Texture }) {
  const t = pop(f, LAND_AT, 11, 190);
  return (
    <mesh geometry={geo} position={[0, PY, 0.12]} scale={CARD_W * mix(1.07, 1, t)}>
      <meshBasicMaterial map={tex} fog={false} toneMapped={false} />
    </mesh>
  );
}

function PortalBody({ city, dim, f }: { city: Texture; dim: number; f: number }) {
  const wave = seg(f, LAND_AT, LAND_AT + 1.1);
  return (
    <group position={[0, PY, 0]}>
      <mesh position-z={-0.18}>
        <torusGeometry args={[PR + 0.2, 0.24, 28, 160]} />
        <meshStandardMaterial color="#4A3E42" roughness={0.45} metalness={0.35} />
      </mesh>
      <mesh>
        <circleGeometry args={[PR, 160]} />
        <meshBasicMaterial map={city} color={new Color(dim, dim, dim)} fog={false} toneMapped={false} />
      </mesh>
      <mesh position-z={0.02}>
        <ringGeometry args={[PR - 0.045, PR, 200]} />
        <meshBasicMaterial color={C.text} fog={false} toneMapped={false} />
      </mesh>
      {wave > 0 && wave < 1 ? (
        <mesh position-z={0.06}>
          <ringGeometry args={[mix(1.9, PR, wave) - 0.03, mix(1.9, PR, wave), 160]} />
          <meshBasicMaterial color={C.text} transparent opacity={(1 - wave) * 0.9} fog={false} />
        </mesh>
      ) : null}
      <mesh position={[0, -PY + 0.24, -0.15]}>
        <boxGeometry args={[3.1, 0.48, 1.2]} />
        <meshStandardMaterial color="#3A3034" roughness={0.6} />
      </mesh>
    </group>
  );
}

/** The last light over the horizon, so the crowd reads as silhouettes. */
const dusk = (() => {
  const n = 256;
  const a = new Color('#5A3F3F').convertLinearToSRGB();
  const b = new Color(C.bg).convertLinearToSRGB();
  const data = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const c = a.clone().lerp(b, 1 - (1 - i / (n - 1)) ** 2.2);
    data.set([c.r * 255, c.g * 255, c.b * 255, 255], i * 4);
  }
  const t = new DataTexture(data, 1, n, RGBAFormat);
  t.colorSpace = SRGBColorSpace;
  t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
})();

/** Promenade lights far behind the portal, quiet enough to stay background. */
function Backdrop() {
  return (
    <group position={[0, 0, -34]}>
      <mesh position={[0, 9, -8]}>
        <planeGeometry args={[140, 18]} />
        <meshBasicMaterial map={dusk} fog={false} />
      </mesh>
      {Array.from({ length: 70 }, (_, i) => (
        <mesh key={i} position={[-40 + i * 1.15, 1.6 + hash(i) * 0.5, hash(i + 3) * 6]}>
          <circleGeometry args={[0.05 + hash(i + 8) * 0.06, 12]} />
          <meshBasicMaterial color={i % 3 ? '#C79A78' : '#B98595'} fog={false} />
        </mesh>
      ))}
    </group>
  );
}
