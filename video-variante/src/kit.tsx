/** Shared parts: the recorded ring and phone, rising type, the logo. Every variant is a function of time in seconds. */
import type { CSSProperties, ReactNode } from 'react';
import { AbsoluteFill, Img, continueRender, delayRender, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { inOut, inn, mix, out, seg, smooth } from './math';

export const INK = '#0E0B0C', PAPER = '#F7F0F2', PINK = '#FFA0D1', DEEP = '#2B0A1B', GREY = '#B3A6AA';
export const CREDIT = 'Foto: nibiru.net, beach-please.ro, PinkBeachPlanet, IonutDragu, Razvan Socol, Țetcu Mircea Rareș, A.G. / Wikimedia Commons (CC BY-SA) · Filmări: Mixkit · Hartă: © OpenStreetMap contributors';
export const REAL = 'Ecranele sunt înregistrate din aplicația și portalul nostru, pe laptop. Inelul fizic și peretele cu sute de poze sunt o vizualizare. Brandurile din oglindă sunt inventate.';

const CAP = 'http://127.0.0.1:4467/';
const COUNT = { 'throw-portal': 720, 'throw-phone': 720, 'mosaic-portal': 480, 'mirror-full-portal': 516, 'golf-portal': 420, 'golf-phone': 420, 'corner-phone': 300, mapwide: 540, 'tokyo-portal': 180, 'kepra-portal': 180 } as const;
export type Clip = keyof typeof COUNT;
/** The picture of a recording at a second. Past its end it plays backwards and forwards, so nothing freezes. */
export function cap(dir: Clip, sec: number, hold = false): string {
  const n = COUNT[dir]; let i = Math.round(sec * 60);
  if (hold) i = Math.min(n - 1, Math.max(0, i)); else { i = Math.abs(i) % (2 * n - 2); if (i >= n) i = 2 * n - 2 - i; }
  return `${CAP}${dir}/${String(i).padStart(5, '0')}.jpg`;
}
export const photo = (name: string): string => staticFile(`photos/${name}.webp`);
export const PHOTOS = ['planete-apus-aerian', 'scena-mare-apus', 'trio-scena', 'glob-nibiru-seara', 'cuplu-apus', 'artificii-final-2025', 'parc-lanturi', 'tobosari-planete', 'multime-retrograde-aerian', 'beer-garden-roata', 'space-theater-dans', 'selfie-plaja', 'planete-seara', 'artificii-scena-mare-2025', 'mare-hidrobiciclete', 'central-stage-noapte', 'planete-zi', 'promenada-amurg-aerian', 'scena-mare-culoar-2024', 'parc-pendul-zi', 'terase-seara', 'arena-rock-noapte', 'obelisc-plaja', 'scena-mare-seara-2024', 'planete-avioane', 'strada-mancare-zi', 'epava-de-pe-plaja', 'epava-evangelia'];

export const useT = (): number => useCurrentFrame() / useVideoConfig().fps;
export function loadFonts(list: string[]): void {
  const h = delayRender('fonts');
  void Promise.all(list.map((f) => document.fonts.load(f, 'aăâîșțAĂÂÎȘȚ0%'))).then(() => continueRender(h));
}

const box = (w: number, h: number, x: number, y: number): CSSProperties => ({ position: 'absolute', width: w, height: h, left: x - w / 2, top: y - h / 2 });

/** The portal's recording cut out along its steel ring. x, y is its middle. */
export function Ring({ clip, sec, size, x, y, turn = 0, rot = 0, hold, style }: { clip: Clip; sec: number; size: number; x: number; y: number; turn?: number; rot?: number; hold?: boolean; style?: CSSProperties }) {
  return (
    <div style={{ ...box(size, size, x, y), perspective: size * 2.4, ...style }}>
      <div style={{ width: '100%', height: '100%', transform: `rotateY(${turn}deg) rotate(${rot}deg)` }}>
        <Img src={cap(clip, sec, hold)} style={{ width: '100%', height: '100%', clipPath: 'circle(48.35% at 50% 50%)' }} />
      </div>
    </div>
  );
}

/** A phone playing a recording of the app. h is its height. */
export function Phone({ clip, sec, h, x, y, rx = 0, ry = 0, rz = 0, hold = true, style }: { clip: Clip; sec: number; h: number; x: number; y: number; rx?: number; ry?: number; rz?: number; hold?: boolean; style?: CSSProperties }) {
  const w = (h * 1080) / 2341, b = w * 0.026, edge = Math.max(2, w * 0.008);
  return (
    <div style={{ ...box(w + b * 2, h + b * 2, x, y), perspective: h * 2.2, ...style }}>
      <div style={{ width: '100%', height: '100%', boxSizing: 'border-box', padding: b, borderRadius: w * 0.155, background: '#050405', boxShadow: `inset 0 0 0 ${edge}px #6E6568, 0 ${h * 0.05}px ${h * 0.09}px rgba(14,11,12,.38)`, transform: `rotateX(${rx}deg) rotateY(${ry}deg) rotate(${rz}deg)` }}>
        <Img src={cap(clip, sec, hold)} style={{ width: '100%', height: '100%', display: 'block', borderRadius: w * 0.13 }} />
      </div>
    </div>
  );
}

/** A paper print with a white edge. */
export function Print({ src, w, ratio = 1.4, x, y, rot = 0, style, edge = 0.045 }: { src: string; w: number; ratio?: number; x: number; y: number; rot?: number; style?: CSSProperties; edge?: number }) {
  const h = w / ratio;
  return (
    <div style={{ ...box(w, h, x, y), boxSizing: 'border-box', padding: w * edge, background: '#FFFDFD', boxShadow: `0 ${w * 0.02}px ${w * 0.06}px rgba(43,10,27,.28)`, transform: `rotate(${rot}deg)`, ...style }}>
      <Img src={src} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
    </div>
  );
}

/** Each line rises out of its own edge and leaves the same way. */
export function Rise({ t, from, to = 999, lines, font, color, x, y, right, center, gap = 0.08, lh = 1.04, track = '-0.03em', style }: { t: number; from: number; to?: number; lines: ReactNode[]; font: string; color: string; x: number; y: number; right?: boolean; center?: boolean; gap?: number; lh?: number; track?: string; style?: CSSProperties }) {
  if (t < from || t > to + 0.4) return null;
  return (
    <div style={{ position: 'absolute', ...(center ? { left: 0, right: 0, textAlign: 'center' } : { [right ? 'right' : 'left']: x, textAlign: right ? 'right' : 'left' }), top: y, font, lineHeight: lh, letterSpacing: track, color, whiteSpace: 'nowrap', display: 'flex', flexDirection: 'column', ...style }}>
      {lines.map((l, i) => {
        const a = out(seg(t, from + i * gap, from + 0.55 + i * gap)), b = inn(seg(t, to + i * 0.03, to + 0.26 + i * 0.03));
        return (
          <div key={i} style={{ overflow: 'hidden', padding: '0.2em 0.06em 0.22em', margin: '-0.2em -0.06em -0.22em' }}>
            <div style={{ transform: `translateY(${(1 - a) * 130 - b * 130}%)` }}>{l}</div>
          </div>
        );
      })}
    </div>
  );
}

/** A flat circle that opens from a point and becomes the next background. */
export function Iris({ p, x = 960, y = 540, children, style }: { p: number; x?: number; y?: number; children?: ReactNode; style?: CSSProperties }) {
  if (p <= 0) return null;
  return <AbsoluteFill style={{ clipPath: p >= 1 ? undefined : `circle(${p * 1500}px at ${x}px ${y}px)`, ...style }}>{children}</AbsoluteFill>;
}

/** The name, drawn. `at` is when the first stroke starts. */
export function Logo({ t, at, color, dot, k = 5.4, y = 330, x = 960 }: { t: number; at: number; color: string; dot: string; k?: number; y?: number; x?: number }) {
  if (t < at) return null;
  const draw = inOut(seg(t, at, at + 0.9)), ring = inOut(seg(t, at + 0.2, at + 1.05)), d = out(seg(t, at + 0.65, at + 1.1));
  return (
    <svg width={152 * k} height={72 * k} viewBox="0 0 152 72" fill="none" style={{ position: 'absolute', left: x - 76 * k, top: y, overflow: 'visible' }}>
      {['M8 64V48a16 16 0 0 1 32 0v16', 'M62 36v28', 'M84 8v40', 'M138 36v28'].map((p) => <path key={p} d={p} pathLength={1} stroke={color} strokeWidth="11" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={`${draw} 2`} opacity={draw > 0.01 ? 1 : 0} />)}
      <circle cx="100" cy="48" r="16" pathLength={1} stroke={color} strokeWidth="11" strokeLinecap="round" strokeDasharray={`${ring} 2`} transform="rotate(180 100 48)" opacity={ring > 0.01 ? 1 : 0} />
      <circle cx="62" cy="15" r={7 * d} fill={dot} /><circle cx="138" cy="15" r={7 * d} fill={dot} />
    </svg>
  );
}

export function End({ t, at, color, sub, dot, font, small }: { t: number; at: number; color: string; sub: string; dot: string; font: string; small: string }) {
  const line = (from: number): CSSProperties => ({ opacity: smooth(seg(t, from, from + 0.5)), transform: `translateY(${(1 - out(seg(t, from, from + 0.7))) * 18}px)` });
  return (
    <AbsoluteFill>
      <Logo t={t} at={at} color={color} dot={dot} />
      <div style={{ position: 'absolute', left: 0, right: 0, top: 768, textAlign: 'center', font, letterSpacing: '-0.02em', color, ...line(at + 1.1) }}>Păstrează ce contează.</div>
      <div style={{ position: 'absolute', left: 120, right: 120, bottom: 46, textAlign: 'center', font: small, color: sub, ...line(at + 1.7) }}>{REAL}<br />{CREDIT}</div>
    </AbsoluteFill>
  );
}

/** The photo's flight from the phone to the ring, with a few ghosts behind it for speed. */
export function Flight({ t, from, to, a, b, w0, w1, lift = 160, spin = 360 }: { t: number; from: number; to: number; a: [number, number]; b: [number, number]; w0: number; w1: number; lift?: number; spin?: number }) {
  if (t < from || t > to) return null;
  return (
    <AbsoluteFill style={{ perspective: 1800 }}>
      {[4, 3, 2, 1, 0].map((g) => {
        const p = seg(t - g * 0.022, from, to), e = p ** 1.7, w = mix(w0, w1, e);
        return <Img key={g} src={staticFile('img/card.jpg')} style={{ position: 'absolute', width: w, height: (w * 16) / 9, objectFit: 'cover', borderRadius: w * 0.07, border: `${w * 0.02}px solid #FFFDFD`, boxSizing: 'border-box', left: mix(a[0], b[0], e) - w / 2, top: mix(a[1], b[1], e) - (w * 8) / 9 - Math.sin(p * Math.PI) * lift, opacity: g ? 0.2 : 1, transform: `rotateX(${(1 - p) ** 1.4 * spin}deg) rotateZ(${(1 - p) * -16}deg)` }} />;
      })}
    </AbsoluteFill>
  );
}
