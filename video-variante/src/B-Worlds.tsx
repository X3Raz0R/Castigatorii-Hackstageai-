/** B. One portal where everyone throws, then the other portals. Format: named chapters that repeat the same idea, so it sticks. The portal is the O in every name. */
import '@fontsource-variable/unbounded/wght.css';
import '@fontsource-variable/inter/wght.css';
import { Audio } from '@remotion/media';
import { AbsoluteFill, Img, staticFile } from 'remotion';
import { CrowdRing, Throwers, pull } from './crowd';
import { End, INK, Iris, PAPER, PINK, Phone, Ring, Rise, cap, loadFonts, useT } from './kit';
import type { Clip } from './kit';
import { clamp, decay, inOut, inn, mix, out, seg, smooth } from './math';

const BIG = "'Unbounded Variable', sans-serif", TXT = "'Inter Variable', sans-serif";
loadFonts(['800 80px "Unbounded Variable"', '600 60px "Unbounded Variable"', '600 40px "Inter Variable"', '500 18px "Inter Variable"']);

interface World { pre: string; post: string; line: string; clip: Clip; at: number; end: number; from: number; bg: string; ink: string }
/** The portal is the O of every name. `from` is the recording's second when the world arrives. */
const W: World[] = [
  { pre: 'M', post: 'MENT', line: 'Sute de oameni. Un portal.', clip: 'mosaic-portal', at: 7.9, end: 20.4, from: 0, bg: '#191247', ink: '#8F86F2' },
  { pre: '', post: 'GLINDĂ', line: 'Te îmbracă sponsorul.', clip: 'mirror-full-portal', at: 20.4, end: 29, from: 0, bg: '#45060F', ink: '#FF4D5E' },
  { pre: 'G', post: 'LF', line: 'Telefonul e crosa.', clip: 'golf-portal', at: 29, end: 36, from: 0, bg: '#06352B', ink: '#8FE3C4' },
  { pre: 'C', post: 'SMOS', line: 'Altă lume.', clip: 'kepra-portal', at: 36, end: 40, from: 0, bg: '#431507', ink: '#FFB469' },
];
const MOVE = 0.36, SIZE = 1000, EM = 1290, GAP = 34;
/** Advance widths of Unbounded 800, in em. */
const ADV: Record<string, number> = { T: 0.829, KYO: 2.792, M: 1.255, MENT: 3.87, GLINDĂ: 5.0, G: 0.97, LF: 1.553, C: 0.942, SMOS: 3.939 };
const width = (s: string): number => (s ? ADV[s] * EM + GAP : 0);

function Scene({ w, i, t }: { w: World; i: number; t: number }) {
  const l = t - w.at, inn1 = i === 0 ? 1 : inOut(seg(t, w.at - MOVE, w.at + MOVE)), gone = i === W.length - 1 ? 0 : inOut(seg(t, w.end - MOVE, w.end + MOVE));
  const L = width(w.pre), R = width(w.post), zw = 1760 / (L + R + SIZE), off = (R - L) / 2;
  // The first is found from inside and opens into its name; the others show their name first and then go in.
  const close = i === 0 ? 1 - inOut(seg(t, 11.9, 13)) + inOut(seg(t, 14.4, 15.4)) : inOut(seg(l, 0.95, 1.75)), z = mix(zw, i === 0 ? mix(0.98, 0.8, inOut(seg(t, 14.4, 15.4))) : 0.98 + 0.03 * seg(l, 1.7, 6), close), dx = mix(-off, 0, close);
  const font = `800 ${EM}px/${SIZE}px ${BIG}`, sec = clamp(l, 0, w.end - w.at + 0.5) + w.from, hit = i === 0 ? 0.07 * decay(t, 8.14, 6) : 0;
  const pill = out(seg(t, i === 0 ? 12.6 : w.at + 0.4, (i === 0 ? 12.6 : w.at + 0.4) + 0.5)) * (1 - inn(seg(t, w.end - 0.5, w.end - 0.2)));
  return (
    <AbsoluteFill style={{ background: w.bg, overflow: 'hidden', transform: `translateX(${(1 - inn1) * 1920 - gone * 1920}px)` }}>
      <div style={i === 0 ? pull(t < 10 ? 1 - inOut(seg(t, 8.2, 9)) : inOut(seg(t, 10.2, 12)), 6, [960, 540, SIZE]) : undefined}>
      <div style={{ position: 'absolute', left: 960, top: i === 0 ? mix(540, 430, inOut(seg(t, 14.4, 15.4))) : 540, width: 0, height: 0, transform: `scale(${z}) translateX(${dx}px)` }}>
        <div style={{ position: 'absolute', right: SIZE / 2 + GAP, top: -SIZE / 2, font, color: w.ink, whiteSpace: 'nowrap' }}>{w.pre}</div>
        <div style={{ position: 'absolute', left: SIZE / 2 + GAP, top: -SIZE / 2, font, color: w.ink, whiteSpace: 'nowrap' }}>{w.post}</div>
        {i === 0 ? <CrowdRing t={t} size={SIZE * (1 + hit)} x={0} y={0} turn={gone * 50} mine={8.14} when={(n) => (n < 90 ? 0 : n < 230 ? 8.8 + (n - 90) * 0.026 : 15.2 + (n - 230) * 0.05)} /> : <Ring clip={w.clip} sec={sec} hold={w.clip !== 'kepra-portal'} size={SIZE * (1 + hit)} x={0} y={0} turn={(1 - inn1) * -70 + gone * 50} />}
      </div>
      </div>
      {i === 0 ? <Throwers t={t} from={15.3} to={19.6} ring={[960, 430, SIZE * 0.8]} /> : null}
      {i === 0 ? <div style={{ position: 'absolute', left: 64, bottom: 56, height: 150, borderRadius: 75, background: PINK, color: '#2B0A1B', font: `800 76px/146px ${BIG}`, letterSpacing: '-0.05em', padding: '0 62px', transform: `translateY(${(1 - out(seg(t, 8.9, 9.4)) + inn(seg(t, 11, 11.4))) * 260}px)` }}>Asta e a ta.</div> : null}
      <div style={{ position: 'absolute', left: 64, [i === 0 ? 'top' : 'bottom']: 56, height: 104, borderRadius: 52, background: PINK, color: '#2B0A1B', display: 'flex', alignItems: 'center', gap: 26, padding: '0 48px 0 12px', transform: `translateY(${(1 - pill) * (i === 0 ? -210 : 210)}px)` }}>
        <div style={{ width: 80, height: 80, borderRadius: 40, background: '#2B0A1B', color: PINK, font: `800 36px/80px ${BIG}`, textAlign: 'center' }}>{i + 1}</div>
        <div style={{ font: `600 42px/1 ${BIG}`, letterSpacing: '-0.035em' }}>{w.line}</div>
      </div>
    </AbsoluteFill>
  );
}

