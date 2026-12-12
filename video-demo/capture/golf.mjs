import { start, sleep } from './rig.mjs';
const o = await start(); const p = o.phone;
const touch = (x, y, a, s) => p.evaluate((...q) => window.__touch(...q), x, y, a, s);
try {
  await o.portal.keyboard.press('3'); await sleep(800);
  await p.evaluate(async () => (await import('/src/state/ui.ts')).useUi.getState().open({ kind: 'golf', gateId: 'gate-tokyo' }));
  await sleep(3000); await o.virtual(); await o.step(60);
  const c = await p.evaluate(() => { const r = document.querySelector('.gf-ball').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  console.log('ball', c); const PX = Number(process.env.PULL ?? 100), DX = Number(process.env.DX ?? 0);
  let down = false;
  o.each = async (t) => {
    const k = Math.max(0, Math.min(1, (t - 0.5) / 0.9)), e = k * k * (3 - 2 * k);
    if (t >= 0.5 && !down && t < 1.6) { down = true; await p.mouse.move(c[0], c[1]); await p.mouse.down(); }
    if (down) { const x = c[0] + DX * e, y = c[1] + PX * e; await p.mouse.move(x, y); await touch(x, y, 1, .82); if (t >= 1.7) { down = false; await p.mouse.up(); await touch(-99, -99, 0); } }
  };
  await o.clip('golf', Number(process.env.SEC ?? 7), ['phone', 'portal']);
} finally { await o.stop(); } process.exit(0);
