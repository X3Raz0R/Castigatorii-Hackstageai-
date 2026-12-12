/** One portal at one small event: everyone throws, and every photo is a small note on the same wall. A visualisation of the portal, not a recording. */
import type { CSSProperties } from 'react';
import { AbsoluteFill, Img, staticFile } from 'remotion';
import { PINK, Ring } from './kit';
import { clamp, mix, out, rnd, seg, smooth } from './math';

const N = 320, THUMBS = 137, GOLDEN = Math.PI * (3 - Math.sqrt(5)), NOTE = 0.142;
/** The opening's radius as a share of the ring's size. */
const OPEN = 0.3765;
/** Your photo's place, in opening radii from the middle. */
export const MINE: [number, number] = [0.2, -0.16];
export const thumb = (i: number): string => staticFile(`thumbs/${((i % THUMBS) + THUMBS) % THUMBS}.jpg`);
/** Notes land all over the wall, never beside the last one. */
const PLACE = Array.from({ length: N }, (_, k) => { const i = (k * 197) % N, r = 0.985 * Math.sqrt((i + 0.5) / N), a = i * GOLDEN; return [Math.cos(a) * r + (rnd(k) - 0.5) * 0.03, Math.sin(a) * r + (rnd(k + 500) - 0.5) * 0.03, (rnd(k + 900) - 0.5) * 26] as const; });

/** `when(i)` is the second the i-th of 320 notes lands; `mine` is when yours does. */
export function CrowdRing({ t, size, x, y, when, mine, turn = 0, rot = 0, style }: { t: number; size: number; x: number; y: number; when: (i: number) => number; mine: number; turn?: number; rot?: number; style?: CSSProperties }) {
  const R = size * OPEN, w = NOTE * R;
  const note = (i: number, src: string, px: number, py: number, deg: number, at: number, own: boolean) => {
    if (t < at) return null;
    const p = out(seg(t, at, at + 0.42)), s = w * (own ? 1.2 : 1), k = mix(own ? 1.9 : 2.8, 1, p);
    return <Img key={i} src={src} style={{ position: 'absolute', left: R + px * R - s / 2, top: R + (py + (own ? 0 : (1 - p) * 0.5)) * R - s / 2, width: s, height: s, boxSizing: 'border-box', objectFit: 'cover', objectPosition: '50% 22%', border: `${s * 0.055}px solid ${own ? PINK : '#FFFDFD'}`, boxShadow: `0 ${s * 0.03}px ${s * 0.1}px rgba(10,6,8,.5)`, transform: `rotate(${deg}deg) scale(${k})`, opacity: seg(t, at, at + 0.1) }} />;
  };
  return (
    <div style={{ position: 'absolute', left: x - size / 2, top: y - size / 2, width: size, height: size, perspective: size * 2.4, ...style }}>
      <div style={{ position: 'absolute', inset: 0, transform: `rotateY(${turn}deg) rotate(${rot}deg)` }}>
        <Ring clip="kepra-portal" sec={0} size={size} x={size / 2} y={size / 2} />
        <div style={{ position: 'absolute', left: size / 2 - R, top: size / 2 - R, width: R * 2, height: R * 2, borderRadius: '50%', overflow: 'hidden', background: '#1B1618' }}>
          {PLACE.map(([px, py, deg], i) => note(i, thumb(i), px, py, deg, when(i), false))}
          {note(N, staticFile('img/card.jpg'), MINE[0], MINE[1], -4, mine, true)}
          <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', boxShadow: `inset 0 ${R * 0.02}px ${R * 0.07}px rgba(10,6,8,.75)` }} />
        </div>
      </div>
    </div>
  );
}
/** Where your photo sits on the screen. */
export const mineAt = (x: number, y: number, size: number): [number, number] => [x + MINE[0] * size * OPEN, y + MINE[1] * size * OPEN];
/** The camera sits on your photo (p = 0) and pulls back until the whole portal is in view (p = 1). */
export function pull(p: number, zoom: number, ring: [number, number, number], to: [number, number] = [960, 540]): CSSProperties {
  const z = zoom ** (1 - p), m = mineAt(...ring), k = (z - 1) / (zoom - 1), sx = mix(m[0], to[0], k), sy = mix(m[1], to[1], k);
  return { position: 'absolute', inset: 0, transformOrigin: '0 0', transform: `translate(${sx - m[0] * z}px, ${sy - m[1] * z}px) scale(${z})` };
}

