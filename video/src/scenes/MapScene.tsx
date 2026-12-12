import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { CaptureOr, SimulatedNote, hasCapture } from '../captures';
import { C, FONT, inOut, mix, pop, seg } from '../theme';
import { projector } from '../three/common';
import type { CamSpec, V3 } from '../three/common';
import { NibiruCanvas, ROUTE, at } from '../three/Nibiru';
import { CameraUi, PHONE_H, PHONE_W, Phone, Photo, Ring, Title, Touch } from '../ui';

const PX = 1330;
const SC = 1.1;
const SCREEN = { x: PX - (PHONE_W * SC) / 2, y: 540 - (PHONE_H * SC) / 2, w: PHONE_W * SC, h: PHONE_H * SC, r: 55 * SC };
const DIAG = Math.hypot(SCREEN.w, SCREEN.h);

const WIDE: CamSpec = { pos: at(-345, 330, 235), look: at(-45, -10), fov: 36, near: 8, shiftX: 330 };
const FULL: CamSpec = { pos: at(-318, 318, 205), look: at(-52, 10), fov: 42, near: 8, shiftX: 90 };
/** Ends face to face with Portal Tokyo, at the size of the next scene's portal. */
const N = [Math.sin(3.75), Math.cos(3.75)] as const;
const D = 30.4;
const FACE: CamSpec = { pos: [-145 + N[0] * D, 12.2, -183 + N[1] * D], look: [-145, 12.2, -183], fov: 42, near: 3, shiftX: 370 };

const lerp3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const between = (a: CamSpec, b: CamSpec, t: number): CamSpec => ({
  pos: lerp3(a.pos, b.pos, t),
  look: lerp3(a.look, b.look, t),
  fov: mix(a.fov, b.fov, t),
  near: t > 0.6 ? b.near : a.near,
  shiftX: mix(a.shiftX ?? 0, b.shiftX ?? 0, t),
});

const FRIENDS = [
  { face: 'face-1', name: 'Ana', p: at(-128, 158, 13), at: 4.9 },
  { face: 'face-2', name: 'Mihai', p: at(26, 16, 26), at: 5.05 },
  { face: 'face-4', name: 'Radu', p: at(140, 40, 6), at: 5.2 },
  { face: 'face-5', name: 'Ioana', p: at(90, -150, 12), at: 5.35 },
];
const ZONES = [
  { name: 'Scena Galaxia', photos: ['stage', 'lights', 'wheel'], n: 34, p: at(-72, -178, 30), at: 5.5 },
  { name: 'Muzeul Planetelor', photos: ['planets', 'moon', 'road'], n: 21, p: at(-200, -6, 14), at: 5.62 },
  { name: 'Plaja', photos: ['beach', 'jump', 'friends'], n: 13, p: at(236, 30, 2), at: 5.74 },
];

