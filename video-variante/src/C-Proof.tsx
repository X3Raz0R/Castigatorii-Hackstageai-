/** C. Problem, solution, demo, impact, ask: the classic winning order, told with prints on a light table and real numbers. */
import '@fontsource-variable/bricolage-grotesque/wght.css';
import { Audio } from '@remotion/media';
import { AbsoluteFill, Img, staticFile } from 'remotion';
import { CrowdRing, Throwers, mineAt, pull } from './crowd';
import type { Clip } from './kit';
import { DEEP, End, Flight, INK, Iris, PAPER, PHOTOS, PINK, Phone, Ring, Rise, cap, loadFonts, photo, useT } from './kit';
import { back, clamp, decay, inOut, inn, mix, out, rnd, seg, smooth } from './math';

const TXT = "'Bricolage Grotesque Variable', sans-serif";
loadFonts(['800 80px "Bricolage Grotesque Variable"', '600 40px "Bricolage Grotesque Variable"', '500 20px "Bricolage Grotesque Variable"']);
const H = (n: number): string => `800 ${n}px ${TXT}`, P = (n: number): string => `600 ${n}px ${TXT}`, S = `500 22px ${TXT}`;
const SOFT = '#6B5560', BLUSH = '#FFE1EF';

/** 40 phones: 25 of them, 62.5%, lose a photo. Order is shuffled so it reads as people, not as a chart filling up. */
const GONE = new Set(Array.from({ length: 40 }, (_, i) => i).sort((a, b) => rnd(a + 3) - rnd(b + 3)).filter((i) => i !== 12).slice(0, 25));
const COLS = 8, GX = 920, GY = 112, DX = 120, DY = 178;

function Table({ t }: { t: number }) {
  const grid = inOut(seg(t, 5.6, 6.7)), leave = inn(seg(t, 13, 13.6));
  return (
    <AbsoluteFill>
      {Array.from({ length: 40 }, (_, i) => {
        const at = 0.1 + i * 0.105, fall = out(seg(t, at, at + 0.5)); if (t < at) return null;
        const px = 190 + rnd(i * 3 + 1) * 1560, py = 130 + rnd(i * 3 + 2) * 820, r = (rnd(i * 3) - 0.5) * 44;
        const gx = GX + (i % COLS) * DX + 46, gy = GY + Math.floor(i / COLS) * DY + 78, g = out(seg(grid, rnd(i) * 0.3, 0.7 + rnd(i) * 0.3));
        const w = mix(430, 92, g), h = mix(310, 152, g), lost = GONE.has(i) ? seg(t, 7.5 + rnd(i + 70) * 3, 7.9 + rnd(i + 70) * 3) : 0, hero = i === 12;
        const big = hero ? inOut(seg(t, 13, 13.9)) : 0, x = mix(mix(px, gx, g), 1390, big), y = mix(mix(py, gy, g), 540, big), ww = mix(w, 470, big), hh = mix(h, 836, big);
        const src = hero ? staticFile('img/card.jpg') : photo(PHOTOS[i % PHOTOS.length]);
        return (
          <div key={i} style={{ position: 'absolute', left: x - ww / 2, top: y - hh / 2, width: ww, height: hh, boxSizing: 'border-box', padding: mix(mix(14, 5, g), 12, big), borderRadius: mix(mix(2, 18, g), 44, big), background: g > 0.5 ? DEEP : '#FFFDFD', boxShadow: `0 ${mix(14, 3, g)}px ${mix(34, 8, g)}px rgba(43,10,27,${0.3 * fall})`, transform: `translateY(${!hero ? leave * 1300 * (0.7 + rnd(i) * 0.6) : 0}px) scale(${mix(1.9, 1, fall)}) rotate(${mix(r, 0, g)}deg)`, opacity: seg(t, at, at + 0.12), zIndex: hero ? 60 : i }}>
            <div style={{ width: '100%', height: '100%', overflow: 'hidden', borderRadius: mix(mix(0, 14, g), 34, big), background: '#4A2438' }}>
              <Img src={src} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', transform: `translateY(${inn(lost) * 112}%) rotate(${lost * 14}deg)` }} />
            </div>
          </div>
        );
      })}
    </AbsoluteFill>
  );
}

