import { start, sleep } from './rig.mjs';
const o = await start({ portal: false }); const p = o.phone; const touch = (x, y, a, s) => p.evaluate((...q) => window.__touch(...q), x, y, a, s);
try {
  await sleep(4000); await p.evaluate(async () => { for (const c of await window.__cams) c.reset(); }); await o.virtual(); await o.step(10);
  let down = false, b = null;
  o.each = async (t) => {
    const k = Math.max(0, Math.min(1, (t - 0.7) / 1.0)), e = k * k * (3 - 2 * k);
    if (t >= 0.5 && t < 1.7) { if (!down) { down = true; await p.mouse.move(34, 34); await p.mouse.down(); } const x = 34 + 200 * e, y = 34 + 330 * e; await p.mouse.move(x, y); await touch(x, y, 1, .82); }
    if (down && t >= 1.75) { down = false; await p.mouse.up(); await touch(-99, -99, 0); }
    if (t > 2.1) await p.evaluate((k) => { const m = window.__nibiMap.map; window.__b ??= [m.getBearing(), m.getZoom(), m.getPitch()]; const e = k * k * (3 - 2 * k); m.jumpTo({ bearing: window.__b[0] - 34 * e, zoom: window.__b[1] + .25 * e, pitch: window.__b[2] }); }, Math.min(1, (t - 2.1) / 3));
  };
  await o.clip('corner', 5, ['phone']);
} finally { await o.stop(); } process.exit(0);