/** `shift` moves the map right, to leave room for a wider headline on a slide. */
export function MapScene({ shift = 0 }: { shift?: number }) {
  const f = useCurrentFrame();
  const real = hasCapture('map');
  const pull = seg(f, 1.1, 2.1, inOut);
  const done = pop(f, 2.15, 30, 120);
  const expand = real ? 0 : seg(f, 3.1, 4.5, inOut);
  const R = mix(109 * SC + pull * 420, DIAG + 10, done);
  const win = {
    x: mix(SCREEN.x, 0, expand),
    y: mix(SCREEN.y, 0, expand),
    w: mix(SCREEN.w, 1920, expand),
    h: mix(SCREEN.h, 1080, expand),
    r: mix(SCREEN.r, 0, expand),
  };
  const fly = seg(f, 8.5, 10.9, inOut);
  const flown = between(between(WIDE, FULL, seg(f, 2.6, 6.2, inOut)), FACE, fly);
  const cam = { ...flown, shiftX: (flown.shiftX ?? 0) + shift };
  const project = projector(cam, 1920, 1080);
  const route = seg(f, 6.7, 8.1, inOut);
  const labels = 1 - seg(f, 8.4, 8.8);
  const mid = project(at((ROUTE[4][0] + ROUTE[5][0]) / 2, (ROUTE[4][1] + ROUTE[5][1]) / 2, 2));

  const start = project(at(ROUTE[0][0], ROUTE[0][1], 2));

  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <Phone cx={PX} cy={540} opacity={seg(f, 0, 0.5) * (real ? 1 - seg(f, 10.5, 11) : 1 - seg(f, 3.1, 3.6))}>
        <CaptureOr name="map">
          <CameraUi view="jump" last="friends" />
        </CaptureOr>
      </Phone>

      {real ? null : (
        <div style={{ position: 'absolute', left: win.x, top: win.y, width: win.w, height: win.h, borderRadius: win.r, overflow: 'hidden', opacity: seg(f, 0, 0.5) }}>
          <div style={{ position: 'absolute', inset: 0, clipPath: done > 0.995 ? undefined : `circle(${R}px at 0px 0px)` }}>
            <div style={{ position: 'absolute', left: -win.x, top: -win.y, width: 1920, height: 1080 }}>
              <NibiruCanvas width={1920} height={1080} cam={cam} frame={f} route={route} />
            </div>
          </div>
          {done < 0.995 ? <Ring cx={0} cy={0} r={R} width={3.3} /> : null}
          {/* the camera waits in the opposite corner */}
          <Ring cx={win.w} cy={win.h} r={Math.max(0.1, 109 * SC * pop(f, 2.4) * (1 - seg(f, 3.1, 3.7)))} width={3.3}>
            <Photo name="jump" style={{ width: '50%', height: '50%' }} />
          </Ring>
        </div>
      )}

      {real ? null : (
        <>
          <div style={{ position: 'absolute', left: SCREEN.x, top: SCREEN.y, scale: String(SC), transformOrigin: '0 0' }}>
            <Touch x={mix(62, 345, pull)} y={mix(62, 350, pull)} t={seg(f, 0.8, 1.05) * (1 - seg(f, 2.1, 2.35))} />
          </div>
          <AbsoluteFill style={{ background: 'linear-gradient(90deg, rgba(14,11,12,0.86), rgba(14,11,12,0) 52%)', opacity: expand * (1 - fly) }} />

          <AbsoluteFill style={{ opacity: labels }}>
            {ZONES.map((z) => {
              const p = project(z.p);
              const t = pop(f, z.at, 22, 210);
              return (
                <div key={z.name} style={{ position: 'absolute', left: p.x, top: p.y, width: 0, height: 0, scale: String(t) }}>
                  {z.photos.map((n, i) => (
                    <div key={n} style={{ position: 'absolute', left: -42, top: -100, width: 84, height: 84, borderRadius: 21, overflow: 'hidden', rotate: `${[16, -13, 0][i]}deg`, boxShadow: `0 0 0 3px ${i === 2 ? C.text : C.text2}, 0 0 0 5px ${C.bg}` }}>
                      <Photo name={z.photos[2 - i]} />
                    </div>
                  ))}
                  <div style={{ position: 'absolute', left: 26, top: -116, minWidth: 34, height: 34, padding: '0 8px', borderRadius: 17, background: C.text, color: C.bg, font: `600 20px/34px ${FONT}`, textAlign: 'center' }}>{z.n}</div>
                  <Label>{z.name}</Label>
                </div>
              );
            })}
            {FRIENDS.map((p) => {
              const q = project(p.p);
              const t = pop(f, p.at, 20, 210);
              return (
                <div key={p.name} style={{ position: 'absolute', left: q.x, top: q.y, width: 0, height: 0, scale: String(t) }}>
                  <Ring cx={0} cy={-44} r={44} width={4} color={p.name === 'Ana' && route > 0 ? C.pink : C.text}>
                    <Photo name={p.face} />
                  </Ring>
                  <Label>{p.name}</Label>
                </div>
              );
            })}
            <div style={{ position: 'absolute', left: start.x, top: start.y, width: 0, height: 0, scale: String(pop(f, 6.6, 22, 210)) }}>
              <Ring cx={0} cy={0} r={17} width={5} style={{ background: C.pink }} />
              <div style={{ position: 'absolute', left: 30, top: -17, font: `600 28px/34px ${FONT}`, color: C.text, textShadow: '0 0 8px #0E0B0C' }}>Tu</div>
            </div>
            <div style={{ position: 'absolute', left: mid.x + 34, top: mid.y - 27, height: 55, padding: '0 21px', borderRadius: 28, background: C.pink, color: C.onPink, font: `600 28px/55px ${FONT}`, letterSpacing: '-0.02em', whiteSpace: 'nowrap', scale: String(pop(f, 7.7, 22, 210)), transformOrigin: '0 50%' }}>
              4 min
            </div>
          </AbsoluteFill>
        </>
      )}

      <Title lines={['Tragi de colț', 'și se deschide', 'Nibiru.']} from={0.3} to={3.4} top={390} size={88} />
      <Title lines={['Vezi unde', 'sunt ceilalți.']} from={4.7} to={6.7} top={430} />
      <Title lines={['Și drumul', 'până la ei.']} from={6.8} to={8.9} top={430} />
      {f < 10.4 * 30 ? <SimulatedNote name="map" /> : null}
    </AbsoluteFill>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ position: 'absolute', left: -150, top: 10, width: 300, textAlign: 'center', font: `600 24px/1.2 ${FONT}`, letterSpacing: '-0.01em', color: C.text, textShadow: '0 0 8px #0E0B0C, 0 0 3px #0E0B0C' }}>
      {children}
    </div>
  );
}
