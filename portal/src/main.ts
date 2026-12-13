import '@fontsource-variable/inter';
import '@fontsource-variable/unbounded';
import './style.css';
import { PORTALS, THROW_GATE_ID, canThrowAt } from '../../shared/v2.ts';
import type { ClientMsg, PortalNow, PortalShow, PortalSpot, ServerMsg, Shot } from '../../shared/v2.ts';
import { Golf } from './golf/golf.ts';
import { RELAY_URL, askInfo, connect } from './link.ts';
import type { Link } from './link.ts';
import { Live } from './live.ts';
import { readLogo } from './logo/brand.ts';
import { NotesWorld } from './logo/notes.ts';
import { DEPTH, SLOTS } from './logo/pile.ts';
import { custom } from './mirror/campaigns.ts';
import type { CameraState } from './mirror/camera.ts';
import { keepsake } from './mirror/keepsake.ts';
import { Mirror } from './mirror/mirror.ts';
import { forget, getPhoto, initPhotos } from './photos.ts';
import type { Photo } from './photos.ts';
import { showQr } from './qr.ts';
import { loadSamples } from './samples.ts';
import { sound, unlockSound } from './sound.ts';
import { Stage } from './stage.ts';
import { Throws } from './throws.ts';
import { Planet } from './worlds/planet.ts';
import { Tokyo } from './worlds/tokyo.ts';
import type { World } from './worlds/world.ts';

type Mode = PortalNow['mode'];

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
/** This one page is every portal of PORTALS: each gate's own screen is one of the modes. */
const MODE_OF: Record<PortalShow, Mode> = { logo: 'throw', golf: 'golf', mirror: 'mirror' };
/** The gate whose screen is up: its code is in the corner. */
const spotOf = (m: Mode): PortalSpot => PORTALS.find((p) => MODE_OF[p.show] === m) ?? PORTALS[0];
/** Photos are thrown only at the wall: the mirror's corner shows a code only for a photo to take home. */
const INVITE: Record<PortalShow, string> = { logo: 'Lasă o poză aici', golf: 'Scanează și joacă', mirror: '' };

const stage = new Stage($<HTMLCanvasElement>('stage'));
initPhotos(stage.renderer);

// ── with the phone's screen mirrored at the left (/?mirror=1 or key M) ──

/** In the address, so a reload keeps it. */
function remember(key: string, value: string | null): void {
  const url = new URL(location.href);
  if (value === null) url.searchParams.delete(key);
  else url.searchParams.set(key, value);
  history.replaceState(null, '', url);
}

let mirror = new URLSearchParams(location.search).get('mirror') === '1';
function setMirror(on: boolean): void {
  mirror = on;
  stage.phone = on;
  document.body.classList.toggle('mirror', on);
  remember('mirror', on ? '1' : null);
}
setMirror(mirror);

// ── what can stand in the ring ──

/** A brand's own portal: photos are stuck round its logo like notes instead of filling the ring. */
const emblem = new NotesWorld(
  () => refreshLabel(),
  // Covered by newer notes: thousands of photos must not stay in memory.
  (photo) => {
    wall = wall.filter((p) => p !== photo);
    forget(photo);
  },
);
Object.assign(window, { nibiLogo: emblem }); // for a look from the console
/** What stands in the ring in the 'throw' mode. */
const place: { world: World; name: string } = {
  world: emblem,
  get name() {
    return emblem.brand.name;
  },
};
const golf = new Golf({
  // A player may have come through any gate; the relay tells only the phones that play.
  state: (state) => toAll((gateId) => ({ t: 'golf.state', gateId, state })),
  label: (text) => {
    golfLabel = text;
    refreshLabel();
  },
  celebrate: () => stage.impact(0, 0.2, 0.5),
});

/** The worlds some looks put behind people, built the first time they are needed. */
const behind: { tokyo?: World; planet?: World } = {};
const glass = new Mirror({
  get tokyo() {
    return (behind.tokyo ??= new Tokyo());
  },
  get planet() {
    return (behind.planet ??= new Planet());
  },
});

let mode: Mode = 'throw';
let golfLabel = 'Golf';
let showing: Photo | null = null;

