import { start, sleep, OUT, EVERY, FPS } from './rig.mjs'; import { writeFileSync, mkdirSync } from 'node:fs';
const o = await start({ portal: false, wide: true }); const p = o.phone; const d = `${OUT}/mapwide`; mkdirSync(d, { recursive: true });
try {
  await p.evaluate(async () => (await import('/src/state/ui.ts')).useUi.getState().setFace('map')); await sleep(10000);
  await p.addStyleTag({ content: 'body *{visibility:hidden!important} canvas.maplibregl-canvas{visibility:visible!important}' });
  await o.virtual(); const N = 9 * FPS;
  for (let i = 0; i < N; i++) {
    await p.evaluate((k) => {
      const e = k * k * k * (k * (6 * k - 15) + 10), L = (a, b, x = e) => a + (b - a) * x, m = window.__nibiMap.map;
      m.jumpTo({ center: [L(28.64378, 28.6433, e), L(43.96433, 43.9640, e)], zoom: L(20.3, 17.62), pitch: L(62, 60), bearing: L(166, 146, e * .6 + k * .4) });
    }, i / (N - 1));
    await o.step(1); if (i % EVERY === 0) writeFileSync(`${d}/${String(i / EVERY).padStart(5, '0')}.jpg`, await p.screenshot({ type: 'jpeg', quality: 92, optimizeForSpeed: true }));
  }
} finally { await o.stop(); } process.exit(0);
