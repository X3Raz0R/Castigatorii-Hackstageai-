import { AbsoluteFill, interpolate, useCurrentFrame } from 'remotion';
import { CaptureOr, SimulatedNote, hasCapture } from '../captures';
import { GolfCanvas } from '../three/Golf';
import { C, inOut, s, seg } from '../theme';
import { PHONE_W, Phone, PortalFront, Title } from '../ui';
import { Mosaic, PORTAL } from './Moment';

const HIT = 2.15;

/** The portal switches to a one-hole course; the phone is the club. */
export function Golf() {
  const f = useCurrentFrame();
  const open = seg(f, 0, 0.8, inOut);
  const t = seg(f, HIT, HIT + 2.1, (k) => 1 - (1 - k) ** 2.4);
  // Back-swing, strike, follow-through.
  const swing = interpolate(f, [0.9, 1.75, HIT, HIT + 0.5].map((v) => v * 30), [0, 34, -20, -8], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: inOut });
  const power = seg(f, 1.0, 1.75, inOut);
  const L = 2 * Math.PI * 120;
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <PortalFront {...PORTAL}>
        <div style={{ position: 'absolute', inset: 0 }}>
          {/* continues the wall of the previous scene */}
          <Mosaic size={PORTAL.r * 2} at={s(7.5) + f} />
        </div>
        <div style={{ position: 'absolute', inset: 0, clipPath: `circle(${open * 100}% at 50% 50%)` }}>
          <CaptureOr name="golf">
            <GolfCanvas size={PORTAL.r * 2} t={t} frame={f} />
          </CaptureOr>
        </div>
      </PortalFront>
      <div style={{ position: 'absolute', inset: 0, transformOrigin: '690px 420px', rotate: `${swing + 14}deg` }}>
        <Phone cx={690} cy={760} scale={0.62} opacity={hasCapture('golf') ? 0 : seg(f, 0.2, 0.8) * (1 - seg(f, 4.6, 5.1))}>
          <div style={{ position: 'absolute', inset: 0, background: C.surface }} />
          <svg width={PHONE_W} height={844} style={{ position: 'absolute' }}>
            <circle cx={195} cy={422} r={120} fill="none" stroke="#3B3034" strokeWidth={21} />
            <circle cx={195} cy={422} r={120} fill="none" stroke={C.pink} strokeWidth={21} strokeLinecap="round" strokeDasharray={`${L * power * 0.82} ${L}`} transform="rotate(-90 195 422)" opacity={power > 0 ? 1 : 0} />
            <circle cx={195} cy={422} r={77} fill={C.text} />
          </svg>
        </Phone>
      </div>
      <Title lines={['Telefonul', 'e crosa.']} from={0.4} to={5.1} top={200} size={104} />
      <SimulatedNote name="golf" />
    </AbsoluteFill>
  );
}
