import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, FONT, inOut, mix, seg } from '../theme';
import { Photo } from '../ui';
import { BrandedFrame, ROW } from './Festival';

const K = 5.4;
const OX = 960 - (152 * K) / 2 + 6;
const OY = 210;
const px = (x: number, y: number): [number, number] => [OX + x * K, OY + y * K];

/**
 * The three portals of the previous scene become the three circles of the wordmark:
 * the two i-dots and the bowl of the b.
 */
const TARGETS = [
  { to: px(62, 15), r: 7 * K, ring: 0 },
  { to: px(100, 48), r: 21.5 * K, ring: 11 * K },
  { to: px(138, 15), r: 7 * K, ring: 0 },
];

export function Logo() {
  const f = useCurrentFrame();
  const go = seg(f, 0, 1.15, inOut);
  const draw = seg(f, 0.75, 1.7, inOut);
  const strokes = ['M8 64V48a16 16 0 0 1 32 0v16', 'M62 36v28', 'M84 8v40', 'M138 36v28'];
  const line = (from: number) => ({ opacity: seg(f, from, from + 0.7) });
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <svg width={152 * K} height={72 * K} viewBox="0 0 152 72" fill="none" style={{ position: 'absolute', left: OX, top: OY, overflow: 'visible' }}>
        {strokes.map((d) => (
          <path key={d} d={d} pathLength={1} stroke={C.text} strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={`${draw} 2`} opacity={draw > 0.01 ? 1 : 0} />
        ))}
      </svg>
      {TARGETS.map((t, i) => {
        const r = mix(ROW.r, t.r, go);
        const content = 1 - seg(f, 0.35, 0.95);
        return (
          <div key={i} style={{ position: 'absolute', left: mix(ROW.xs[i], t.to[0], go) - r, top: mix(ROW.y, t.to[1], go) - r, width: r * 2, height: r * 2, borderRadius: '50%', overflow: 'hidden', background: t.ring ? 'transparent' : C.pink }}>
            <div style={{ position: 'absolute', inset: 0, opacity: content }}>
              {i === 2 ? <BrandedFrame r={r} /> : <Photo name={i === 0 ? 'planet' : 'golf'} />}
            </div>
            <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', boxShadow: `inset 0 0 0 ${mix(3, t.ring, go)}px ${t.ring ? C.text : 'transparent'}` }} />
          </div>
        );
      })}
      <div style={{ position: 'absolute', left: 0, right: 0, top: 720, textAlign: 'center', font: `600 50px/1.36 ${FONT}`, letterSpacing: '-0.028em', color: C.text }}>
        <div style={line(1.5)}>Nibiru e o planetă, portalurile sunt ușile ei,</div>
        <div style={line(2.2)}>iar telefonul tău e cel mai mic portal.</div>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 72, textAlign: 'center', font: `400 22px ${FONT}`, color: C.text2, ...line(2.8) }}>
        Ilustrații și scene 3D desenate în cod, cu ajutorul AI. Concept pentru HACKSTAGE 2026, fără afiliere la Nibiru.
      </div>
    </AbsoluteFill>
  );
}