// ── the line under the ring ──

const label = $('label');
let labelText = '';
let labelTimer: ReturnType<typeof setTimeout> | undefined;

function refreshLabel(): void {
  const idle = {
    throw: () => place.name,
    moment: () => 'Create your moment',
    golf: () => golfLabel,
    mirror: () => glass.campaign.title,
  }[mode]();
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

const screenNow = (): PortalNow => ({ mode, author: (showing ?? wall[0])?.author ?? null, showing: showing !== null });

/** Tells the phones that watch, whichever gate they watch through, what they are looking at. */
let told = '';
function tellNow(): void {
  const now = screenNow();
  const text = JSON.stringify(now);
  if (text === told) return;
  told = text;
  toAll((gateId) => ({ t: 'portal.now', gateId, now }));
}

// ── the mirror: camera, sponsors, real beside changed ──

/** Recordings of people, for when nobody stands in front: scripts/models.mjs fetches them. */
const FILMS = ['/film/petrecere.mp4', '/film/neon.mp4'];

type Compare = 'off' | 'split' | 'two';
let compare: Compare = 'off';
/** The presenter's buttons: what the keys R and S do, one click each, in front of people. "Realist, cu AI" plays the film. */
const showButtons = [...document.querySelectorAll<HTMLButtonElement>('#show button')];
let dragged: number | null = null;
const realCanvas = $<HTMLCanvasElement>('real');
const realInk = realCanvas.getContext('2d')!;

const CAMERA_WORDS: Partial<Record<CameraState, string>> = {
  starting: 'Pornesc camera',
  refused: 'Dă voie camerei în Chrome, apoi apasă 4',
  missing: 'Nu găsesc camera. Conecteaz-o și apasă 4',
  broken: 'Lipsesc modelele: npm run models',
};

function refreshMirror(): void {
  const on = mode === 'mirror';
  if (compare === 'two' && mirror) compare = 'split'; // no room beside the phone
  document.body.classList.toggle('glass', on);
  document.body.classList.toggle('two', on && compare === 'two');
  document.body.classList.toggle('split', on && compare === 'split');
  stage.pair = on && compare === 'two';
  const { r, left } = stage.twin;
  document.documentElement.style.setProperty('--twin-r', `${r}px`);
  document.documentElement.style.setProperty('--twin-left', `${left}px`);
  glass.split = null;
  dragged = null;
  for (const b of showButtons) {
    const what = b.dataset.show;
    b.setAttribute('aria-pressed', String(what === 'ai' ? !concept.hidden : what === compare));
    // No room for a second mirror beside the phone.
    b.disabled = what === 'two' && mirror;
  }
  $('sells').textContent = on ? glass.campaign.sells : '';
  $('notice').textContent = (on && CAMERA_WORDS[glass.cam.state]) || '';
  refreshLabel();
}
glass.cam.onState = () => refreshMirror();
Object.assign(window, { nibiMirror: glass }); // for a look from the console
glass.onFrame = (frame) => {
  if (compare !== 'two') return;
  realCanvas.width = realCanvas.height = frame.width;
  realInk.setTransform(-1, 0, 0, 1, frame.width, 0);
  realInk.drawImage(frame, 0, 0);
};

function refreshNumbers(): void {
  if (mode !== 'mirror') return;
  const { people, seconds, raised } = glass.tally;
  const time = seconds < 60 ? `${Math.round(seconds)} s` : `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`;
  const rows = [
    ['Acum în față', String(glass.present)],
    ['Au venit', String(people)],
    ['Timp cu brandul', time],
    ...(glass.campaign.item === 'none' ? [] : [['Mâini ridicate', String(raised)]]),
    ['Poze luate acasă', String(taken.get(glass.campaign.id) ?? 0)],
  ];
  $('numbers').querySelector('dl')!.replaceChildren(
    ...rows.flatMap(([k, v]) => {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = k;
      dd.textContent = v;
      return [dt, dd];
    }),
  );
}
setInterval(refreshNumbers, 500);

/**
 * The film of the AI mirror (key 5, and R or "Realist, cu AI" in the mirror): the camera, then the same people changed
 * by a video model. Rendered ahead of the pitch, never live, and not in git: without the file the key does nothing.
 * It lies over whatever mode is up and leaves that mode as it was.
 */
const concept = $<HTMLVideoElement>('concept');
function showConcept(on: boolean): void {
  concept.hidden = !on;
  refreshMirror();
  if (!on) return concept.pause();
  // A film that was missing a moment ago may be there now.
  if (concept.error) concept.load();
  concept.currentTime = 0;
  // Closing it also refuses this play; by then the film may be up again, and that one stays.
  concept.play().catch(() => {
    if (concept.paused) showConcept(false);
  });
}

function openFilm(): void {
  // No 3-2-1 runs behind a film nobody sees it through, and no swing waits for a key let go under it.
  countdown = 0;
  countEl.textContent = '';
  charging = null;
  showConcept(true);
}
concept.addEventListener('ended', () => showConcept(false));
concept.addEventListener('error', () => showConcept(false));

const brand = $<HTMLFormElement>('brand');
function showBrand(on: boolean): void {
  brand.hidden = !on;
  if (on) brand.querySelector<HTMLInputElement>('[name=name]')!.select();
  else (document.activeElement as HTMLElement | null)?.blur();
}

/** The last file read, so typing a name does not read it again. */
let logoFile: File | null = null;
async function rebrandLogo(): Promise<void> {
  const field = <T extends HTMLElement = HTMLInputElement>(n: string): T => brand.querySelector<T>(`[name=${n}]`)!;
  const file = field('logo').files?.[0] ?? null;
  let logo: HTMLCanvasElement | undefined;
  if (file && file !== logoFile) {
    logoFile = file;
    try {
      logo = await readLogo(file);
      $('notice').textContent = '';
    } catch {
      $('notice').textContent = 'Nu pot citi logo-ul. Încearcă un PNG sau un SVG';
    }
  }
  // An empty name while typing is not a wish yet; "Gata" with an empty name brings Nibi back.
  const name = field('name').value.trim();
  // Another name without its own file: the old logo is not theirs.
  if (name) emblem.setBrand({ name, color: field('color').value, logo: logo ?? (file || name === emblem.brand.name ? undefined : null) });
}
function showLogoBrand(): void {
  brand.querySelector<HTMLInputElement>('[name=name]')!.value = emblem.brand.name;
  brand.querySelector<HTMLInputElement>('[name=color]')!.value = emblem.brand.color;
  brand.querySelector<HTMLInputElement>('[name=logo]')!.value = '';
  logoFile = null;
  showBrand(true);
}

brand.addEventListener('input', () => {
  if (mode !== 'mirror') return void rebrandLogo();
  const data = new FormData(brand);
  custom.name = String(data.get('name')).trim().slice(0, 24) || 'Brandul tău';
  custom.color = String(data.get('color'));
  const file = data.get('logo');
  const draw = (): void => {
    glass.rebrand();
    if (glass.campaign.id !== 'brand') glass.pick('brand');
    refreshMirror();
  };
  if (file instanceof File && file.size > 0) {
    void createImageBitmap(file).then((b) => {
      custom.logo = b;
      custom.mono = false;
      draw();
    }, () => {
      // A file that cannot be read must not leave the last brand's mark under the new name.
      custom.logo = null;
      custom.mono = false;
      draw();
    });
  } else {
    // The demo's brand keeps its mark; any other name is written out.
    custom.logo = custom.name === DEMO_BRAND ? demoMark : null;
    custom.mono = custom.logo !== null;
    draw();
  }
});

/** The mark of the brand the mirror opens with. Like the film, the file is not in git: without it the name is written out. */
const DEMO_BRAND = custom.name;
let demoMark: ImageBitmap | null = null;
const demoLogo = new Image();
demoLogo.src = '/film/brand-logo.svg';
void demoLogo
  .decode()
  .then(() => createImageBitmap(demoLogo))
  .then(
    (b) => {
      demoMark = b;
      // Somebody was quicker and typed their own.
      if (custom.name !== DEMO_BRAND || custom.logo) return;
      custom.logo = b;
      custom.mono = true;
      glass.rebrand();
      if (mode === 'mirror') refreshMirror();
    },
    () => undefined,
  );
brand.addEventListener('submit', (e) => {
  e.preventDefault();
  if (mode !== 'mirror' && !brand.querySelector<HTMLInputElement>('[name=name]')!.value.trim()) {
    emblem.setBrand({ name: '', color: '' });
    logoFile = null;
    brand.reset();
  }
  showBrand(false);
});

// ── a photo to take home ──

const countEl = $('count');
/** Seconds left before the photo, and seconds its code stays up. */
let countdown = 0;
let giveUntil = 0;
/** Photos taken home, by sponsor. */
const taken = new Map<string, number>();

function startCountdown(): void {
  if (countdown <= 0 && glass.cam.state === 'on') countdown = 3.2;
}

function countDown(dt: number): void {
  if (giveUntil && performance.now() > giveUntil) showGift(null);
  if (countdown <= 0) return;
  countdown -= dt;
  const text = countdown > 0.2 ? String(Math.ceil(countdown - 0.2)) : '';
  if (countEl.textContent !== text) {
    countEl.textContent = text;
    countEl.classList.remove('beat');
    void countEl.offsetWidth; // starts the beat again
    countEl.classList.add('beat');
    if (text) sound.count();
  }
  if (countdown > 0) return;
  countdown = 0;
  void takeHome();
}

/** In the frame that was just drawn. Nothing leaves this laptop until someone asks for the photo like this. */
async function takeHome(): Promise<void> {
  const shot = keepsake(stage.renderer.domElement, stage.opening, glass.campaign);
  stage.impact(0, 0, 1);
  sound.shuffle();
  const id0 = glass.campaign.id;
  taken.set(id0, (taken.get(id0) ?? 0) + 1);
  try {
    const blob = await shot;
    if (!blob) throw new Error('no picture');
    const id = crypto.randomUUID();
    const res = await fetch(`${RELAY_URL}/media/${id}/main`, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: blob });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    showGift(`${lanUrl || RELAY_URL}/f/${id}`);
  } catch (err) {
    console.error('[mirror] photo', err);
  }
}

