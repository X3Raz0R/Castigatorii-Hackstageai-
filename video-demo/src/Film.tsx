import '@fontsource-variable/inter/wght.css';
import { Audio } from '@remotion/media';
import { AbsoluteFill, Img, continueRender, delayRender, staticFile, useCurrentFrame } from 'remotion';
import { clamp, inOut, inn, mix, out, seg, smooth } from './math';
import { CAP, Stage3D } from './Stage3D';
import { AT, FPS, pictures } from './story';

const C = { bg: '#0E0B0C', text: '#F7F0F2', text2: '#B3A6AA', pink: '#FFA0D1' };
const FONT = "'Inter Variable', system-ui, sans-serif";
const font = delayRender('font');
void Promise.all([500, 700].map((w) => document.fonts.load(`${w} 60px "Inter Variable"`, 'aăâîșțA'))).then(() => continueRender(font));

/** Two lines at most; each rises out of its own edge and leaves the same way, quicker. */
function Title({ from, to, x, y, lines, size = 108, right }: { from: number; to: number; x: number; y: number; lines: string[]; size?: number; right?: boolean }) {
  const t = useCurrentFrame() / FPS;
  if (t < from || t > to + 0.35) return null;
  return (
    <div style={{ position: 'absolute', [right ? 'right' : 'left']: x, top: y, font: `700 ${size}px/1.04 ${FONT}`, letterSpacing: '-0.045em', color: C.text, whiteSpace: 'nowrap' }}>
      {lines.map((l, i) => {
        const a = out(seg(t, from + i * 0.09, from + 0.6 + i * 0.09)), b = inn(seg(t, to + i * 0.03, to + 0.28 + i * 0.03));
        return (
          <div key={l} style={{ overflow: 'hidden', padding: '0.04em 0.06em 0.17em 0', marginBottom: '-0.13em' }}>
            <div style={{ transform: `translateY(${(1 - a) * 112 - b * 112}%)` }}>{l}</div>
          </div>
        );
      })}
    </div>
  );
}

/** Two people from a real festival photo, as a shadow against the portal: they give the ring its size. */
function Couple() {
  const t = useCurrentFrame() / FPS;
  const come = out(seg(t, 8.35, 10.2)), go = smooth(seg(t, 12, 12.9));
  if (t < 8.35 || go >= 1) return null;
  const style = { position: 'absolute', width: 620, left: 1000 - (t - 8) * 9 + go * -420, top: mix(590, 348, come) + Math.sin(t * 1.7) * 1.5 + go * 330 } as const;
  return (
    <AbsoluteFill style={{ filter: `blur(${2.2 + go * 10}px)` }}>
      <Img src={staticFile('img/couple.png')} style={style} />
      <Img src={staticFile('img/couple-rim.png')} style={{ ...style, opacity: 0.55, filter: 'sepia(1) saturate(3) hue-rotate(275deg)', mixBlendMode: 'screen' }} />
    </AbsoluteFill>
  );
}

const K = 5.4, OX = 960 - (152 * K) / 2 + 6, OY = 330;
const DOT: [number, number] = [OX + 62 * K, OY + 15 * K];

/** Nibiru opens in a circle out of the phone and closes in a circle onto the first dot of the name. */
function Nibiru() {
  const t = useCurrentFrame() / FPS, { full } = pictures(t);
  if (!full) return null;
  const open = inOut(seg(t, AT.dive, AT.dive + 0.75)), close = inOut(seg(t, AT.logo, AT.logo + 0.95));
  const r = close > 0 ? mix(1180, 7 * K, close) : open * 1180;
  const cx = mix(960, DOT[0], smooth(close)), cy = mix(540, DOT[1], smooth(close));
  const rim = close > 0 ? Math.sin(close * Math.PI) * 10 : Math.sin(clamp(open) * Math.PI) * 14 + 2;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ background: C.bg, opacity: close > 0 ? 1 : 0 }} />
      <AbsoluteFill style={{ clipPath: `circle(${r}px at ${cx}px ${cy}px)` }}>
        <Img src={CAP + full} style={{ width: 1920, height: 1080, position: 'absolute', transformOrigin: close > 0 ? `${DOT[0]}px ${DOT[1]}px` : '50% 50%', transform: `scale(${close > 0 ? 1 + close * 0.2 : 1.35 - 0.35 * out(seg(t, AT.dive, AT.dive + 1.4))})` }} />
        <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(14,11,12,.88), rgba(14,11,12,.5) 20%, rgba(14,11,12,0) 44%)', opacity: seg(t, 36.4, 37.6) * (1 - close) }} />
        <AbsoluteFill style={{ background: C.pink, opacity: smooth(seg(close, 0.62, 0.95)) }} />
      </AbsoluteFill>
      {rim > 0.5 && r < 1170 ? <div style={{ position: 'absolute', left: cx - r, top: cy - r, width: r * 2, height: r * 2, borderRadius: '50%', boxShadow: `0 0 0 ${rim}px ${C.text}`, opacity: 0.92 * (1 - seg(close, 0.8, 1)) }} /> : null}
    </AbsoluteFill>
  );
}