/** A number that counts up, with what it means and where it comes from. */
function Fact({ t, at, to, value, digits = 0, lines, src, x = 100, size = 330, y = 190 }: { t: number; at: number; to: number; value: number; digits?: number; lines: string[]; src: string; x?: number; size?: number; y?: number }) {
  const n = (value * out(seg(t, at + 0.1, at + 1.7))).toFixed(digits).replace('.', ',');
  return (
    <>
      <Rise t={t} from={at} to={to} lines={[`${n}%`]} font={H(size)} color={DEEP} x={x} y={y} track="-0.065em" lh={1} style={{ fontVariantNumeric: 'tabular-nums' }} />
      <Rise t={t} from={at + 0.35} to={to} lines={lines} font={P(52)} color={DEEP} x={x + 8} y={y + size + 40} lh={1.16} />
      <Rise t={t} from={at + 0.8} to={to} lines={[src]} font={S} color={SOFT} x={x + 8} y={960} track="0" />
    </>
  );
}

const PLAN: [string, string, string][] = [['42.000', 'de vizitatori', 'pe zi, în medie'], ['74', 'de zile,', 'sezonul 2027']];
const ROW: [Clip, number][] = [['mosaic-portal', 0], ['tokyo-portal', 0.2], ['mirror-full-portal', 2.6], ['golf-portal', 2], ['kepra-portal', 0.2]];
const RING1: [number, number, number] = [1330, 540, 920];