/** How phones reach this laptop, best first; empty until the relay said. */
let lanUrl = '';
let qrShown = '';

/** The corner's code: the photo just taken, or the code of the portal on the screen again. */
function showGift(url: string | null): void {
  giveUntil = url ? performance.now() + 45_000 : 0;
  document.body.classList.toggle('gift', !!url);
  const spot = spotOf(mode);
  const invite = INVITE[spot.show];
  $('leave').querySelector('p')!.textContent = url ? 'Ia-ți poza' : invite;
  // The mirror takes no photos: its corner is empty until there is one to take home.
  $('leave').hidden = !url && !invite;
  // A plain link: phone cameras ignore an app's own scheme. The page behind it opens the app.
  const text = url ?? `${lanUrl || RELAY_URL}/p/${spot.gateId}`;
  if (text === qrShown) return;
  qrShown = text;
  showQr($('qr'), text);
}

for (const b of showButtons) {
  b.addEventListener('click', () => {
    const what = b.dataset.show as 'ai' | 'split' | 'two';
    // Space must go on starting the countdown, not press this again.
    b.blur();
    // With the brand form open the keys are its own, and so is the mirror behind it.
    if (mode !== 'mirror' || !brand.hidden || !concept.hidden) return;
    if (what === 'ai') return openFilm();
    compare = compare === what ? 'off' : what;
    refreshMirror();
  });
}

