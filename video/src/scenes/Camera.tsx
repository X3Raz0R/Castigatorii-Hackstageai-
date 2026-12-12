import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { CaptureOr, SimulatedNote, hasCapture } from '../captures';
import { C, pop, seg } from '../theme';
import { CameraUi, Phone, PHONE_H, PHONE_W, Photo, ReviewUi, Ring, Title, Touch } from '../ui';
import { SHUTTER } from './Scattered';
import { MapStill } from '../three/Nibiru';

/** Opens on the camera, one shot, then "Aruncă pe portal". */
export function Camera() {
  const f = useCurrentFrame();
  const body = seg(f, 0, 0.8);
  const shot = 2.5;
  const press = seg(f, shot - 0.12, shot) * (1 - seg(f, shot + 0.06, shot + 0.3));
  const flash = seg(f, shot, shot + 0.04) * (1 - seg(f, shot + 0.06, shot + 0.4));
  const review = seg(f, 4.1, 4.5);
  const tap = 5.9;
  const press2 = seg(f, tap - 0.12, tap) * (1 - seg(f, tap + 0.1, tap + 0.3));
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <Phone cx={1330} cy={540} opacity={body}>
        <CaptureOr name="camera">
          <CameraUi
            view="friends"
            inset="face-3"
            insetT={Math.max(0.01, pop(f, 0.5))}
            corner={<MapStill size={109} />}
            press={press}
            zoom={1.12 - Math.min(f, shot * 30) * 0.0011}
            last={f > (shot + 0.5) * 30 ? undefined : 'wheel'}
          />
          <FlyToAlbum t={seg(f, shot + 0.25, shot + 0.85)} />
          <div style={{ position: 'absolute', inset: 0, background: C.text, opacity: flash * 0.85 }} />
          <ReviewUi view="friends" inset="face-3" t={review} press={press2} />
          <Touch x={PHONE_W / 2} y={PHONE_H - 91} t={seg(f, shot - 0.35, shot - 0.1) * (1 - seg(f, shot + 0.05, shot + 0.25))} />
          <Touch x={PHONE_W / 2 + 40} y={676} t={seg(f, tap - 0.35, tap - 0.1) * (1 - seg(f, tap + 0.1, tap + 0.35))} />
        </CaptureOr>
      </Phone>
      {/* match cut: the six photos closed into this circle, which is the shutter */}
      {body < 1 && !hasCapture('camera') ? (
        <Ring cx={SHUTTER.x} cy={SHUTTER.y} r={SHUTTER.r} width={4.4} style={{ background: C.pink, opacity: 1 - seg(f, 0.5, 0.8) }}>
          <div style={{ position: 'absolute', inset: 0, opacity: 1 - seg(f, 0.05, 0.45) }}>
            <Photo name="lights" />
          </div>
        </Ring>
      ) : null}
      <Title lines={['Se deschide', 'direct pe', 'cameră.']} from={0.4} to={3.1} top={390} />
      <Title lines={['O poză, și o', 'are toată', 'gașca.']} from={3.2} top={390} />
      <SimulatedNote name="camera" />
    </AbsoluteFill>
  );
}

/** The frozen frame shrinks into the album tile. */
function FlyToAlbum({ t }: { t: number }) {
  if (t === 0) return null;
  const x = t * (PHONE_W - 76);
  const y = t * (PHONE_H - 132);
  return (
    <div style={{ position: 'absolute', left: x, top: y, width: PHONE_W - t * (PHONE_W - 55), height: PHONE_H - t * (PHONE_H - 55), borderRadius: 55 - t * 41, overflow: 'hidden' }}>
      <Photo name="friends" />
    </div>
  );
}
