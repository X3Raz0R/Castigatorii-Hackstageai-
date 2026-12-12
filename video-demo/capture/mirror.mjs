import { start, sleep, OUT } from './rig.mjs';
const o = await start({ phone: false, portalUrl: '?film=/film/petrecere.mp4' });
try {
  await o.portal.keyboard.press('4'); await sleep(15000);
  console.log(await o.portal.evaluate(() => [window.nibiMirror.cam.state, window.nibiMirror.lastSeen, window.nibiMirror.present].join()));
  await o.portal.evaluate((from) => { const v = window.nibiMirror.cam.video; v.pause(); v.currentTime = from; let t = from, last = -1; window.__films.push(async (ms) => { t += ms / 1000; const k = Math.floor(t * 25); if (k === last) return; last = k; await new Promise((r) => { v.onseeked = r; v.currentTime = (k + .5) / 25; }); }); }, Number(process.env.FROM ?? 0.5));
  await o.virtual();
  o.each = async () => sleep(Number(process.env.LAG ?? 60));
  await o.step(30);
  // First a plain mirror, then the line passes and everybody is dressed.
  let sp = 1; const pick = (id) => o.portal.evaluate((id) => { const g = window.nibiMirror; let i = 0; while (i++ < 12 && g.campaign.id !== id) g.choose(1); }, id);
  if (process.env.SPLIT) { await pick('cola'); const side = Number(process.env.SIDE ?? 1); await o.portal.evaluate((v) => { window.nibiMirror.split = v; }, side * 1.02); await o.step(60); const lag = o.each; let T = 0; o.each = async (t) => { await lag(); const k = Math.max(0, Math.min(1, (t - 1.5) / 0.8)), e = k * k * (3 - 2 * k); await o.portal.evaluate((v) => { window.nibiMirror.split = v; }, k >= 1 ? null : side * (1.02 - 2.04 * e)); };
    await o.clip('mirror-full', 8.6, ['portal'], { 4.0: () => pick('disco'), 6.1: () => pick('planete') }); } else
  for (const look of (process.env.LOOKS ?? '0,1,2,3,4,5,6,7').split(',').map(Number)) {
    const n = await o.portal.evaluate((k) => { const g = window.nibiMirror; let i = 0; while (i++ < 12 && g.campaign.id !== ['planete','cola','parfum','haine','disco','kepra','tokyo','tv'][k]) g.choose(1); return g.campaign.id; }, look);
    await o.clip(`mirror-${n}`, Number(process.env.SEC ?? 2), ['portal']);
  }
} finally { await o.stop(); } process.exit(0);