/** A row of raised phones, each with its own photo; they flick one after another and the photos fly to the ring. */
export function Throwers({ t, from, to, ring, every = 1.15 }: { t: number; from: number; to: number; ring: [number, number, number]; every?: number }) {
  if (t < from - 0.6 || t > to + 0.8) return null;
  const n = 11, R = ring[2] * OPEN, order = [5, 2, 8, 0, 6, 10, 3, 7, 1, 9, 4];
  const phones = Array.from({ length: n }, (_, i) => {
    const x = 60 + (i * 1800) / (n - 1), bend = ((i - (n - 1) / 2) / ((n - 1) / 2)) ** 2, y = 985 - bend * 60 + (i % 2) * 46, rz = (x - 960) / 1000 * 11, h = 400 + (i % 3) * 26, w = h * 0.47;
    const start = from + order.indexOf(i) * (every / n), k = Math.floor((t - start) / every), l = t - start - k * every, live = t >= start && start + k * every < to;
    const up = live ? out(seg(l, 0, 0.12)) * (1 - smooth(seg(l, 0.2, 0.65))) : 0, wind = live || k < 0 ? smooth(seg(l, every - 0.28, every)) * (start + (k + 1) * every < to ? 1 : 0) : 0;
    return { i, x, y, rz, h, w, k, l, live, dy: -92 * up + 34 * wind, tilt: -26 * up + 16 * wind, come: out(seg(t, from - 0.6 + i * 0.03, from + i * 0.03)), leave: smooth(seg(t, to, to + 0.6)) };
  });
  return (
    <AbsoluteFill>
      {phones.flatMap((p) => [0, 1].map((b) => {
        const l = p.l + b * every, k = p.k - b, p0 = seg(l, 0.04, 0.72); if (!p.live && b === 0) return null; if (k < 0 || p0 <= 0 || p0 >= 1) return null;
        const seed = p.i * 31 + k * 7, a = rnd(seed) * 6.28, r = Math.sqrt(rnd(seed + 1)) * R * 0.85, e = p0 ** 1.35, s = mix(150, 56, e), tx = ring[0] + Math.cos(a) * r, ty = ring[1] + Math.sin(a) * r;
        return <Img key={`${p.i}-${k}`} src={thumb(p.i * 13 + k * 5)} style={{ position: 'absolute', width: s, height: s, left: mix(p.x, tx, e) - s / 2, top: mix(p.y - p.h * 0.45, ty, e) - Math.sin(p0 * Math.PI) * 130 - s / 2, border: `${s * 0.05}px solid #FFFDFD`, boxSizing: 'border-box', transform: `rotate(${(1 - p0) * (rnd(seed + 2) - 0.5) * 420}deg)`, opacity: 1 - seg(p0, 0.94, 1) }} />;
      }))}
      {phones.map((p) => (
        <div key={p.i} style={{ position: 'absolute', left: p.x - p.w / 2, top: p.y - p.h / 2 + (1 - p.come) * 520 + p.leave * 560 + p.dy, width: p.w, height: p.h, perspective: 900 }}>
          <div style={{ width: '100%', height: '100%', boxSizing: 'border-box', padding: p.w * 0.035, borderRadius: p.w * 0.17, background: '#050405', boxShadow: 'inset 0 0 0 2px #6E6568, 0 14px 34px rgba(14,11,12,.4)', transform: `rotate(${p.rz}deg) rotateX(${p.tilt}deg)` }}>
            <div style={{ width: '100%', height: '100%', borderRadius: p.w * 0.14, overflow: 'hidden', background: '#1B1618' }}>
              <Img src={thumb(p.i * 13 + (clamp(p.k, -1, 99) + 1) * 5)} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', transform: p.k >= 0 && p.live ? `translateY(${(1 - out(seg(p.l, 0.1, 0.42))) * 100}%)` : undefined }} />
            </div>
          </div>
        </div>
      ))}
    </AbsoluteFill>
  );
}
