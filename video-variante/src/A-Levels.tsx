/** A. One thing, then a bigger thing, then a bigger one. Format: the escalating demo with a "built for" ending. Flat colour, poster type. */
import '@fontsource/anton/400.css';
import '@fontsource-variable/bricolage-grotesque/wght.css';
import { Audio } from '@remotion/media';
import type { ReactNode } from 'react';
import { AbsoluteFill, Img, staticFile } from 'remotion';
import { CrowdRing, Throwers, mineAt, pull } from './crowd';
import { DEEP, End, Flight, INK, Iris, Logo, PAPER, PHOTOS, PINK, Phone, Ring, Rise, cap, loadFonts, photo, useT } from './kit';
import { back, clamp, decay, inOut, inn, mix, out, rnd, seg, smooth } from './math';

const BIG = "'Anton', sans-serif", TXT = "'Bricolage Grotesque Variable', sans-serif";
loadFonts(['400 80px "Anton"', '700 60px "Bricolage Grotesque Variable"', '500 20px "Bricolage Grotesque Variable"']);
const ORANGE = '#FF6B3D', VIOLET = '#8F86F2', MINT = '#8FE3C4', SUN = '#FFC98A';
const f = (n: number): string => `400 ${n}px ${BIG}`;

/** Photos rush past; then they slow down and go dark. */
function Tunnel({ t }: { t: number }) {
  const go = t < 2.6 ? t * 2.6 : 6.76 + 1.5 * (1 - Math.exp(-(t - 2.6) * 1.7)), dark = smooth(seg(t, 2.5, 3.9));
  return (
    <AbsoluteFill style={{ background: INK, perspective: 900, overflow: 'hidden' }}>
      {Array.from({ length: 46 }, (_, i) => {
        const z = ((i * 260 - go * 900) % 11960 + 11960) % 11960, depth = 900 - z, ang = i * 2.399, r = 560 + rnd(i) * 420;
        const op = clamp(seg(z, 9500, 6500)) * clamp((1100 - depth) / 300 + 0.4);
        return depth > 860 ? null : <Img key={i} src={photo(PHOTOS[i % PHOTOS.length])} style={{ position: 'absolute', width: 620, height: 430, objectFit: 'cover', left: 650 + Math.cos(ang) * r, top: 325 + Math.sin(ang) * r * 0.72, transform: `translateZ(${depth}px) rotateZ(${(rnd(i + 9) - 0.5) * 16}deg)`, opacity: op, zIndex: 2000 - Math.round(z / 10), filter: `brightness(${mix(1, 0.16, dark)})` }} />;
      })}
    </AbsoluteFill>
  );
}

/** The level's number, as big as the wall. */
const Num = ({ n, t, at, color, x }: { n: string; t: number; at: number; color: string; x: number }) => {
  if (t < at) return null;
  const p = back(seg(t, at, at + 0.6));
  return <div style={{ position: 'absolute', left: x, top: -190, font: f(1250), lineHeight: 1.18, color, transform: `translateY(${(1 - p) * 900}px)` }}>{n}</div>;
};

const LOOKS = [{ at: 31, w: 'TU.', c: PAPER }, { at: 33, w: 'TU, CU SUC.', c: ORANGE }, { at: 35, w: 'TU, DISCO.', c: VIOLET }, { at: 37, w: 'TU, PLANETĂ.', c: PINK }];
const RING2: [number, number, number] = [1330, 540, 980];
const FOR: [string, string][] = [['GAȘCĂ', 'trio-scena'], ['FESTIVAL', 'multime-retrograde-aerian'], ['SPONSORI', '']];

const Cut = ({ t, a, b, children }: { t: number; a: number; b: number; children: ReactNode }) => (t >= a && t < b ? <AbsoluteFill>{children}</AbsoluteFill> : null);

