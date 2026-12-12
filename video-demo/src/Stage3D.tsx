/** One film frame of the hall: loads the recordings' pictures for this moment, then draws, with motion blur where things are fast. */
import { useEffect, useRef, useState } from 'react';
import { AbsoluteFill, continueRender, delayRender, cancelRender, staticFile, useCurrentFrame } from 'remotion';
import { FPS, pictures, shot } from './story';
import { World } from './world';

/** The recordings are big and stay out of the bundle: scripts/serve.mjs hands them out. */
export const CAP = 'http://127.0.0.1:4466/';
const W = 1920, H = 1080, SUB = 9;

const cache = new Map<string, Promise<ImageBitmap>>();
function bitmap(url: string, flip = true): Promise<ImageBitmap> {
  let p = cache.get(url);
  if (!p) {
    p = fetch(url).then((r) => { if (!r.ok) throw new Error(`${r.status} ${url}`); return r.blob(); }).then((b) => createImageBitmap(b, { imageOrientation: flip ? 'flipY' : 'none', colorSpaceConversion: 'none', premultiplyAlpha: 'none' }));
    cache.set(url, p);
    if (cache.size > 24) { const k = cache.keys().next().value as string; cache.delete(k); }
  }
  return p;
}

export function Stage3D() {
  const frame = useCurrentFrame(), t = frame / FPS;
  const back = useRef<HTMLCanvasElement>(null), front = useRef<HTMLCanvasElement>(null), world = useRef<World | null>(null);
  const [gl] = useState(() => document.createElement('canvas'));
  const s = shot(t);

  useEffect(() => {
    const handle = delayRender(`frame ${frame}`, { timeoutInMilliseconds: 120000 });
    let live = true;
    void (async () => {
      world.current ??= new World(gl, W, H);
      const p = pictures(t), w = world.current, get = (x: string | null) => (x ? bitmap(CAP + x) : null);
      const [d, b, ph, card] = await Promise.all([get(p.disc), get(p.back), get(p.phone), t < 8.2 ? bitmap(staticFile('img/card.jpg')) : null]);
      if (!live) return continueRender(handle);
      w.load('disc', d); w.load('back', b); w.load('phone', ph); w.load('card', card);
      const n = s.blur ? SUB : 1;
      for (const [layer, el] of [['back', back.current], ['front', front.current]] as const) {
        const g = el?.getContext('2d'); if (!g) continue;
        g.globalCompositeOperation = 'copy'; g.globalAlpha = 1; g.clearRect(0, 0, W, H);
        if (layer === 'front' && !s.phone.show && !s.card) continue;
        for (let i = 0; i < n; i++) {
          // Half a frame of open shutter, doubled so fast moves read at 60 a second.
          w.draw(n === 1 ? s : shot(t + (i / n - 0.5) * (1.1 / FPS)), layer);
          if (n === 1) { g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; } else { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 1 / n; }
          if (i === 0) g.clearRect(0, 0, W, H);
          g.drawImage(gl, 0, 0);
        }
      }
      continueRender(handle);
    })().catch((e) => cancelRender(e));
    return () => { live = false; };
  }, [frame]);

  return (
    <AbsoluteFill>
      <canvas ref={back} width={W} height={H} style={{ position: 'absolute', filter: s.soft > 0.3 ? `blur(${s.soft}px) brightness(0.8)` : undefined, transform: s.soft > 0.3 ? 'scale(1.04)' : undefined }} />
      <canvas ref={front} width={W} height={H} style={{ position: 'absolute' }} />
    </AbsoluteFill>
  );
}
