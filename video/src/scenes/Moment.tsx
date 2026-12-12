import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { CaptureOr, SimulatedNote } from '../captures';
import { C, hash, inOut, mix, seg } from '../theme';
import { Photo, PortalFront, Title } from '../ui';

export const PORTAL = { cx: 1330, cy: 540, r: 475 };
const CELLS = 10;
const PHOTOS = ['stage', 'beach', 'wheel', 'jump', 'moon', 'lights', 'planets', 'road', 'face-1', 'face-2', 'face-4'];

interface Block {
  x: number;
  y: number;
  k: number;
}

/** Packs a CELLS² grid: one 4×4 block, then 2×2s, then single cells. */
function pack(big: [number, number], seed: number): Block[] {
  const used = new Set<number>();
  const out: Block[] = [];
  const put = (x: number, y: number, k: number) => {
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) used.add((y + j) * CELLS + x + i);
    out.push({ x, y, k });
  };
  const free = (x: number, y: number, k: number) => {
    if (x + k > CELLS || y + k > CELLS) return false;
    for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) if (used.has((y + j) * CELLS + x + i)) return false;
    return true;
  };
  put(big[0], big[1], 4);
  const order = Array.from({ length: CELLS * CELLS }, (_, i) => i).sort((a, b) => hash(a + seed) - hash(b + seed));
  let mids = 0;
  for (const c of order) {
    if (mids === 13) break;
    const x = c % CELLS;
    const y = Math.floor(c / CELLS);
    if (free(x, y, 2)) {
      put(x, y, 2);
      mids++;
    }
  }
  for (const c of order) if (!used.has(c)) put(c % CELLS, Math.floor(c / CELLS), 1);
  return out;
}

const LAYOUTS = [pack([3, 3], 11), pack([1, 2], 57), pack([5, 4], 83)];

/** "Create your moment": a dense wall that reshuffles. The newest photo stays the largest. */
export function Mosaic({ size, at }: { size: number; at?: number }) {
  const now = useCurrentFrame();
  const f = at ?? now;
  const cell = size / CELLS;
  const step = (from: Block, to: Block, t: number): Block => ({ x: mix(from.x, to.x, t), y: mix(from.y, to.y, t), k: mix(from.k, to.k, t) });
  const n = Math.min(...LAYOUTS.map((l) => l.length));
  return (
    <div style={{ position: 'absolute', inset: 0, background: C.bg }}>
      {Array.from({ length: n }, (_, j) => {
        const i = n - 1 - j; // the largest is painted last
        const d = hash(i + 3) * 0.5;
        const a = step(LAYOUTS[0][i], LAYOUTS[1][i], seg(f, 2.5 + d, 3.6 + d, inOut));
        const b = step(a, LAYOUTS[2][i], seg(f, 5.0 + d, 6.1 + d, inOut));
        const grow = i === 0 ? 1 : seg(f, 0.35 + Math.hypot(LAYOUTS[0][i].x - 4.5, LAYOUTS[0][i].y - 4.5) * 0.11, 1.0 + Math.hypot(LAYOUTS[0][i].x - 4.5, LAYOUTS[0][i].y - 4.5) * 0.11);
        const gap = 3;
        const name = i === 0 ? 'friends' : PHOTOS[Math.floor(hash(i * 5.3) * PHOTOS.length)];
        return (
          <div
            key={i}
            style={{
              position: 'absolute',
              left: b.x * cell + gap,
              top: b.y * cell + gap,
              width: b.k * cell - gap * 2,
              height: b.k * cell - gap * 2,
              borderRadius: 6 + b.k * 4,
              overflow: 'hidden',
              opacity: grow,
              scale: String(mix(0.6, 1, grow)),
            }}
          >
            <Photo name={name} style={{ objectPosition: `50% ${i === 0 ? 70 : 35 + hash(i) * 55}%`, scale: String(i === 0 ? 1 : 1 + hash(i + 2) * 0.9) }} />
          </div>
        );
      })}
    </div>
  );
}

export function Moment() {
  return (
    <AbsoluteFill style={{ background: C.bg }}>
      <PortalFront {...PORTAL}>
        <CaptureOr name="moment">
          <FadeFromCity />
        </CaptureOr>
      </PortalFront>
      <Title lines={['Creează-ți', 'momentul.']} from={0.7} to={3.6} top={430} size={104} />
      <Title lines={['Pozele voastre', 'devin portalul.']} from={3.8} to={7.4} top={430} size={88} />
      <SimulatedNote name="moment" />
    </AbsoluteFill>
  );
}

/** Match cut: the map scene ends on Portal Tokyo, and the wall builds over it. */
function FadeFromCity() {
  const f = useCurrentFrame();
  return (
    <>
      <Photo name="tokyo" />
      <div style={{ position: 'absolute', inset: 0, opacity: seg(f, 0.15, 0.6) }}>
        <Mosaic size={PORTAL.r * 2} />
      </div>
    </>
  );
}
