import '@fontsource-variable/inter';
import '@fontsource-variable/unbounded';
import './style.css';
import { DEMO_GATE_ID } from '../../shared/v2.ts';
import type { PortalNow, ServerMsg, Shot } from '../../shared/v2.ts';
import { Golf } from './golf/golf.ts';
import { RELAY_URL, connect } from './link.ts';
import { Live } from './live.ts';
import { Mosaic } from './mosaic/mosaic.ts';
import { getPhoto, initPhotos } from './photos.ts';
import type { Photo } from './photos.ts';
import { showQr } from './qr.ts';
import { loadSamples } from './samples.ts';
import { sound, unlockSound } from './sound.ts';
import { Stage } from './stage.ts';
import { Throws } from './throws.ts';
import { Planet } from './worlds/planet.ts';
import { Tokyo } from './worlds/tokyo.ts';

type Mode = 'throw' | 'moment' | 'golf';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const gateId = DEMO_GATE_ID;

const stage = new Stage($<HTMLCanvasElement>('stage'));
initPhotos(stage.renderer);

// ── with the phone's screen mirrored at the left (/?mirror=1 or key M) ──

let mirror = new URLSearchParams(location.search).get('mirror') === '1';
function setMirror(on: boolean): void {
  mirror = on;
  stage.phone = on;
  document.body.classList.toggle('mirror', on);
  // So a reload keeps it.
  history.replaceState(null, '', on ? '/?mirror=1' : '/');
}
setMirror(mirror);

// ── what can stand in the ring ──

const places = [
  { world: new Tokyo(), name: 'Tokyo' },
  { world: new Planet(), name: 'Planeta Kepra' },
];
let placeIndex = 0;
const mosaic = new Mosaic(() => {
  if (mode === 'moment') sound.shuffle();
});
const golf = new Golf({
  state: (state) => link.send({ t: 'golf.state', gateId, state }),
  label: (text) => {
    golfLabel = text;
    refreshLabel();
  },
  celebrate: () => stage.impact(0, 0.2, 0.5),
});

let mode: Mode = 'throw';
let golfLabel = 'Golf';
let showing: Photo | null = null;
let lastShown = { id: '', at: 0 };

// ── the line under the ring ──

const label = $('label');
let labelText = '';
let labelTimer: ReturnType<typeof setTimeout> | undefined;

function refreshLabel(): void {
  const idle = mode === 'throw' ? places[placeIndex].name : mode === 'moment' ? 'Create your moment' : golfLabel;
  const text = showing ? showing.author || 'Cineva' : idle;
  if (text === labelText) return;
  labelText = text;
  label.classList.add('swap');
  clearTimeout(labelTimer);
  labelTimer = setTimeout(() => {
    label.textContent = labelText;
    label.classList.toggle('author', showing !== null);
    label.classList.remove('swap');
  }, 180);
}

/** Tells the phones that watch what they are looking at. */
let told = '';
function tellNow(force = false): void {
  const now: PortalNow = { mode, author: (showing ?? wall[0])?.author ?? null, showing: showing !== null };
  const text = JSON.stringify(now);
  if (text === told && !force) return;
  told = text;
  link.send({ t: 'portal.now', gateId, now });
}

function setMode(next: Mode, instant = false): void {
  mode = next;
  throws.release();
  tellNow();
  stage.show(next === 'throw' ? places[placeIndex].world : next === 'moment' ? mosaic : golf, instant);
  refreshLabel();
}

// ── photos people left here ──

/** Newest first. */
let wall: Photo[] = [];

function addToWall(photo: Photo): void {
  wall = [photo, ...wall.filter((p) => p.id !== photo.id)];
}

const removed = new Set<string>();

