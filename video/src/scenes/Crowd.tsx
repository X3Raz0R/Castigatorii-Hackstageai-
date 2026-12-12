import { useContext, useLayoutEffect, useRef } from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, FONT, ShowText, ease, hash, inOut, mix, seg } from '../theme';
import { Photo, Ring, Title } from '../ui';

const N = 42_000;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const CX = 1330;
const CY = 540;
const DISC = 470;

/** Where the five friends end up, in disc units. */
const AWAY: [number, number][] = [
  [-0.42, -0.66],
  [0.58, -0.5],
  [0.06, 0.1],
  [-0.7, 0.36],
  [0.5, 0.66],
];
const TOGETHER: [number, number][] = [
  [-0.038, -0.03],
  [0.036, -0.034],
  [0, 0.004],
  [-0.034, 0.04],
  [0.038, 0.036],
];

/**
 * A disc of exactly 42,000 dots, one per visitor in a day, laid out by the golden
 * angle. We start inside it with five friends, then pull back until they are lost.
 */
export function Crowd() {
  const f = useCurrentFrame();
  const ref = useRef<HTMLCanvasElement>(null);
  const pull = seg(f, 1.5, 5, inOut);
  const zoom = Math.exp(mix(Math.log(13), 0, pull));
  const spin = 0.12 + f * 0.0006;
  const end = seg(f, 7.1, 7.6);

  useLayoutEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, 1920, 1080);
    const size = mix(5.5, 2.1, pull);
    const appear = seg(f, 0, 0.9);
    g.fillStyle = C.text;
    for (let i = 0; i < N; i++) {
      const r = DISC * Math.sqrt((i + 0.5) / N) * zoom;
      const a = i * GOLDEN + spin;
      const x = CX + Math.cos(a) * r;
      const y = CY + Math.sin(a) * r;
      if (x < 560 || x > 1930 || y < -10 || y > 1090) continue;
      const mask = Math.min(1, Math.max(0, (x - 640) / 320));
      g.globalAlpha = appear * mask * mix(0.22, 0.34 + hash(i) * 0.66, pull);
      g.fillRect(x - size / 2, y - size / 2, size, size);
    }
  });

  return (
    <AbsoluteFill style={{ background: C.bg, opacity: 1 - end }}>
      <canvas ref={ref} width={1920} height={1080} style={{ position: 'absolute' }} />
      {TOGETHER.map(([tx, ty], i) => {
        const go = seg(f, 1.7 + i * 0.12, 5.2, inOut);
        const x = CX + mix(tx, AWAY[i][0], go) * DISC * zoom;
        const y = CY + mix(ty, AWAY[i][1], go) * DISC * zoom;
        const r = mix(104, 7, seg(f, 1.7, 4.4, inOut)) * seg(f, 0.1 + i * 0.08, 0.8 + i * 0.08);
        return (
          <Ring key={i} cx={x} cy={y} r={Math.max(0.1, r)} width={mix(4, 7, pull)} color={pull > 0 ? C.pink : C.text}>
            <Photo name={`face-${i + 1}`} />
          </Ring>
        );
      })}
      <Title lines={['Cinci prieteni.']} from={0.3} to={2.3} top={480} />
      <Title lines={['Încă 42.000', 'de oameni', 'în aceeași zi.']} from={3.9} top={390} />
      <div style={{ position: 'absolute', left: 120, bottom: 89, display: useContext(ShowText) ? 'block' : 'none', font: `400 22px ${FONT}`, color: C.text2, opacity: seg(f, 4.6, 5.2, ease) }}>
        Media pe zi la Nibiru în 2026, conform zilesinopti.ro
      </div>
    </AbsoluteFill>
  );
}