function Logo() {
  const t = useCurrentFrame() / FPS, at = AT.logo;
  if (t < at + 0.4) return null;
  const draw = inOut(seg(t, at + 0.55, at + 1.5)), dot = out(seg(t, at + 1.25, at + 1.7)), ringIn = inOut(seg(t, at + 0.75, at + 1.6));
  const line = (from: number) => ({ opacity: smooth(seg(t, from, from + 0.6)), transform: `translateY(${(1 - out(seg(t, from, from + 0.8))) * 16}px)` });
  return (
    <AbsoluteFill>
      <svg width={152 * K} height={72 * K} viewBox="0 0 152 72" fill="none" style={{ position: 'absolute', left: OX, top: OY, overflow: 'visible' }}>
        {['M8 64V48a16 16 0 0 1 32 0v16', 'M62 36v28', 'M84 8v40', 'M138 36v28'].map((d) => (
          <path key={d} d={d} pathLength={1} stroke={C.text} strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={`${draw} 2`} opacity={draw > 0.01 ? 1 : 0} />
        ))}
        <circle cx="100" cy="48" r="16" pathLength={1} stroke={C.text} strokeWidth="11" strokeLinecap="round" strokeDasharray={`${ringIn} 2`} transform="rotate(180 100 48)" opacity={ringIn > 0.01 ? 1 : 0} />
        {t > at + 0.95 ? <circle cx="62" cy="15" r="7" fill={C.pink} /> : null}
        <circle cx="138" cy="15" r={7 * dot} fill={C.pink} />
      </svg>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 766, textAlign: 'center', font: `700 54px ${FONT}`, letterSpacing: '-0.035em', color: C.text, ...line(at + 1.9) }}>Păstrează ce contează.</div>
      <div style={{ position: 'absolute', left: 0, right: 0, bottom: 60, textAlign: 'center', font: `500 20px/1.55 ${FONT}`, color: C.text2, ...line(at + 2.7) }}>
        Ecranele sunt înregistrate din aplicația și portalul nostru, pe laptop. Sala cu portalul e o vizualizare 3D. Brandurile din oglindă sunt inventate.
        <br />
        Foto: nibiru.net, beach-please.ro, PinkBeachPlanet / Wikimedia Commons (CC BY-SA 4.0) · Filmări: Mixkit · Hartă: © OpenStreetMap contributors
      </div>
    </AbsoluteFill>
  );
}

export function Film() {
  const t = useCurrentFrame() / FPS;
  const white = t < AT.shutter ? 0 : 0.32 * Math.exp(-(t - AT.shutter) * 14), slam = t < AT.land ? 0 : 0.5 * Math.exp(-(t - AT.land) * 9);
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      {t < AT.dive + 0.8 ? <Stage3D /> : null}
      <Couple />
      <AbsoluteFill style={{ background: '#FFF4EC', opacity: white + slam }} />
      <Title from={1.0} to={3.6} x={130} y={470} lines={['Faci poza.']} />
      <Title from={5.6} to={7.1} x={1090} y={470} lines={['Un gest.']} />
      <Title from={9.1} to={11.7} x={130} y={410} lines={['Și o vede', 'toată lumea.']} />
      <Title from={14.2} to={17.2} x={1165} y={415} size={100} lines={['Pozele tuturor,', 'împreună.']} />
      <Title from={18.45} to={19.75} x={130} y={410} lines={['Portalul e', 'și oglindă.']} />
      <Title from={20.2} to={25.35} x={130} y={410} lines={['Sponsorul', 'te îmbracă.']} />
      <Title from={26.45} to={28.85} x={130} y={415} lines={['Telefonul', 'e crosa.']} />
      <Nibiru />
      <Title from={32.6} to={33.7} x={130} y={410} lines={['Tragi', 'de colț.']} />
      <Title from={37.4} to={40.9} x={130} y={96} lines={['Tot Nibiru, în telefon.']} size={84} />
      <Logo />
      <AbsoluteFill style={{ background: C.bg, opacity: 1 - smooth(seg(t, 0, 0.35)) }} />
      <Audio src={staticFile('audio/music.wav')} />
    </AbsoluteFill>
  );
}