const ROW: [Clip, number][] = [['mosaic-portal', 0], ['tokyo-portal', 0.2], ['mirror-full-portal', 4.2], ['golf-portal', 4], ['kepra-portal', 0.2]];
/** All of them side by side. */
function Row({ t }: { t: number }) {
  return (
    <AbsoluteFill style={{ background: INK }}>
      <Rise t={t} from={40.4} to={43} lines={['Mai multe portaluri.', 'Tot festivalul.']} font={`800 120px ${BIG}`} color={PAPER} x={0} y={150} center track="-0.055em" lh={1.12} />
      {ROW.map(([clip, sec], i) => { const p = out(seg(t, 39.9 + i * 0.12, 40.7 + i * 0.12)), at = { size: 350, x: 216 + i * 372, y: mix(1300, 720, p), rot: (1 - p) * 120 }; return i === 0 ? <CrowdRing key={clip} t={t} mine={0} when={() => 0} {...at} /> : <Ring key={clip} clip={clip} sec={sec + (t - 40) * 0.8} {...at} />; })}
    </AbsoluteFill>
  );
}

function Track({ t }: { t: number }) {
  return (
    <AbsoluteFill style={{ background: INK }}>
      {W.map((w, i) => (t > w.at - MOVE - 0.5 && t < w.end + MOVE ? <Scene key={w.clip} w={w} i={i} t={t} /> : null))}
      {t > 39.6 ? <Iris p={inOut(seg(t, 39.6, 40.3))}><Row t={t} /></Iris> : null}
    </AbsoluteFill>
  );
}

/** The photo leaves the phone and the camera follows it into the first ring. */
function Chase({ t }: { t: number }) {
  const a = 7.34, b = 8.14; if (t < a || t > b) return null;
  return (
    <AbsoluteFill style={{ perspective: 1500 }}>
      {[5, 4, 3, 2, 1, 0].map((g) => {
        const p = seg(t - g * 0.016, a, b), e = p ** 1.4, w = mix(330, 64, e) * (1 + 0.4 * Math.sin(p * Math.PI));
        return <Img key={g} src={staticFile('img/card.jpg')} style={{ position: 'absolute', width: w, height: w * 16 / 9, left: mix(1440, 1035, out(p)) - w / 2, top: mix(480, 480, e) - w * 8 / 9 - Math.sin(p * Math.PI) * 90, borderRadius: w * 0.07, border: `${w * 0.02}px solid #fff`, boxSizing: 'border-box', opacity: g ? 0.14 : 1, transform: `rotateX(${(1 - p) ** 1.5 * 720}deg) rotateZ(${(1 - p) * 14}deg)` }} />;
      })}
    </AbsoluteFill>
  );
}