async function loadWall(shots: Shot[]): Promise<void> {
  const want = shots.slice(-220).reverse();
  const loaded = new Map<string, Photo>();
  // A few at a time: two hundred full size photos at once would choke the laptop.
  const todo = want.filter((s) => !wall.some((p) => p.id === s.id));
  const worker = async (): Promise<void> => {
    for (let s = todo.shift(); s; s = todo.shift()) {
      const shot = s;
      await getPhoto(shot, false).then(
        (p) => loaded.set(shot.id, p),
        () => {},
      );
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  // Meanwhile photos may have been thrown or removed.
  const known = new Map(wall.map((p) => [p.id, p]));
  const listed = new Set(want.map((s) => s.id));
  const next = [
    ...wall.filter((p) => !listed.has(p.id)),
    ...want.flatMap((s) => known.get(s.id) ?? loaded.get(s.id) ?? []),
  ].filter((p) => !removed.has(p.id));
  if (next.length === wall.length && next.every((p, i) => p.id === wall[i].id)) return;
  wall = next;
  mosaic.setPhotos(wall, mode !== 'moment');
  tellNow();
}

function removeShot(shotId: string): void {
  removed.add(shotId);
  throws.remove(shotId);
  wall = wall.filter((p) => p.id !== shotId);
  mosaic.remove(shotId);
}

/** X: whatever is on the screen right now goes, here and on the relay. */
function removeCurrent(): void {
  // A photo on its way out still counts: the operator needs a moment to react.
  const recent = Date.now() - lastShown.at < (mode === 'throw' ? 2000 : 12_000) ? lastShown.id : undefined;
  const id = throws.showing?.id ?? (mode === 'moment' ? wall[0]?.id : recent);
  if (!id) return;
  link.send({ t: 'portal.remove', gateId, shotId: id });
  removeShot(id);
}

const throws = new Throws(stage, {
  landed: (shot) => link.send({ t: 'portal.landed', gateId, shotId: shot.id }),
  showing: (p) => {
    showing = p;
    if (p) lastShown = { id: p.id, at: Date.now() };
    refreshLabel();
    tellNow();
  },
  place: (photo) => {
    addToWall(photo);
    const inMosaic = mosaic.expect(photo);
    if (mode === 'moment') return inMosaic;
    mosaic.arrived(photo);
    return null;
  },
  joined: (photo) => {
    if (removed.has(photo.id) || wall.some((p) => p.id === photo.id)) return mosaic.arrived(photo);
    // Knocked out by the next one before it had its place.
    addToWall(photo);
    mosaic.setPhotos(wall, mode !== 'moment');
  },
  // Alone in the ring it stays a minute; elsewhere the game or the mosaic goes on.
  holdSeconds: () => (mode === 'throw' ? 60 : mode === 'golf' ? 3 : 6),
});

// ── relay ──

const linkEl = $('link');
let lostTimer: ReturnType<typeof setTimeout> | undefined;

function onMessage(m: ServerMsg): void {
  switch (m.t) {
    case 'welcome':
      void loadWall(m.wall);
      tellNow(true);
      golf.tell(); // after a reload the phones still believe in the old game
      break;
    case 'portal.arm':
      void getPhoto(m.shot).catch((err: unknown) => console.warn('[portal] not preloaded', err));
      break;
    case 'portal.throw':
      removed.delete(m.shot.id);
      throws.add(m.shot, m.speed);
      draw(); // now, not at the next animation frame
      break;
    case 'portal.watchers':
      live.watchers = m.count;
      break;
    case 'portal.remove':
      removeShot(m.shotId);
      break;
    case 'golf':
      // Someone took the club or hit the ball: the course comes up by itself.
      if ((m.ev.e === 'join' || m.ev.e === 'swing') && mode !== 'golf') setMode('golf');
      golf.phone(m.guest, m.ev);
      break;
  }
}

const link = connect(gateId, onMessage, (online) => {
  clearTimeout(lostTimer);
  if (!online) live.watchers = 0;
  if (online) linkEl.classList.remove('lost');
  // A blink is not worth a word.
  else lostTimer = setTimeout(() => linkEl.classList.add('lost'), 1500);
  linkEl.querySelector('span')!.textContent = 'Releul nu răspunde. Repornește-l cu npm run demo';
});

const live = new Live((jpeg) => link.sendFrame(jpeg));

let qrText = '';
async function refreshQr(): Promise<void> {
  try {
    const { urls } = (await (await fetch(`${RELAY_URL}/info`)).json()) as { urls: string[] };
    // A plain link: phone cameras ignore an app's own scheme. The page behind it opens the app.
    const text = `${urls[0] ?? RELAY_URL}/p/${gateId}`;
    if (text !== qrText) showQr($('qr'), text);
    qrText = text;
  } catch {
    // the link state already tells
  }
}
void refreshQr();
setInterval(() => void refreshQr(), 10_000);

// ── keys ──

const { keyboard } = Golf;
let keyYaw = 0;
let charging: number | null = null;

function golfKey(e: KeyboardEvent): boolean {
  if (mode !== 'golf') return false;
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    if (!golf.playing) golf.phone(keyboard, { e: 'join' });
    keyYaw = Math.max(-60, Math.min(60, keyYaw + (e.key === 'ArrowLeft' ? -3 : 3)));
    golf.phone(keyboard, { e: 'aim', yaw: keyYaw });
    return true;
  }
  if (e.key === ' ') {
    if (!e.repeat) {
      if (!golf.playing) golf.phone(keyboard, { e: 'join' });
      charging = performance.now();
    }
    return true;
  }
  return false;
}

let helpOff = false;
let quietTimer: ReturnType<typeof setTimeout> | undefined;
function wake(): void {
  document.body.classList.remove('quiet');
  clearTimeout(quietTimer);
  quietTimer = setTimeout(() => document.body.classList.add('quiet'), 6000);
}
wake();

addEventListener('keydown', (e) => {
  unlockSound();
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (golfKey(e)) {
    e.preventDefault();
    return;
  }
  if (e.repeat) return;
  switch (e.key.toLowerCase()) {
    case '1':
      setMode('throw');
      break;
    case '2':
      setMode('moment');
      break;
    case '3':
      setMode('golf');
      break;
    case 'w':
      placeIndex = (placeIndex + 1) % places.length;
      setMode('throw');
      break;
    case 'x':
      removeCurrent();
      break;
    case 'f':
      if (document.fullscreenElement) void document.exitFullscreen();
      else void document.documentElement.requestFullscreen().catch(() => {});
      break;
    case 'm':
      setMirror(!mirror);
      break;
    case 'h':
      helpOff = !helpOff;
      document.body.classList.toggle('nohelp', helpOff);
      if (helpOff) document.body.classList.add('quiet');
      else wake();
      break;
  }
});
addEventListener('keyup', (e) => {
  if (e.key !== ' ' || charging === null) return;
  // Power swings up and down while the bar is held, so it can be timed.
  const p = ((performance.now() - charging) / 1100) % 2;
  charging = null;
  golf.phone(keyboard, { e: 'swing', power: p > 1 ? 2 - p : p, yaw: keyYaw });
  keyYaw = 0;
});
addEventListener('pointerdown', unlockSound);
addEventListener('pointermove', (e) => {
  if (!helpOff && Math.hypot(e.movementX, e.movementY) > 2) wake();
});
addEventListener('contextmenu', (e) => e.preventDefault());

// A laptop that falls asleep in front of the jury is no portal.
async function stayAwake(): Promise<void> {
  if (document.hidden) return;
  await navigator.wakeLock?.request('screen').catch(() => {});
}
void stayAwake();
document.addEventListener('visibilitychange', () => void stayAwake());

// ── clock ──

let last = performance.now();
let time = 0;

function draw(): void {
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  time += dt;
  throws.update(dt);
  if (mode !== 'golf' && golf.playing) golf.play(dt);
  stage.render(dt);
  live.film(stage.renderer.domElement, stage.opening);
}

function frame(): void {
  requestAnimationFrame(frame);
  try {
    draw();
  } catch (err) {
    // One bad frame must not freeze the wall.
    console.error('[portal] frame', err);
  }
}

/**
 * A covered or background window gets no animation frames, and page timers slow
 * to one a second. A worker keeps its pace, so a throw lands even while someone
 * looks for another window.
 */
const ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 50)'], { type: 'text/javascript' })));
ticker.onmessage = () => {
  if (performance.now() - last < 90) return;
  try {
    draw();
  } catch (err) {
    console.error('[portal] tick', err);
  }
};

setMode('throw', true);
// Compile every world now, not in front of people.
for (const w of [places[1].world, golf]) stage.warm(w);
void loadSamples().then((s) => {
  mosaic.setSamples(s);
  stage.warm(mosaic);
});
requestAnimationFrame(frame);