export function Levels() {
  const t = useT();
  const recThrow = t - 14 + 5.5, land = 16.54, hit = decay(t, land, 6), dive = t < 19.4 ? 1 - inOut(seg(t, 16.6, 17.5)) : inOut(seg(t, 19.4, 22.2));
  const look = LOOKS.reduce((k, l, i) => (t >= l.at ? i : k), 0), lt = t - LOOKS[look].at;
  return (
    <AbsoluteFill style={{ background: INK }}>
      <Cut t={t} a={0} b={5.4}>
        <Tunnel t={t} />
        <AbsoluteFill style={{ background: 'radial-gradient(circle at 50% 50%, rgba(14,11,12,.62), rgba(14,11,12,.1) 62%)' }} />
        <Rise t={t} from={0.15} to={2.35} lines={['CÂTE POZE', 'AI FĂCUT ASTĂ-VARĂ?']} font={f(210)} color={PAPER} x={0} y={290} center lh={1.12} track="-0.01em" />
        <Rise t={t} from={2.75} to={4.6} lines={['CÂTE AI MAI', 'DESCHIS?']} font={f(260)} color={PINK} x={0} y={236} center lh={1.1} track="-0.01em" />
      </Cut>

      {/* the name */}
      <Cut t={t} a={4.6} b={14.5}>
        <Iris p={inOut(seg(t, 4.6, 5.3))} style={{ background: PINK }}>
          {t < 7.4 ? <div style={{ position: 'absolute', inset: 0, transform: `translateY(${-inn(seg(t, 6.9, 7.3)) * 1100}px)` }}>
            <Logo t={t} at={4.95} color={DEEP} dot={PAPER} y={230} k={5.6} />
            <Rise t={t} from={5.75} lines={['Începem simplu.']} font={`700 92px ${TXT}`} color={DEEP} x={0} y={730} center />
          </div> : null}
          <Num n="1" t={t} at={7.05} color="#FF8AC6" x={120} />
          <Rise t={t} from={7.5} to={13.6} lines={['FACI', 'O POZĂ.']} font={f(330)} color={DEEP} x={150} y={180} lh={1.12} track="-0.01em" />
          {t > 7 ? <Phone clip="throw-phone" sec={mix(0.5, 5.0, seg(t, 7.4, 13.4))} h={940} x={1440 + inn(seg(t, 13.5, 14.1)) * -170} y={mix(1700, 560, out(seg(t, 7.1, 8)))} ry={mix(-38, -14, out(seg(t, 7.1, 9.2))) + Math.sin(t * 0.8) * 3} rz={mix(9, 3, out(seg(t, 7.1, 8.4)))} rx={3} /> : null}
          <AbsoluteFill style={{ background: '#fff', opacity: 0.55 * decay(t, 10.73, 9) }} />
        </Iris>
      </Cut>

      {/* the throw: your photo lands on a wall that already fills, and the camera sits on it */}
      <Cut t={t} a={14} b={24.6}>
        <Iris p={inOut(seg(t, 14, 14.6))} x={1270} style={{ background: INK }}>
          <Num n="2" t={t} at={14.15} color="#1F181B" x={100} />
          <Iris p={out(seg(t, land, land + 0.7))} x={1330} y={520} style={{ background: PINK }} />
          <AbsoluteFill style={{ transform: `translate(${Math.sin(t * 90) * 16 * hit}px, ${Math.cos(t * 77) * 16 * hit}px)` }}>
            <div style={pull(dive, 7, RING2, [1240, 540])}>
              <CrowdRing t={t} size={RING2[2]} x={mix(2500, RING2[0], out(seg(t, 14.5, 15.4)))} y={RING2[1]} rot={(1 - out(seg(t, 14.5, 15.6))) * 80} mine={land} when={(i) => (i < 90 ? 0 : 17 + (i - 90) * 0.026)} />
            </div>
            {t < 17.4 ? <Phone clip="throw-phone" sec={Math.max(5.4, recThrow)} h={690} x={mix(700, 540, out(seg(t, 14.3, 15))) - inn(seg(t, 16.5, 17)) * 1100} y={720 + smooth(seg(t, 15.35, 15.76)) * 90 - out(seg(t, 15.8, 15.95)) * 210 + smooth(seg(t, 16, 16.5)) * 120} rx={smooth(seg(t, 15.35, 15.76)) * 22 - out(seg(t, 15.8, 15.95)) * 40 + smooth(seg(t, 16, 16.5)) * 18} ry={14} rz={-5} /> : null}
            <Flight t={t} from={15.84} to={land} a={[570, 620]} b={mineAt(...RING2)} w0={160} w1={70} lift={380} spin={540} />
          </AbsoluteFill>
          <Rise t={t} from={14.5} to={15.7} lines={['O ARUNCI.']} font={f(230)} color={PAPER} x={110} y={36} track="-0.01em" />
          {t > 17.3 && t < 20.2 ? <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 790, background: PINK, transform: `translateX(${(out(seg(t, 17.3, 17.7)) - 1 - inn(seg(t, 19.6, 20))) * 720}px)` }}><Rise t={t} from={17.5} lines={['ASTA', 'E A TA.']} font={f(250)} color={DEEP} x={100} y={236} lh={1.14} track="-0.01em" /></div> : null}
          <Rise t={t} from={21.2} to={23.7} lines={['ȘI ALE', 'TUTUROR.']} font={f(190)} color={DEEP} x={100} y={270} lh={1.4} track="-0.01em" />
        </Iris>
      </Cut>

      {/* a small event: everyone throws */}
      <Cut t={t} a={24} b={31}>
        <Iris p={inOut(seg(t, 24, 24.6))} x={RING2[0]} y={RING2[1]} style={{ background: SUN }}>
          <Num n="3" t={t} at={24.15} color="#FFB764" x={1240} />
          <CrowdRing t={t} size={mix(RING2[2], 800, out(seg(t, 24, 25.1)))} x={mix(RING2[0], 960, out(seg(t, 24, 25.1)))} y={mix(RING2[1], 420, out(seg(t, 24, 25.1)))} mine={0} when={(i) => (i < 250 ? 0 : 25 + (i - 250) * 0.07)} />
          <Throwers t={t} from={25} to={30} ring={[960, 420, 800]} />
          <Rise t={t} from={25.2} to={30.4} lines={['ARUNCĂ', 'TOATĂ', 'LUMEA.']} font={f(170)} color={DEEP} x={70} y={40} lh={1.2} track="-0.01em" />
          <Rise t={t} from={26.6} to={30.4} lines={['SUTE DE', 'OAMENI,', 'UN PORTAL.']} font={f(118)} color={DEEP} x={70} y={60} right lh={1.26} track="-0.01em" />
        </Iris>
      </Cut>

      {/* the mirror: one colour and one word per look */}
      <Cut t={t} a={31} b={39.8}>
        <AbsoluteFill style={{ background: look ? LOOKS[look - 1].c : SUN }} />
        <Iris p={out(seg(lt, 0, 0.5))} x={1330} y={540} style={{ background: LOOKS[look].c }} />
        <Num n="4" t={t} at={31.05} color="rgba(43,10,27,.07)" x={60} />
        <Ring clip="mirror-full-portal" sec={Math.min(8.55, t - 31)} hold size={1010 * (1 + 0.05 * decay(lt, 0, 5))} x={1390} y={540 + (1 - out(seg(t, 31, 31.6))) * 80} turn={look ? -24 * decay(lt, 0, 4) : 0} />
        <Rise t={t} from={31.15} to={39.2} lines={['PORTALUL TE ÎMBRACĂ']} font={`700 54px ${TXT}`} color={DEEP} x={110} y={250} track="-0.02em" />
        <Rise key={look} t={lt} from={0.06} lines={LOOKS[look].w.includes(' ') ? ['TU,', LOOKS[look].w.slice(4)] : [LOOKS[look].w]} font={f(look ? 236 : 400)} color={DEEP} x={100} y={330} lh={1.1} track="-0.01em" />
      </Cut>

      {/* golf */}
      <Cut t={t} a={39.4} b={47.2}>
        <Iris p={inOut(seg(t, 39.4, 40))} x={1330} y={540} style={{ background: MINT }}>
          <Num n="5" t={t} at={39.6} color="#79D6B5" x={1170} />
          <Ring clip="golf-portal" sec={clamp(t - 40, 0, 6.9)} hold size={mix(1010, 980, seg(t, 40, 46))} x={1400} y={540} />
          {t < 43.4 ? (() => { const s = t - 41.7, wind = smooth(seg(t, 40.6, 41.5)) * (1 - out(seg(s, -0.14, 0.08))), thru = out(seg(s, -0.14, 0.2)) * (1 - smooth(seg(s, 0.5, 1.2))); return <Phone clip="golf-phone" sec={t - 40} h={560} x={520 + wind * -90 + thru * 190} y={mix(1600, 770, out(seg(t, 39.9, 40.7))) + inn(seg(t, 42.7, 43.4)) * 1000} rz={-8 - wind * 42 + thru * 56} ry={12} />; })() : null}
          <Rise t={t} from={40.0} to={46.4} lines={['TELEFONUL', 'E CROSA.']} font={f(196)} color={DEEP} x={100} y={40} lh={1.1} track="-0.01em" style={{ zIndex: 4 }} />
        </Iris>
      </Cut>

      {/* the map */}
      <Cut t={t} a={46.5} b={50.6}>
        <Iris p={inOut(seg(t, 46.5, 47.2))} x={1290}>
          <Img src={cap('mapwide', 1 + (t - 46.5) * 1.6, true)} style={{ width: 1920, height: 1080, transform: `scale(${mix(1.3, 1, out(seg(t, 46.5, 48.5)))})` }} />
          <AbsoluteFill style={{ background: 'linear-gradient(180deg, rgba(14,11,12,.82), rgba(14,11,12,0) 46%)' }} />
          <Rise t={t} from={47.2} to={50} lines={['TOT NIBIRU, ÎN BUZUNAR.']} font={f(190)} color={PAPER} x={0} y={34} center track="-0.01em" />
        </Iris>
      </Cut>

      {/* built for */}
      <Cut t={t} a={50.4} b={56}>
        <AbsoluteFill style={{ background: PAPER }} />
        <Rise t={t} from={50.5} to={55.2} lines={['FĂCUT PENTRU']} font={`700 64px ${TXT}`} color={DEEP} x={0} y={110} center track="-0.02em" />
        {FOR.map(([w, p], i) => {
          const a = 50.7 + i * 1.6, l = t - a; if (l < 0 || l > 1.62) return null;
          const url = p ? photo(p) : cap('mirror-full-portal', 2.6 + l, true);
          return <div key={w} style={{ position: 'absolute', left: 0, right: 0, top: 160, padding: '0.16em 0 0.2em', textAlign: 'center', font: f([540, 520, 500][i]), lineHeight: 1.3, letterSpacing: '-0.015em', color: 'transparent', backgroundImage: `url(${url})`, backgroundSize: p ? '1920px auto' : '1500px auto', backgroundPosition: p ? `50% ${mix(60, 45, l / 1.6)}%` : '50% 46%', WebkitBackgroundClip: 'text', backgroundClip: 'text', transform: `scale(${mix(1.16, 1, out(seg(l, 0, 0.35)))}) translateY(${inn(seg(l, 1.36, 1.6)) * -90}px)`, opacity: 1 - seg(l, 1.48, 1.6) }}>{w}</div>;
        })}
        {FOR.map(([w, p]) => <Img key={w} src={p ? photo(p) : cap('mirror-full-portal', 2.6 + Math.max(0, Math.min(1.6, t - 53.9)), true)} style={{ position: 'absolute', width: 2, opacity: 0.01 }} />)}
      </Cut>
      <Cut t={t} a={55.3} b={60}>
        <Iris p={inOut(seg(t, 55.3, 55.9))} style={{ background: PINK }}>
          <End t={t} at={55.75} color={DEEP} sub="rgba(43,10,27,.72)" dot={PAPER} font={`700 60px ${TXT}`} small={`500 18px/1.5 ${TXT}`} />
        </Iris>
      </Cut>
      <Audio src={staticFile('audio/A.wav')} />
    </AbsoluteFill>
  );
}
