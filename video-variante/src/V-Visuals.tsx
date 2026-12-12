/** Stills for the slides. Transparent wherever the picture is an object, full frame where it is a background. */
import '@fontsource-variable/unbounded/wght.css';
import { AbsoluteFill, Img, staticFile } from 'remotion';
import { CrowdRing, pull } from './crowd';
import { DEEP, INK, Logo, PAPER, PHOTOS, PINK, Phone, Print, Ring, cap, loadFonts, photo } from './kit';
import type { Clip } from './kit';
import { mix, rnd } from './math';

loadFonts(['800 80px "Unbounded Variable"']);
const RINGS: Record<string, [Clip, number]> = { 'inel-tokyo': ['tokyo-portal', 1], 'inel-poza-aruncata': ['throw-portal', 10], 'inel-pozele-tuturor': ['mosaic-portal', 0.9], 'inel-oglinda-tu': ['mirror-full-portal', 0.6], 'inel-oglinda-suc': ['mirror-full-portal', 3], 'inel-oglinda-disco': ['mirror-full-portal', 5], 'inel-oglinda-planete': ['mirror-full-portal', 6.3], 'inel-golf': ['golf-portal', 3], 'inel-cosmos': ['kepra-portal', 1] };
const PHONES: Record<string, [Clip, number]> = { 'telefon-camera': ['throw-phone', 2], 'telefon-gest': ['throw-phone', 6], 'telefon-pe-portal': ['throw-phone', 10], 'telefon-harta': ['corner-phone', 4.4], 'telefon-colt': ['corner-phone', 1.4], 'telefon-golf': ['golf-phone', 2] };
const GONE = new Set(Array.from({ length: 40 }, (_, i) => i).sort((a, b) => rnd(a + 3) - rnd(b + 3)).filter((i) => i !== 12).slice(0, 25));

export const RING_NAMES = Object.keys(RINGS), PHONE_NAMES = Object.keys(PHONES);
export const SCENES = ['fundal-gramada-poze', 'grila-62-la-suta', 'carusel-poze', 'harta-nibiru', 'logo-inchis', 'logo-deschis', 'cuvant-tokyo', 'cuvant-oglinda', 'cuvant-golf'];

export function Visual({ name }: { name: string }) {
  if (RINGS[name]) return <Ring clip={RINGS[name][0]} sec={RINGS[name][1]} size={1440} x={720} y={720} />;
  if (PHONES[name]) return <Phone clip={PHONES[name][0]} sec={PHONES[name][1]} h={2200} x={600} y={1200} style={{ filter: 'none' }} />;
  if (name === 'inel-sute-de-poze') return <CrowdRing t={9} size={1440} x={720} y={720} mine={0} when={() => 0} />;
  if (name === 'aproape-poza-ta') return <div style={pull(0, 5.2, [960, 540, 1000])}><CrowdRing t={9} size={1000} x={960} y={540} mine={0} when={(i) => (i < 230 ? 0 : 99)} /></div>;
  if (name === 'fundal-gramada-poze') return (
    <AbsoluteFill style={{ background: PAPER }}>
      {Array.from({ length: 46 }, (_, i) => <Print key={i} src={photo(PHOTOS[(i * 5) % PHOTOS.length])} w={470} x={60 + rnd(i * 3 + 1) * 1800} y={40 + rnd(i * 3 + 2) * 1000} rot={(rnd(i * 3) - 0.5) * 44} />)}
    </AbsoluteFill>
  );
  if (name === 'grila-62-la-suta') return (
    <AbsoluteFill>
      {Array.from({ length: 40 }, (_, i) => (
        <div key={i} style={{ position: 'absolute', left: 250 + (i % 8) * 182, top: 10 + Math.floor(i / 8) * 214, width: 132, height: 204, boxSizing: 'border-box', padding: 6, borderRadius: 25, background: DEEP }}>
          <div style={{ width: '100%', height: '100%', borderRadius: 19, overflow: 'hidden', background: '#4A2438' }}>{GONE.has(i) ? null : <Img src={i === 12 ? staticFile('img/card.jpg') : photo(PHOTOS[i % PHOTOS.length])} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}</div>
        </div>
      ))}
    </AbsoluteFill>
  );
  if (name === 'carusel-poze') return (
    <AbsoluteFill style={{ transform: 'rotate(-7deg)' }}>
      {[0, 1].map((front) => (
        <AbsoluteFill key={front}>
          {front ? <div style={{ position: 'absolute', inset: 0, transform: 'rotate(7deg)' }}><Ring clip="mosaic-portal" sec={0.9} size={760} x={960} y={540} /></div> : null}
          {PHOTOS.slice(0, 22).map((p, i) => { const a = (i / 22) * Math.PI * 2 + 0.3, s = Math.sin(a), near = (s + 1) / 2; return (s > 0 ? 1 : 0) !== front ? null : <Print key={p} src={photo(p)} w={mix(170, 320, near)} x={960 + Math.cos(a) * 800} y={545 + s * 235} rot={(rnd(i) - 0.5) * 12 + 7} style={{ zIndex: Math.round(near * 50) }} />; })}
        </AbsoluteFill>
      ))}
    </AbsoluteFill>
  );
  if (name === 'harta-nibiru') return <Img src={cap('mapwide', 5.6, true)} style={{ width: 1920, height: 1080 }} />;
  if (name.startsWith('logo')) return <Logo t={9} at={0} color={name === 'logo-inchis' ? INK : name === 'logo-pe-roz' ? DEEP : PAPER} dot={name === 'logo-pe-roz' ? PAPER : PINK} k={12} y={110} />;
  const [pre, post, clip, sec, ink, w0, w1] = ({ 'cuvant-tokyo': ['T', 'KYO', 'tokyo-portal', 1, '#FF7A3D', 0.829, 2.792], 'cuvant-oglinda': ['', 'GLINDĂ', 'mirror-full-portal', 3, '#FF4D5E', 0, 5], 'cuvant-golf': ['G', 'LF', 'golf-portal', 3, '#8FE3C4', 0.97, 1.553] } as Record<string, [string, string, Clip, number, string, number, number]>)[name];
  const L = w0 * 1290 + (w0 ? 34 : 0), R = w1 * 1290 + 34, z = 1800 / (L + R + 1000), font = "800 1290px/1000px 'Unbounded Variable'";
  return (
    <div style={{ position: 'absolute', left: 960, top: 540, transform: `scale(${z}) translateX(${-(R - L) / 2}px)` }}>
      <div style={{ position: 'absolute', right: 534, top: -500, font, color: ink, whiteSpace: 'nowrap' }}>{pre}</div>
      <div style={{ position: 'absolute', left: 534, top: -500, font, color: ink, whiteSpace: 'nowrap' }}>{post}</div>
      <Ring clip={clip} sec={sec} size={1000} x={0} y={0} />
    </div>
  );
}