/**
 * While the film is up the other keys wait: 5, R or Esc ends it, 1, 3 and 4 end it and switch, F is still the full
 * screen. The browser's own keys (F5, F11, Tab) are not ours to take.
 */
function filmKey(key: string, repeat: boolean): boolean {
  if (concept.hidden) return false;
  if (!repeat && (key === '5' || key === 'r' || key === 'escape')) showConcept(false);
  return key === 'escape' || key.startsWith('arrow') || (key.length === 1 && !'134f'.includes(key));
}

function mirrorKey(key: string): boolean {
  if (mode !== 'mirror') return false;
  if (key === ' ') {
    startCountdown();
    return true;
  }
  if (key === 'arrowright' || key === 'arrowleft') glass.choose(key === 'arrowright' ? 1 : -1);
  else if (key === 'r') openFilm();
  else if (key === 's') compare = compare === 'off' ? 'split' : compare === 'split' && !mirror ? 'two' : 'off';
  else if (key === 'n') document.body.classList.toggle('numbers');
  else if (key === 'k') void glass.cam.next();
  else if (key === 'v') {
    // The live camera, then each recording, then the camera again.
    const now = FILMS.indexOf(new URLSearchParams(location.search).get('film') ?? '');
    remember('film', FILMS[now + 1] ?? null);
    glass.cam.stop();
    void glass.cam.start();
  }
  else if (key === 'b') {
    glass.pick('brand');
    showBrand(true);
  } else return false;
  refreshMirror();
  return true;
}

