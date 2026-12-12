// Records the real app and the real portal in lockstep on one virtual clock.
import puppeteer from 'puppeteer-core';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
const S = 'C:/Users/Anto/AppData/Local/Temp/claude/s/915515126264/scratchpad';
const CHROME = 'C:/Users/Anto/AppData/Local/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-win64/chrome-headless-shell.exe';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const FPS = 60;
export const EVERY = Number(process.env.EVERY ?? 1);
export const OUT = process.env.OUT ?? `${S}/cap`;

const shim = () => {
  const realNow = performance.now.bind(performance), raf = window.requestAnimationFrame.bind(window), caf = window.cancelAnimationFrame.bind(window);
  const RD = Date, rdn = Date.now.bind(Date), st = window.setTimeout.bind(window), ct = window.clearTimeout.bind(window), si = window.setInterval.bind(window), ci = window.clearInterval.bind(window);
  let now = 0, v = false, q = [], id = 1e7, timers = new Map(), base = 0;
  performance.now = () => (v ? now : realNow());
  Date.now = () => (v ? base + now : rdn());
  window.requestAnimationFrame = (f) => { if (!v) return raf((t) => (v ? q.push([++id, f]) : f(t))); q.push([++id, f]); return id; };
  window.cancelAnimationFrame = (i) => { if (i > 1e7) q = q.filter((x) => x[0] !== i); else caf(i); };
  window.setTimeout = (f, ms = 0, ...a) => { if (!v || typeof f !== 'function') return st(f, ms, ...a); timers.set(++id, { f, a, at: now + Math.max(0, ms || 0) }); return id; };
  window.setInterval = (f, ms = 0, ...a) => { if (!v) return si(f, ms, ...a); timers.set(++id, { f, a, at: now + ms, every: Math.max(4, ms) }); return id; };
  const clear = (i) => { if (i > 1e7) timers.delete(i); else { ct(i); ci(i); } };
  window.clearTimeout = clear; window.clearInterval = clear;
  const gc = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, o) { return gc.call(this, k, /webgl/.test(k) ? { ...o, preserveDrawingBuffer: true } : o); };
  delete Element.prototype.animate; // motion falls back to its own frame loop
  const seen = new WeakSet();
  window.__films = [];
  window.__virtual = () => { now = realNow(); base = rdn() - now; v = true; };
  window.__step = async (ms) => {
    now += ms;
    for (const [i, t] of [...timers]) if (t.at <= now && timers.has(i)) { if (t.every) t.at += t.every; else timers.delete(i); try { t.f(...t.a); } catch (e) { console.error(e); } }
    for (const a of document.getAnimations()) {
      if (!seen.has(a)) { seen.add(a); a.pause(); a.currentTime = 0; continue; }
      const end = a.effect?.getComputedTiming().endTime ?? Infinity, t = (a.currentTime ?? 0) + ms;
      if (t >= end) { try { a.finish(); } catch { a.currentTime = end; } } else a.currentTime = t;
    }
    for (const f of window.__films) await f(ms);
    const r = q; q = []; for (const [, f] of r) try { f(now); } catch (e) { console.error(e); }
  };
};

// Two phone cameras fed from recordings, one picture per virtual frame.
const cameras = () => {
  const load = (dir, n) => Promise.all(Array.from({ length: n }, (_, i) => { const im = new Image(); im.src = `/cap/${dir}/${String(i + 1).padStart(4, '0')}.jpg`; return im.decode().then(() => im); }));
  const mk = async (dir, w, h) => {
    const list = await load(dir, 252), c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    let t = 0; const tracks = new Set();
    const draw = () => { const k = Math.floor((t / 1000) * 24) % (2 * 251), i = k > 251 ? 502 - k : k; g.drawImage(list[i], 0, 0, w, h); for (const x of tracks) x.requestFrame?.(); };
    draw(); let live = setInterval(() => { draw(); }, 40);
    window.__films.push(async (ms) => { if (live) { clearInterval(live); live = 0; } t += ms; draw(); await new Promise((r) => { const ch = new MessageChannel(); ch.port1.onmessage = r; ch.port2.postMessage(0); }); });
    return { open: () => { const s = c.captureStream(0), x = s.getVideoTracks()[0]; tracks.add(x); x.getSettings = () => ({ deviceId: dir, width: w, height: h }); const stop = x.stop.bind(x); x.stop = () => { tracks.delete(x); stop(); }; return s; }, reset: () => { t = 0; } };
  };
  window.__cams = Promise.all([mk('back', 1080, 1920), mk('front2', 720, 1280)]);
  const md = navigator.mediaDevices;
  md.enumerateDevices = async () => [{ kind: 'videoinput', deviceId: 'back', label: 'camera2 0, facing back' }, { kind: 'videoinput', deviceId: 'front', label: 'camera2 1, facing front' }];
  md.getUserMedia = async (c) => { if (!c.video) throw new DOMException('no mic', 'NotFoundError'); const [b, f] = await window.__cams; const front = JSON.stringify(c.video).includes('front') || JSON.stringify(c.video).includes('"user"'); return (front ? f : b).open(); };
};

