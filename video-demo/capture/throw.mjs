import { start, sleep, OUT } from './rig.mjs'; import { createRequire } from 'node:module'; import { readFileSync } from 'node:fs';
const S='C:/Users/Anto/AppData/Local/Temp/claude/s/915515126264/scratchpad', WS=createRequire(`${S}/w/portal/package.json`)('ws');
const o = await start(); const p = o.phone;
const touch = (x, y, a, s) => p.evaluate((...q) => window.__touch(...q), x, y, a, s);
const at = async (sel) => p.evaluate((sel) => { const e = [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') + ' ' + b.textContent).includes(sel)); const r = e?.getBoundingClientRect(); return r ? [r.x + r.width / 2, r.y + r.height / 2] : null; }, sel);
const ease = (k) => (k < .5 ? 2 * k * k : 1 - (2 - 2 * k) ** 2 / 2);
let q = null; // { sel|xy, t0 } press playing
const tap = (sel) => async () => { const c = Array.isArray(sel) ? sel : await at(sel); if (!c) { console.log('missing', sel); return; } await touch(c[0], c[1], 1, .82); await p.mouse.move(c[0], c[1]); await p.mouse.down(); };
const up = async () => { await p.mouse.up(); await p.evaluate(() => window.__touch(-99, -99, 0)); };
try {
  await p.evaluate(() => [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === 'Poză cu ambele camere').click());
  await sleep(6000);
  await p.evaluate(async () => { for (const c of await window.__cams) c.reset(); });
  await o.virtual(); await o.step(20);
  let drag = null;
  o.each = async (t) => { if (drag && t >= drag.t0) { const k = Math.min(1, (t - drag.t0) / drag.d), y = drag.y - drag.len * k * k; await p.mouse.move(drag.x, y); await touch(drag.x, y, k < 1 ? 1 : 0, .82); if (k >= 1) { drag = null; await up(); } } };
  // 0 camera · 3.0 shutter · 4.6 "Aruncă pe Portal" · 7.0 swipe up · portal runs along
  await o.clip('throw', 12, ['phone', 'portal'], {
    3.0: tap('Fă poză'), 3.12: up, 5.0: tap('Aruncă pe'), 5.12: up,
    7.2: async () => { await touch(195, 560, 1, .82); await p.mouse.move(195, 560); await p.mouse.down(); drag = { x: 195, y: 560, len: 260, t0: 7.35, d: 0.2 }; },
  });
  o.each = null;
  // The same photo joins everybody's: mode 2.
  await o.portal.keyboard.press('2');
  const ws = new WS('ws://localhost:5180/ws'); await new Promise((r) => ws.on('open', r));
  const send = (m) => ws.send(JSON.stringify(m)), gateId = 'gate-tokyo'; send({ t: 'hello', role: 'phone', guest: { id: 'g-mara-cap', name: 'Mara', hue: 330 }, key: 'cap-key-2' });
  const arm = async (id, file, w, h) => { await fetch(`http://localhost:5180/media/${id}/main`, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: readFileSync(`${S}/real/${file}`) }); const shot = { id, authorId: 'g-mara-cap', authorName: 'Mara', takenAt: Date.now(), media: 'photo', w, h, double: false, target: { kind: 'me' }, zoneId: null }; send({ t: 'shot', shot }); send({ t: 'portal.arm', gateId, shot }); };
  await arm('cap-a', 'cuplu-apus.jpg', 2560, 1707); await arm('cap-b', 'tobosari-planete.jpg', 2560, 1707); await sleep(2500);
  await o.clip('mosaic', 8, ['portal'], { 2.6: () => send({ t: 'portal.throw', gateId, shotId: 'cap-a', speed: 0.9 }), 4.6: () => send({ t: 'portal.throw', gateId, shotId: 'cap-b', speed: 0.85 }) });
  for (let i = 0; i < 1; i++) { await o.portal.keyboard.press('1'); await o.step(60); }
  await o.clip('tokyo', 3, ['portal']);
  await o.portal.keyboard.press('w'); await o.step(150);
  await o.clip('kepra', 3, ['portal']);
} finally { await o.stop(); }
process.exit(0);
