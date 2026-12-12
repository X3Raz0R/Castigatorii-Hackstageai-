import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { C, FONT, inOut, mix, pop, seg } from '../theme';
import { Photo, Title } from '../ui';

const CHATS = [
  { name: 'Nibiru 2026', photo: 'stage', y: 120 },
  { name: 'Ana', photo: 'moon', y: 250 },
  { name: 'Plaja final', photo: 'jump', y: 60 },
  { name: 'Plaja final 2', photo: 'beach', y: 320 },
  { name: 'Mihai', photo: 'wheel', y: 150 },
  { name: 'Fără Radu', photo: 'lights', y: 270 },
];
const W = 236;
const H = 420;
const GAP = 34;

/** Where the photos collapse to: the shutter of the next scene. */
export const SHUTTER = { x: 1330, y: 540 + 1.1 * (844 / 2 - 47 - 44.5), r: 44.5 * 1.1 };

/** Six chats, each with one photo of the same night. Then everything closes into one ring. */
export function Scattered() {
  const f = useCurrentFrame();
  const left = 120;
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      {CHATS.map((c, i) => {
        const t = pop(f, 0.15 + i * 0.13, 26, 170);
        const go = seg(f, 4.1 + i * 0.045, 5.0 + i * 0.045, inOut);
        const x0 = left + i * (W + GAP) + W / 2;
        const y0 = 520 + c.y * 0.42 + H / 2 - 60;
        const x = mix(x0, SHUTTER.x, go);
        const y = mix(y0 + (1 - t) * 620 - f * 0.12, SHUTTER.y, go);
        const w = mix(W, SHUTTER.r * 2, go);
        const h = mix(H, SHUTTER.r * 2, go);
        const pad = mix(13, 0, go);
        return (
          <div key={c.name} style={{ position: 'absolute', left: x - w / 2, top: y - h / 2, width: w, height: h, borderRadius: mix(34, SHUTTER.r, go), background: C.surface, overflow: 'hidden' }}>
            <div style={{ position: 'absolute', left: 21, top: 21, font: `600 25px ${FONT}`, letterSpacing: '-0.02em', color: C.text, opacity: 1 - seg(f, 4.0, 4.3), whiteSpace: 'nowrap' }}>{c.name}</div>
            <div style={{ position: 'absolute', left: pad, right: pad, bottom: pad, top: mix(70, 0, go), borderRadius: mix(21, SHUTTER.r, go), overflow: 'hidden' }}>
              <Photo name={c.photo} />
            </div>
          </div>
        );
      })}
      <Title lines={['Pozele din aceeași seară', 'ajung în șase locuri.']} from={0.5} to={4.2} top={150} />
    </AbsoluteFill>
  );
}