export function Worlds() {
  const t = useT(), rec = t - 0.1, rise = inOut(seg(t, 7.34, 8.1)), shake = decay(t, 8.14, 6);
  const wind = smooth(seg(t, 6.85, 7.28)) * (1 - out(seg(t, 7.3, 7.45))), up = out(seg(t, 7.3, 7.45));
  const open = inOut(seg(t, 43, 43.8)), phoneIn = out(seg(t, 47.4, 48.3)), phoneOut = inn(seg(t, 52.4, 53));
  const swing = t - 30.7, gw = smooth(seg(t, 30.1, 30.55)) * (1 - out(seg(swing, -0.14, 0.08))), gt = out(seg(swing, -0.14, 0.2)) * (1 - smooth(seg(swing, 0.5, 1.2)));
  return (
    <AbsoluteFill style={{ background: INK }}>
      <AbsoluteFill style={{ transform: `translate(${Math.sin(t * 88) * 15 * shake}px, ${Math.cos(t * 71) * 15 * shake}px)` }}>
        {t > 7.2 && t < 44 ? <div style={{ position: 'absolute', inset: 0, transform: `translateY(${(1 - rise) * 1080}px)` }}><Track t={t} /></div> : null}
        {t < 8.2 ? (
          <div style={{ position: 'absolute', inset: 0, background: PINK, transform: `translateY(${-rise * 1080}px)` }}>
            <Rise t={t} from={0.3} to={4.6} lines={['O poză.']} font={`800 190px ${BIG}`} color="#2B0A1B" x={96} y={420} track="-0.06em" />
            <Rise t={t} from={4.95} to={7.1} lines={['Un portal.']} font={`800 170px ${BIG}`} color="#2B0A1B" x={96} y={432} track="-0.06em" lh={1.12} />
            <Phone clip="throw-phone" sec={Math.max(0.2, rec)} h={960} x={mix(1500, 1440, out(seg(t, 4.7, 5.6)))} y={mix(1500, 560, out(seg(t, 0, 0.9))) + wind * 70 - up * 130} rx={wind * 24 - up * 30} ry={mix(-30, -10, out(seg(t, 0, 2))) + 20 * inOut(seg(t, 4.5, 5.6))} rz={mix(7, 2, out(seg(t, 0, 1.4)))} />
            <AbsoluteFill style={{ background: '#fff', opacity: 0.6 * decay(t, 3.1, 9) }} />
          </div>
        ) : null}
        <Chase t={t} />
      </AbsoluteFill>
      <AbsoluteFill style={{ background: '#FFF4EC', opacity: 0.45 * decay(t, 8.14, 8) }} />

      {/* golf's phone swings in front of the ring */}
      {t > 29.8 && t < 32.6 ? <Phone clip="golf-phone" sec={t - 29} h={680} x={1560 - gw * -60 - gt * 150} y={mix(1600, 690, out(seg(t, 29.85, 30.4))) + inn(seg(t, 31.8, 32.5)) * 1100} rz={8 + gw * 40 - gt * 54} ry={-14} /> : null}

      {/* all of Nibiru, out of the middle ring */}
      {t > 43 && t < 55 ? (
        <Iris p={open} x={960} y={720}>
          <Img src={cap('mapwide', 0.6 + (t - 43) * 0.78, true)} style={{ width: 1920, height: 1080, transform: `scale(${mix(1.5, 1.02, out(seg(t, 43, 45.2)))})` }} />
          <AbsoluteFill style={{ background: 'linear-gradient(90deg, rgba(14,11,12,.86), rgba(14,11,12,.1) 60%)', opacity: seg(t, 43.9, 44.6) }} />
          <Rise t={t} from={44.2} to={47.2} lines={['Toate,', 'la Nibiru.']} font={`800 150px ${BIG}`} color={PAPER} x={96} y={350} track="-0.06em" lh={1.12} />
          <Rise t={t} from={47.7} to={52.3} lines={['Și toate,', 'în buzunar.']} font={`800 130px ${BIG}`} color={PAPER} x={96} y={370} track="-0.06em" lh={1.12} />
          {t > 47.3 ? <Phone clip="corner-phone" sec={clamp(t - 48, 0.05, 4.95)} h={940} x={1500} y={mix(1700, 560, phoneIn) + phoneOut * 1300} ry={mix(-34, -12, phoneIn)} rz={4} /> : null}
        </Iris>
      ) : null}

      {t > 52.8 ? <Iris p={inOut(seg(t, 52.8, 53.6))} style={{ background: INK }}><End t={t} at={53.6} color={PAPER} sub="#B3A6AA" dot={PINK} font={`600 50px ${BIG}`} small={`500 18px/1.5 ${TXT}`} /></Iris> : null}
      <Audio src={staticFile('audio/B.wav')} />
    </AbsoluteFill>
  );
}
