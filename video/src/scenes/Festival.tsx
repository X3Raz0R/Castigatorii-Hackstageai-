import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { GolfCanvas } from '../three/Golf';
import { C, FONT, inOut, mix, seg } from '../theme';
import { Photo, PortalFront, Title } from '../ui';
import { PORTAL } from './Moment';

const ROW = { y: 560, r: 225, xs: [385, 960, 1535] };
const OFFERS = [
  { title: 'O lume', text: 'peisajul unui portal, toată vara' },
  { title: 'Un joc', text: 'jucat cu telefonul, pe portal' },
  { title: 'O ramă', text: 'pe pozele aruncate în portal' },
];

/** A photo in a sponsor's frame. The name is a placeholder on purpose: no real brands. */
export function BrandedFrame({ r }: { r: number }) {
  return (
    <>
      <Photo name="friends" />
      <svg viewBox="-100 -100 200 200" width={r * 2} height={r * 2} style={{ position: 'absolute', inset: 0 }}>
        <defs>
          <path id="arcTop" d="M -83 0 A 83 83 0 0 1 83 0" />
          <path id="arcBot" d="M -90 0 A 90 90 0 0 0 90 0" />
        </defs>
        <circle r="87" fill="none" stroke={C.text} strokeWidth="26" />
        <text fill={C.bg} fontFamily={FONT} fontWeight="700" fontSize="13" textAnchor="middle">
          <textPath href="#arcTop" startOffset="50%">brandul tău aici</textPath>
        </text>
        <text fill={C.bg} fontFamily={FONT} fontWeight="700" fontSize="13" textAnchor="middle">
          <textPath href="#arcBot" startOffset="50%">Nibiru 2027</textPath>
        </text>
      </svg>
    </>
  );
}

/** Three things a sponsor can own. The golf portal slides to the middle, two more join it. */
export function Festival() {
  const f = useCurrentFrame();
  const go = seg(f, 0, 1.1, inOut);
  const side = seg(f, 0.7, 1.8);
  const r = mix(PORTAL.r, ROW.r, go);
  const cx = mix(PORTAL.cx, ROW.xs[1], go);
  const cy = mix(PORTAL.cy, ROW.y, go);
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      {side > 0 ? (
        <>
          <PortalFront cx={mix(cx, ROW.xs[0], side)} cy={ROW.y} r={ROW.r}>
            <Photo name="planet" style={{ scale: String(1.05 + f * 0.0005) }} />
          </PortalFront>
          <PortalFront cx={mix(cx, ROW.xs[2], side)} cy={ROW.y} r={ROW.r}>
            <BrandedFrame r={ROW.r} />
          </PortalFront>
        </>
      ) : null}
      <PortalFront cx={cx} cy={cy} r={r}>
        <div style={{ position: 'absolute', left: 0, top: 0, width: PORTAL.r * 2, height: PORTAL.r * 2, transformOrigin: '0 0', scale: String(r / PORTAL.r) }}>
          <GolfCanvas size={PORTAL.r * 2} t={1} frame={f + 153} />
        </div>
      </PortalFront>
      {OFFERS.map((o, i) => (
        <div key={o.title} style={{ position: 'absolute', left: ROW.xs[i] - 270, width: 540, top: 838, textAlign: 'center', opacity: seg(f, 1.6 + i * 0.35, 2.2 + i * 0.35), color: C.text, font: `600 44px/1.2 ${FONT}`, letterSpacing: '-0.025em' }}>
          {o.title}
          <div style={{ marginTop: 10, color: C.text2, font: `400 30px/1.3 ${FONT}`, letterSpacing: '-0.01em' }}>{o.text}</div>
        </div>
      ))}
      <Title lines={['Trei locuri noi pentru sponsori.']} from={0.9} top={130} size={84} />
    </AbsoluteFill>
  );
}
export { ROW };