/** The film, if it is up, stays: only the operator's keys close it. */
function setMode(next: Mode, instant = false): void {
  mode = next;
  document.body.dataset.mode = next;
  // The camera works only while the mirror is up.
  if (next === 'mirror') void glass.cam.start();
  else glass.cam.stop();
  showBrand(false);
  countdown = 0;
  countEl.textContent = '';
  showGift(null);
  refreshMirror();
  throws.release();
  tellNow();
  stage.show({ throw: place.world, moment: place.world, golf, mirror: glass }[next], instant);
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
  // Away from the wall only the last names matter.
  const want = shots.slice(-SLOTS * DEPTH).reverse();
  const loaded = new Map<string, Photo>();
  // A few at a time: two hundred full size photos at once would choke the laptop.
  // What the notes already covered is not loaded again.
  const todo = want.filter((s) => !wall.some((p) => p.id === s.id) && !emblem.had(s.id));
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
  emblem.restore(next);
  if (next.length === wall.length && next.every((p, i) => p.id === wall[i].id)) return;
  wall = next;
  tellNow();
}

function removeShot(shotId: string): void {
  removed.add(shotId);
  throws.remove(shotId);
  wall = wall.filter((p) => p.id !== shotId);
  emblem.remove(shotId);
}

/** X: whatever is on the screen right now goes, here and on the relay. */
function removeCurrent(): void {
  // Nothing in the ring: the newest note on the wall.
  const id = throws.showing?.id ?? wall[0]?.id;
  if (!id) return;
  wallLink().send({ t: 'portal.remove', gateId: THROW_GATE_ID, shotId: id });
  removeShot(id);
}

const throws = new Throws(stage, {
  landed: (shot) => wallLink().send({ t: 'portal.landed', gateId: THROW_GATE_ID, shotId: shot.id }),
  showing: (p) => {
    showing = p;
    refreshLabel();
    tellNow();
  },
  place: (photo) => {
    addToWall(photo);
    return null;
  },
  orbit: (photo, from, speed) => {
    addToWall(photo);
    return emblem.orbit(photo, from, speed);
  },
  joined: (photo) => emblem.arrived(photo),
  // Alone in the ring it stays a minute; elsewhere the game goes on.
  holdSeconds: () => (mode === 'throw' ? 60 : 3),
});

// ── relay: one socket per gate, all of them this page ──

const linkEl = $('link');
linkEl.querySelector('span')!.textContent = 'Releul nu răspunde. Repornește-l cu npm run demo';
let lostTimer: ReturnType<typeof setTimeout> | undefined;
const up = new Set<string>();
/** Gate → phones that watch it. */
const watchers = new Map<string, number>();
/** The last count the relay gave for a gate. It outlives a lost socket: coming back is not a new tap on "Vezi live". */
const counted = new Map<string, number>();

function setWatchers(gateId: string, count: number, lost = false): void {
  watchers.set(gateId, count);
  live.watchers = [...watchers.values()].reduce((a, b) => a + b, 0);
  if (lost) return;
  const before = counted.get(gateId) ?? 0;
  counted.set(gateId, count);
  // Someone tapped "Vezi live" on this portal: it comes on the screen, theirs and the room's. The keys still switch after.
  const want = MODE_OF[PORTALS.find((p) => p.gateId === gateId)?.show ?? 'logo'];
  // Not under the operator's hands: a brand being typed stays.
  if (before === 0 && count > 0 && mode !== want && brand.hidden && !(want === 'throw' && mode === 'moment')) setMode(want);
}