export async function start({ phone = true, portal = true, portalUrl = '', wide = false, w = 2106, h = 1440 } = {}) {
  const bail = (e) => { console.log('FAILED', e?.stack ?? e); o_done.v = true; for (const k of kids) k.kill(); process.exit(1); }; process.on('uncaughtException', bail); process.on('unhandledRejection', bail);
  const o_done = { v: false }, kids = [], run = (cwd, args, ok) => { const p = spawn(process.execPath, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] }); kids.push(p); p.on('exit', (c) => { if (!o_done.v) { console.log('SERVER EXITED', c, args.join(' ').slice(0, 80)); for (const k of kids) k.kill(); process.exit(1); } }); p.stderr.on('data', (d) => process.stderr.write(d)); return new Promise((r) => p.stdout.on('data', (d) => ok.test(String(d)) && r())); };
  if (portal) await run(`${S}/w/portal`, ['--experimental-strip-types', '--no-warnings', 'server/dev.ts'], /Relay on/);
  if (phone) await run(`${S}/w/app`, ['node_modules/vite/bin/vite.js', '--port', process.env.APP_PORT ?? '5197', '--strictPort', '--bypass-lock'], /Local/);
  const launch = () => puppeteer.launch({ executablePath: CHROME, headless: 'shell', protocolTimeout: 600000, args: ['--use-angle=d3d11', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  const log = (n, p) => { p.on('pageerror', (e) => console.log(n, 'ERR', e.message.slice(0, 200))); p.on('console', (m) => ['error'].includes(m.type()) && console.log(n, m.text().slice(0, 200))); };
  const o = { kids, browsers: [] }, tab = async () => { const b = await launch(); o.browsers.push(b); return (await b.pages())[0]; };
  if (portal) {
    const p = (o.portal = await tab()); log('portal', p);
    await p.setViewport({ width: w, height: h }); await p.evaluateOnNewDocument(shim);
    await p.goto(`http://localhost:5174/${portalUrl}`, { timeout: 240000 }); await sleep(5000);
    await p.addStyleTag({ content: '#qr,#help,#link,#leave,#label,#sells,#numbers,.tag,#count,#notice{display:none!important}' });
    console.log('gpu', await p.evaluate(() => { const g = document.createElement('canvas').getContext('webgl2'), e = g.getExtension('WEBGL_debug_renderer_info'); return g.getParameter(e.UNMASKED_RENDERER_WEBGL); }));
  }
  if (phone) {
    const p = (o.phone = await tab()); log('phone', p);
    await p.setViewport(wide ? { width: 1920, height: 1080, deviceScaleFactor: 1, hasTouch: true } : { width: 390, height: 845, deviceScaleFactor: 2.77, isMobile: true, hasTouch: true });
    await p.evaluateOnNewDocument(shim); await p.evaluateOnNewDocument(cameras);
    await p.goto(`http://localhost:${process.env.APP_PORT ?? 5197}/`, { timeout: 240000, waitUntil: 'domcontentloaded' }); await sleep(6000);
    await p.addStyleTag({ content: '.th-status .t-num{display:none!important}' });
    await p.waitForSelector('.cm-shutter', { timeout: 240000 }); await sleep(4000);
    await p.evaluate(async () => {
      const g = await import('/src/state/guest.ts'), n = await import('/src/state/nearby.ts');
      const s = g.useGuest.getState(); s.setName ? s.setName('Ana') : g.useGuest.setState({ me: { ...s.me, name: 'Ana' } });
      n.markPortalScanned('gate-tokyo');
      const t = document.createElement('div'); t.id = '__touch'; t.style.cssText = 'position:fixed;z-index:99999;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;background:rgba(255,255,255,.38);border:1.5px solid rgba(255,255,255,.75);pointer-events:none;opacity:0;left:0;top:0'; document.body.append(t);
      window.__touch = (x, y, o, s = 1) => { t.style.left = x + 'px'; t.style.top = y + 'px'; t.style.opacity = o; t.style.transform = `scale(${s})`; };
    });
    await sleep(500);
  }
  const pages = [o.portal, o.phone].filter(Boolean);
  o.virtual = () => Promise.all(pages.map((p) => p.evaluate(() => window.__virtual())));
  o.step = async (n = 1) => { for (let i = 0; i < n; i++) { await Promise.all(pages.map((p) => p.evaluate((ms) => window.__step(ms), 1000 / FPS))); } };
  o.stop = async () => { o_done.v = true; for (const b of o.browsers) await b.close().catch(() => {}); for (const k of kids) k.kill(); };
  const shots = {
    portal: async () => Buffer.from(await o.portal.evaluate(async () => { const c = document.getElementById('stage'), h = c.height, k = (window.__crop ??= Object.assign(document.createElement('canvas'), { width: h, height: h })); k.getContext('2d').drawImage(c, (c.width - h) / 2, 0, h, h, 0, 0, h, h); const b = await new Promise((r) => k.toBlob(r, 'image/jpeg', 0.94)), u = new Uint8Array(await b.arrayBuffer()); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(t); }), 'base64'),
    phone: () => o.phone.screenshot({ type: 'jpeg', quality: 92, optimizeForSpeed: true }),
  };
  /** what: which screens to keep; events: { seconds: fn }. */
  o.clip = async (name, seconds, what, events = {}) => {
    for (const k of what) { const d = `${OUT}/${name}-${k}`; mkdirSync(d, { recursive: true }); }
    const N = Math.round(seconds * FPS), ev = Object.entries(events).map(([t, f]) => [Math.round(t * FPS), f]), t0 = Date.now();
    for (let i = 0; i < N; i++) {
      for (const [at, f] of ev) if (at === i) { await f(); await sleep(60); }
      if (o.each) await o.each(i / FPS);
      await o.step(1);
      if (i % EVERY === 0) for (const k of what) writeFileSync(`${OUT}/${name}-${k}/${String(i / EVERY).padStart(5, '0')}.jpg`, await shots[k]());
    }
    console.log(name, N, 'steps', ((Date.now() - t0) / 1000).toFixed(0), 's');
  };
  return o;
}