export function Proof() {
  const t = useT(), rec = t - 13.1, flick = 20.4, land = 21.14, hit = decay(t, land, 6);
  const wind = smooth(seg(t, 19.95, 20.36)) * (1 - out(seg(t, flick, flick + 0.15))), up = out(seg(t, flick, flick + 0.15)) * (1 - smooth(seg(t, flick + 0.3, flick + 0.8)));
  const dive = t < 23.4 ? 1 - inOut(seg(t, 21.2, 22.1)) : inOut(seg(t, 23.4, 25.4)), mosaic = inOut(seg(t, 25.5, 26.3)), win = inOut(seg(t, 32, 32.9)), winOut = inOut(seg(t, 38.6, 39.4));
  return (
    <AbsoluteFill style={{ background: PAPER }}>
      {/* problem */}
      {t < 14.9 ? <Table t={t} /> : null}
      {t < 6 ? <div style={{ position: 'absolute', left: 0, right: 0, top: 392, height: 296, background: PINK, zIndex: 90, transform: `translateX(${(1 - out(seg(t, 1.2, 1.8))) * -101 + inn(seg(t, 5.2, 5.6)) * 101}%)` }}>
        <Rise t={t} from={1.5} to={3.1} lines={['Sute de poze.']} font={H(210)} color={DEEP} x={0} y={26} center track="-0.055em" />
        <Rise t={t} from={3.4} to={5.15} lines={['Câte mai vezi?']} font={H(210)} color={DEEP} x={0} y={26} center track="-0.055em" />
      </div> : null}
      <Fact t={t} at={6.7} to={12.8} value={62.5} digits={1} lines={['au șters poze sau clipuri', 'fiindcă nu mai aveau loc', 'în telefon']} src="dinomo / Global Gateway, sondaj, Japonia, 2025, 1.074 de oameni" size={262} y={210} />

      {/* solution */}
      <Rise t={t} from={13.6} to={15.9} lines={['Una', 'contează.']} font={H(230)} color={DEEP} x={100} y={290} track="-0.06em" lh={1} />

      {/* demo */}
      {t > 14.6 && t < 33 ? (
        <AbsoluteFill style={{ transform: `translate(${Math.sin(t * 90) * 14 * hit}px, ${Math.cos(t * 77) * 14 * hit}px)` }}>
          <Iris p={out(seg(t, land, land + 0.8))} x={1330} y={540} style={{ background: BLUSH }} />
          <Iris p={mosaic} x={1330} y={540} style={{ background: PINK }} />
          <div style={pull(dive, 6.4, RING1, [1330, 540])}>
            <CrowdRing t={t} size={mix(920, 800, mosaic)} x={mix(mix(2600, 1330, out(seg(t, 17.2, 18.3))), 960, mosaic)} y={mix(540, 420, mosaic)} rot={(1 - out(seg(t, 17.2, 18.4))) * 90} mine={land} when={(i) => (i < 90 ? 0 : i < 240 ? 22 + (i - 90) * 0.022 : 26.4 + (i - 240) * 0.06)} />
          </div>
          <Throwers t={t} from={26.6} to={31.4} ring={[960, 420, 800]} />
          {t < 22.6 ? <div style={{ opacity: seg(t, 14.6, 14.85) }}><Phone clip="throw-phone" sec={Math.max(5.25, rec)} h={mix(836, 800, smooth(seg(t, 14.9, 16)))} x={mix(1390, 560, inOut(seg(t, 16.1, 17.3))) - inn(seg(t, 21.2, 21.9)) * 1100} y={540 + wind * 80 - up * 120} rx={wind * 22 - up * 26} rz={-5 * smooth(seg(t, 16, 17)) } ry={10 * smooth(seg(t, 16, 17))} /></div> : null}
          <Flight t={t} from={flick + 0.04} to={land} a={[560, 440]} b={mineAt(...RING1)} w0={200} w1={64} lift={260} spin={540} />
        </AbsoluteFill>
      ) : null}
      {t > 21.9 && t < 24.6 ? <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 800, background: PAPER, transform: `translateX(${(out(seg(t, 21.9, 22.3)) - 1 - inn(seg(t, 23.6, 24))) * 820}px)` }}><Rise t={t} from={22.1} lines={['Asta', 'e a ta.']} font={H(210)} color={DEEP} x={100} y={320} track="-0.06em" lh={1} /></div> : null}
      <Rise t={t} from={26.3} to={31.7} lines={['Aruncă', 'toată', 'lumea.']} font={H(138)} color={DEEP} x={70} y={64} track="-0.055em" lh={1.04} />
      <Rise t={t} from={27.5} to={31.7} lines={['Sute de', 'oameni,', 'un portal.']} font={H(110)} color={DEEP} x={70} y={70} right track="-0.055em" lh={1.06} />

      {/* the whole app */}
      {t > 32 && t < 39.5 ? (
        <AbsoluteFill style={{ clipPath: winOut > 0 ? `circle(${(1 - winOut) * 1500}px at 1330px 540px)` : `circle(${win * 1500}px at 960px 420px)` }}>
          <Img src={cap('mapwide', 0.4 + (t - 32) * 1.1, true)} style={{ width: 1920, height: 1080, transform: `scale(${mix(1.35, 1.03, out(seg(t, 32, 34.4)))})` }} />
          <AbsoluteFill style={{ background: 'linear-gradient(90deg, rgba(14,11,12,.84), rgba(14,11,12,0) 64%)' }} />
          <Rise t={t} from={32.8} to={38.5} lines={['Prieteni,', 'scene,', 'portaluri.']} font={H(190)} color={PAPER} x={100} y={244} track="-0.06em" lh={1} />
          <Phone clip="corner-phone" sec={clamp(t - 33.6, 0.05, 4.95)} h={930} x={1500} y={mix(1700, 550, out(seg(t, 32.7, 33.6)))} ry={-14} rz={4} />
        </AbsoluteFill>
      ) : null}

      {/* impact */}
      {t > 38.6 && t < 48 ? (
        <AbsoluteFill style={{ zIndex: winOut >= 1 ? 1 : -1, background: PAPER }}>
          <Iris p={out(seg(t, 41, 41.6))} x={1400} y={540} style={{ background: '#FFD3C4' }} /><Iris p={out(seg(t, 43, 43.6))} x={1400} y={540} style={{ background: '#DCD7FF' }} /><Iris p={out(seg(t, 45, 45.6))} x={1400} y={540} style={{ background: BLUSH }} />
          <Ring clip="mirror-full-portal" sec={clamp(t - 39, 0, 8.55)} hold size={1040 * (1 + 0.05 * (decay(t, 41, 5) + decay(t, 43, 5) + decay(t, 45, 5)))} x={1372 + inn(seg(t, 46.8, 47.4)) * 1200} y={540} />
          <Rise t={t} from={39.3} to={41.2} lines={['Sponsorul', 'te îmbracă.']} font={H(150)} color={DEEP} x={100} y={370} track="-0.06em" lh={1.02} />
          <Fact t={t} at={41.7} to={46.7} value={74} lines={['spun că au luat o decizie', 'de cumpărare după ce au', 'interacționat cu un brand', 'la un eveniment']} src="AEG Global Partnerships, The Live Effect 2026, sondaj, 12.098 de adulți" size={330} y={140} />
        </AbsoluteFill>
      ) : null}

      {/* the ask */}
      {t > 47 && t < 55.4 ? (
        <AbsoluteFill style={{ zIndex: 2 }}>
          <Iris p={inOut(seg(t, 47, 47.7))} x={1400} y={540} style={{ background: DEEP }}>
            <Rise t={t} from={47.7} to={54.6} lines={['Mai multe portaluri, tot festivalul']} font={H(96)} color={PAPER} x={96} y={90} track="-0.05em" />
            {ROW.map(([clip, sec], i) => { const p = out(seg(t, 48 + i * 0.16, 48.8 + i * 0.16)), at = { size: 320, x: 256 + i * 352, y: mix(1300, 430, p), rot: (1 - p) * 120 }; return i === 0 ? <CrowdRing key={clip} t={t} mine={0} when={() => 0} {...at} /> : <Ring key={clip} clip={clip} sec={sec + (t - 48) * 0.5} {...at} />; })}
            {PLAN.map(([n, a, b], i) => {
              const at = 50 + i * 0.9, p = back(seg(t, at, at + 0.55));
              return t < at ? null : (
                <div key={n} style={{ position: 'absolute', left: [96, 1190][i], top: 660, display: 'flex', alignItems: 'center', gap: 40, color: i ? PAPER : PINK, transform: `translateY(${(1 - p) * 420}px)`, opacity: seg(t, at, at + 0.15) }}>
                  <div style={{ font: H(210), lineHeight: '230px', letterSpacing: '-0.065em' }}>{n}</div>
                  <div style={{ font: P(40), lineHeight: 1.2, letterSpacing: '-0.02em', color: PAPER }}>{a}<br />{b}</div>
                </div>
              );
            })}
            <Rise t={t} from={50.6} to={54.6} lines={['zilesinopti.ro, 1 septembrie 2026 · nibiru.net']} font={S} color="#C9A3B5" x={96} y={960} track="0" />
          </Iris>
        </AbsoluteFill>
      ) : null}

      {t > 54.6 ? <AbsoluteFill style={{ zIndex: 3 }}><Iris p={inOut(seg(t, 54.6, 55.3))} style={{ background: PAPER }}><End t={t} at={55.2} color={INK} sub={SOFT} dot={PINK} font={H(60)} small={`500 18px/1.5 ${TXT}`} /></Iris></AbsoluteFill> : null}
      <Audio src={staticFile('audio/C.wav')} />
    </AbsoluteFill>
  );
}