function onMessage(gateId: string, m: ServerMsg): void {
  switch (m.t) {
    case 'welcome':
      // Only the wall keeps photos; the other gates' welcome has an empty one.
      if (canThrowAt(gateId)) void loadWall(m.wall);
      links.get(gateId)?.send({ t: 'portal.now', gateId, now: screenNow() });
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
      setWatchers(gateId, m.count);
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

function onStatus(gateId: string, online: boolean): void {
  if (online) up.add(gateId);
  else {
    up.delete(gateId);
    setWatchers(gateId, 0, true);
  }
  clearTimeout(lostTimer);
  if (up.size === PORTALS.length) linkEl.classList.remove('lost');
  // A blink is not worth a word.
  else lostTimer = setTimeout(() => linkEl.classList.add('lost'), 1500);
}

const links = new Map<string, Link>(
  PORTALS.map((p) => [p.gateId, connect(p.gateId, (m) => onMessage(p.gateId, m), (online) => onStatus(p.gateId, online))]),
);
/** Throws, landings and removals belong to the photo wall only. */
const wallLink = (): Link => links.get(THROW_GATE_ID)!;
/** The same message, once per gate, each with its own gate id. */
function toAll(msg: (gateId: string) => ClientMsg): void {
  for (const [gateId, link] of links) link.send(msg(gateId));
}

// Pictures go only where somebody watches; the relay would drop the rest anyway.
const live = new Live((jpeg) => {
  for (const [gateId, link] of links) if (watchers.get(gateId)) link.sendFrame(jpeg);
});

async function refreshQr(): Promise<void> {
  try {
    const { urls } = await askInfo();
    lanUrl = urls[0] ?? '';
    if (!giveUntil) showGift(null);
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
  if (!brand.hidden) {
    if (e.key === 'Escape') showBrand(false);
    return;
  }
  const key = e.key.toLowerCase();
  if (filmKey(key, e.repeat) || golfKey(e)) {
    e.preventDefault();
    return;
  }
  if (e.repeat) return;
  if (mirrorKey(key)) {
    e.preventDefault();
    return;
  }
  switch (key) {
    case '1':
    case '3':
    case '4':
      showConcept(false);
      setMode(({ 1: 'throw', 3: 'golf', 4: 'mirror' } as const)[key]);
      break;
    case '5':
      openFilm();
      break;
    case 'b':
      e.preventDefault(); // the letter must not land in the form
      showLogoBrand();
      break;
    case 'u':
      if (emblem.hasSamples) emblem.clearSamples();
      else void demoPhotos.then((s) => emblem.fill(s));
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
      refreshMirror();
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
addEventListener('resize', () => refreshMirror());
// The split follows a finger or the mouse; left alone it sways by itself.
addEventListener('pointermove', (e) => {
  if (mode !== 'mirror' || compare !== 'split' || !(e.buttons & 1)) return;
  const { x, r } = stage.opening;
  dragged = Math.max(-1, Math.min(1, (e.clientX * stage.renderer.getPixelRatio() - x) / r));
});
addEventListener('pointermove', (e) => {
  // Also with the help hidden: the buttons and the pointer come back, the list of keys does not.
  if (Math.hypot(e.movementX, e.movementY) > 2) wake();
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
  if (mode === 'mirror' && compare === 'split') glass.split = dragged ?? Math.sin(time * 0.55) * 0.55;
  stage.render(dt);
  countDown(dt);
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

/** For key U, ready before it is pressed. */
const demoPhotos = loadSamples();
setMode('throw', true);
// Compile every world now, not in front of people, with the places some looks send people to.
stage.warm(glass);
for (const w of [(behind.tokyo ??= new Tokyo()), (behind.planet ??= new Planet())]) stage.warm(w);
stage.warm(golf);
glass.cam.warm();
requestAnimationFrame(frame);
