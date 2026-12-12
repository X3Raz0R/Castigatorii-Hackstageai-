import '@fontsource-variable/inter';
import '@fontsource-variable/unbounded';
import './style.css';
import type { PortalNow, PortalShow, ServerMsg, Shot } from '../../shared/v2.ts';
import { Golf } from './golf/golf.ts';
import { RELAY_URL, askInfo, connect, whichPortal } from './link.ts';
import { Live } from './live.ts';
import { readLogo } from './logo/brand.ts';
import { NotesWorld } from './logo/notes.ts';
import { DEPTH, SLOTS } from './logo/pile.ts';
import { custom } from './mirror/campaigns.ts';
import type { CameraState } from './mirror/camera.ts';
import { keepsake } from './mirror/keepsake.ts';
import { Mirror } from './mirror/mirror.ts';
import { Realism } from './mirror/realism.ts';
import type { RealismState } from './mirror/realism.ts';
import { Mosaic } from './mosaic/mosaic.ts';
import { forget, getPhoto, initPhotos } from './photos.ts';
import type { Photo } from './photos.ts';
import { showQr } from './qr.ts';
import { loadSamples } from './samples.ts';
import { sound, unlockSound } from './sound.ts';
import { Stage } from './stage.ts';
import { Throws } from './throws.ts';
import { BOULEVARD, FESTIVAL, Film } from './worlds/film.ts';
import { Planet } from './worlds/planet.ts';
import { Tokyo } from './worlds/tokyo.ts';
import type { World } from './worlds/world.ts';

type Mode = PortalNow['mode'];

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const spot = await whichPortal();
const { gateId, show } = spot;
document.title = `Nibi Portal · ${spot.name}`;
document.body.dataset.show = show;
/** Tokyo has everything and the operator's keys; every other portal does its own thing only. */
const all = show === 'tokyo';
const INVITE = show === 'golf' ? 'Scanează și joacă' : 'Lasă o poză aici';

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

// Several portals share one graphics card: a page builds only what it can show.
const film = show === 'boulevard' || show === 'festival' ? new Film(show === 'festival' ? FESTIVAL : BOULEVARD, () => refreshLabel()) : null;
/** A brand's own portal: photos are stuck round its logo like notes instead of filling the ring. */
const emblem =
  show === 'logo'
    ? new NotesWorld(
        () => refreshLabel(),
        // Covered by newer notes: thousands of photos must not stay in memory.
        (photo) => {
          wall = wall.filter((p) => p !== photo);
          forget(photo);
        },
      )
    : null;
if (emblem) Object.assign(window, { nibiLogo: emblem }); // for a look from the console
const PLACES: Record<PortalShow, () => { world: World; name: string }[]> = {
  tokyo: () => [
    { world: new Tokyo(), name: 'Tokyo' },
    { world: new Planet(), name: 'Planeta Kepra' },
  ],
  planet: () => [{ world: new Planet(), name: spot.name }],
  boulevard: () => [{ world: film!, name: spot.name }],
  festival: () => [{ world: film!, name: spot.name }],
  logo: () => [
    {
      world: emblem!,
      get name() {
        return emblem!.brand.name;
      },
    },
  ],
  golf: () => [],
  mirror: () => [],
};
const places = PLACES[show]();
let placeIndex = 0;
const mosaic = all
  ? new Mosaic(() => {
      if (mode === 'moment') sound.shuffle();
    })
  : null;
const golf = !all && show !== 'golf' ? null : new Golf({
  state: (state) => link.send({ t: 'golf.state', gateId, state }),
  label: (text) => {
    golfLabel = text;
    refreshLabel();
  },
  celebrate: () => stage.impact(0, 0.2, 0.5),
});

const hasGlass = all || show === 'mirror';
/** The worlds some looks put behind people; a mirror of its own builds one the first time it is needed. */
const behind: { tokyo?: World; planet?: World } = {};
const glass = (hasGlass
  ? new Mirror({
      get tokyo() {
        return (behind.tokyo ??= places[0]?.world ?? new Tokyo());
      },
      get planet() {
        return (behind.planet ??= places[1]?.world ?? new Planet());
      },
    })
  : null) as Mirror; // null elsewhere: only the mirror's mode and keys touch it

const real = (hasGlass ? new Realism({
  video: glass.cam.video,
  // A camera that died must not keep a paid model busy.
  present: () => (performance.now() - glass.lastSeen < 5000 ? glass.present : 0),
  raised: () => glass.raised,
  track: (dt, t, eye) => glass.update(dt, t, eye),
}) : null) as Realism;
/** The mirror on the wall: made here, or by the video model. */
let realistic = false;

/** What this portal shows when left alone. */
const HOME: Mode = show === 'golf' || show === 'mirror' ? show : 'throw';
let mode: Mode = HOME;
let golfLabel = 'Golf';
let showing: Photo | null = null;
let lastShown = { id: '', at: 0 };

// ── the line under the ring ──

const label = $('label');
let labelText = '';
let labelTimer: ReturnType<typeof setTimeout> | undefined;

function refreshLabel(): void {
  const idle = {
    throw: () => places[placeIndex].name,
    moment: () => 'Create your moment',
    golf: () => golfLabel,
    mirror: () => (realistic ? real.look.title : glass.campaign.title),
  }[mode]();
  const text = showing ? showing.author || 'Cineva' : idle;
  if (film) {
    const says = film.state === 'playing' && !showing;
    $('sells').textContent = says ? 'Filmare reală' : '';
    document.body.classList.toggle('film', says);
  }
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

// ── the mirror: camera, sponsors, real beside changed ──

/** Recordings of people, for when nobody stands in front: scripts/models.mjs fetches them. */
const FILMS = ['/film/petrecere.mp4', '/film/neon.mp4'];

type Compare = 'off' | 'split' | 'two';
let compare: Compare = 'off';
let dragged: number | null = null;
const realCanvas = $<HTMLCanvasElement>('real');
const realInk = realCanvas.getContext('2d')!;

const CAMERA_WORDS: Partial<Record<CameraState, string>> = {
  starting: 'Pornesc camera',
  refused: 'Dă voie camerei în Chrome, apoi apasă 4',
  missing: 'Nu găsesc camera. Conecteaz-o și apasă 4',
  broken: 'Lipsesc modelele: npm run models',
};

const MODEL_WORDS: Partial<Record<RealismState, string>> = {
  connecting: 'Pornesc oglinda realistă',
  nokey: 'Lipsește FAL_KEY din .env.local',
  nocredit: 'Nu mai e credit pe fal.ai. Pune la fal.ai/dashboard/billing, apoi apasă E',
  refused: 'fal.ai nu primește cheia: verifică FAL_KEY din .env.local',
  paused: 'Modelul AI e oprit, ca să nu consume credit. Apasă E ca să-l repornești',
  failed: 'Fără legătură la model. Reîncerc, sau apasă R pentru oglinda de pe laptop',
};

function refreshMirror(): void {
  if (!hasGlass) return refreshLabel();
  const on = mode === 'mirror';
  if (compare === 'two' && mirror) compare = 'split'; // no room beside the phone
  document.body.classList.toggle('glass', on);
  document.body.classList.toggle('two', on && compare === 'two');
  document.body.classList.toggle('split', on && compare === 'split');
  stage.pair = on && compare === 'two';
  const { r, left } = stage.twin;
  document.documentElement.style.setProperty('--twin-r', `${r}px`);
  document.documentElement.style.setProperty('--twin-left', `${left}px`);
  glass.split = real.split = null;
  dragged = null;
  const bad = realistic ? MODEL_WORDS[real.state] : '';
  $('sells').textContent = on ? bad || (realistic ? real.look.sells : glass.campaign.sells) : '';
  $('notice').textContent = (on && CAMERA_WORDS[glass.cam.state]) || '';
  refreshLabel();
}
if (hasGlass) {
  glass.cam.onState = () => refreshMirror();
  real.onState = () => refreshMirror();
  // Nobody stands at the keys of the mirror's own portal: a camera that was busy or comes later must be found.
  if (!all) setInterval(() => glass.cam.state === 'missing' && void glass.cam.start(), 5000);
  Object.assign(window, { nibiMirror: glass, nibiReal: real }); // for a look from the console
  glass.onFrame = (frame) => {
    if (compare !== 'two') return;
    realCanvas.width = realCanvas.height = frame.width;
    realInk.setTransform(-1, 0, 0, 1, frame.width, 0);
    realInk.drawImage(frame, 0, 0);
  };
}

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
  if (name) emblem!.setBrand({ name, color: field('color').value, logo: logo ?? (file || name === emblem!.brand.name ? undefined : null) });
}
function showLogoBrand(): void {
  brand.querySelector<HTMLInputElement>('[name=name]')!.value = emblem!.brand.name;
  brand.querySelector<HTMLInputElement>('[name=color]')!.value = emblem!.brand.color;
  brand.querySelector<HTMLInputElement>('[name=logo]')!.value = '';
  logoFile = null;
  showBrand(true);
}

brand.addEventListener('input', () => {
  if (emblem) return void rebrandLogo();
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
      draw();
    }, draw);
  } else {
    custom.logo = null;
    draw();
  }
});
brand.addEventListener('submit', (e) => {
  e.preventDefault();
  if (emblem && !brand.querySelector<HTMLInputElement>('[name=name]')!.value.trim()) {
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
  const shot = keepsake(stage.renderer.domElement, stage.opening, realistic ? real.look : glass.campaign, realistic);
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
    showGift(`${new URL(qrText || RELAY_URL).origin}/f/${id}`);
  } catch (err) {
    console.error('[mirror] photo', err);
  }
}

/** The corner's code: the photo just taken, or the portal's own again. */
function showGift(url: string | null): void {
  giveUntil = url ? performance.now() + 45_000 : 0;
  document.body.classList.toggle('gift', !!url);
  $('leave').querySelector('p')!.textContent = url ? 'Ia-ți poza' : INVITE;
  if (url ?? qrText) showQr($('qr'), url ?? qrText);
}

function setRealistic(on: boolean): void {
  realistic = on;
  if (on) real.start();
  else real.stop();
  if (mode === 'mirror') stage.show(on ? real : glass);
}

function mirrorKey(key: string): boolean {
  if (mode !== 'mirror') return false;
  // Someone is at the keys: the realistic mirror need not rest.
  if (realistic) real.touch();
  if (key === ' ') {
    startCountdown();
    return true;
  }
  if (key === 'arrowright' || key === 'arrowleft') (realistic ? real : glass).choose(key === 'arrowright' ? 1 : -1);
  else if (key === 'r') setRealistic(!realistic);
  else if (key === 'e' && realistic) real.swap();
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
    if (realistic) setRealistic(false);
    glass.pick('brand');
    showBrand(true);
  } else return false;
  refreshMirror();
  return true;
}

function setMode(next: Mode, instant = false): void {
  mode = next;
  // The camera works only while the mirror is up.
  if (next === 'mirror') void glass.cam.start();
  else if (hasGlass) {
    glass.cam.stop();
    if (realistic) setRealistic(false);
  }
  showBrand(false);
  countdown = 0;
  countEl.textContent = '';
  if (giveUntil) showGift(null);
  refreshMirror();
  throws.release();
  tellNow();
  stage.show({ throw: places[placeIndex]?.world, moment: mosaic, golf, mirror: realistic ? real : glass }[next]!, instant);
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
  // Without the mosaic only the last names matter.
  const want = shots.slice(mosaic ? -220 : emblem ? -SLOTS * DEPTH : -3).reverse();
  const loaded = new Map<string, Photo>();
  // A few at a time: two hundred full size photos at once would choke the laptop.
  // What the notes already covered is not loaded again.
  const todo = want.filter((s) => !wall.some((p) => p.id === s.id) && !emblem?.had(s.id));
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
  emblem?.restore(next);
  if (next.length === wall.length && next.every((p, i) => p.id === wall[i].id)) return;
  wall = next;
  mosaic?.setPhotos(wall, mode !== 'moment');
  tellNow();
}

function removeShot(shotId: string): void {
  removed.add(shotId);
  throws.remove(shotId);
  wall = wall.filter((p) => p.id !== shotId);
  mosaic?.remove(shotId);
  emblem?.remove(shotId);
}

/** X: whatever is on the screen right now goes, here and on the relay. */
function removeCurrent(): void {
  // A photo on its way out still counts: the operator needs a moment to react.
  const recent = Date.now() - lastShown.at < (mode === 'throw' ? 2000 : 12_000) ? lastShown.id : undefined;
  const id = throws.showing?.id ?? (mode === 'moment' || emblem ? wall[0]?.id : recent);
  if (!id) return;
  link.send({ t: 'portal.remove', gateId, shotId: id });
  removeShot(id);
}

const throws = new Throws(stage, {
  landed: (shot) => {
    link.send({ t: 'portal.landed', gateId, shotId: shot.id });
    // A photo of a can or a bottle becomes what the realistic mirror puts in a raised hand.
    if (hasGlass && shot.media === 'photo')
      void fetch(`${RELAY_URL}/media/${shot.id}/main`)
        .then((r) => (r.ok ? r.blob() : null))
        .then((b) => b && real.useProduct(b))
        .catch(() => {});
  },
  showing: (p) => {
    showing = p;
    if (p) lastShown = { id: p.id, at: Date.now() };
    refreshLabel();
    tellNow();
  },
  place: (photo) => {
    addToWall(photo);
    if (!mosaic) return null;
    const inMosaic = mosaic.expect(photo);
    if (mode === 'moment') return inMosaic;
    mosaic.arrived(photo);
    return null;
  },
  orbit: (photo, from, speed) => {
    if (!emblem) return null;
    addToWall(photo);
    return emblem.orbit(photo, from, speed);
  },
  joined: (photo) => {
    if (emblem) return emblem.arrived(photo);
    if (!mosaic) return;
    if (removed.has(photo.id) || wall.some((p) => p.id === photo.id)) return mosaic.arrived(photo);
    // Knocked out by the next one before it had its place.
    addToWall(photo);
    mosaic.setPhotos(wall, mode !== 'moment');
  },
  // Alone in the ring it stays a minute; elsewhere the game or the mosaic goes on.
  holdSeconds: () => (mode === 'throw' ? 60 : mode === 'moment' ? 6 : 3),
});

// ── relay ──

const linkEl = $('link');
let lostTimer: ReturnType<typeof setTimeout> | undefined;

function onMessage(m: ServerMsg): void {
  switch (m.t) {
    case 'welcome':
      void loadWall(m.wall);
      tellNow(true);
      golf?.tell(); // after a reload the phones still believe in the old game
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
      if (!golf) break;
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
    const { urls } = await askInfo();
    // A plain link: phone cameras ignore an app's own scheme. The page behind it opens the app.
    const text = `${urls[0] ?? RELAY_URL}/p/${gateId}`;
    if (text !== qrText && !giveUntil) showQr($('qr'), text);
    qrText = text;
  } catch {
    // the link state already tells
  }
}
$('leave').querySelector('p')!.textContent = INVITE;
void refreshQr();
setInterval(() => void refreshQr(), 10_000);

// ── keys ──

const { keyboard } = Golf;
let keyYaw = 0;
let charging: number | null = null;

function golfKey(e: KeyboardEvent): boolean {
  if (mode !== 'golf' || !golf) return false;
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
  if (golfKey(e)) {
    e.preventDefault();
    return;
  }
  if (e.repeat) return;
  if (mirrorKey(e.key.toLowerCase())) {
    e.preventDefault();
    return;
  }
  const key = e.key.toLowerCase();
  // 4 stays on the mirror's own portal: there it tries the camera again.
  if (!all && '123w'.includes(key)) return;
  if (!hasGlass && key === '4') return;
  switch (key) {
    case '1':
      setMode('throw');
      break;
    case '2':
      setMode('moment');
      break;
    case '3':
      setMode('golf');
      break;
    case '4':
      setMode('mirror');
      break;
    case 'w':
      placeIndex = (placeIndex + 1) % places.length;
      setMode('throw');
      break;
    case 'b':
      if (!emblem) return;
      e.preventDefault(); // the letter must not land in the form
      showLogoBrand();
      break;
    case 'u':
      if (emblem?.hasSamples) emblem.clearSamples();
      else if (emblem) void demoPhotos?.then((s) => emblem.fill(s));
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
  golf?.phone(keyboard, { e: 'swing', power: p > 1 ? 2 - p : p, yaw: keyYaw });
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
  if (mode !== 'golf' && golf?.playing) golf.play(dt);
  if (mode === 'mirror' && compare === 'split') glass.split = real.split = dragged ?? Math.sin(time * 0.55) * 0.55;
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
const demoPhotos = emblem ? loadSamples() : null;
setMode(HOME, true);
if (hasGlass && !all) {
  stage.warm(glass);
  // The places some looks send people to: built now, not when somebody asks for them.
  for (const w of [(behind.tokyo ??= new Tokyo()), (behind.planet ??= new Planet())]) stage.warm(w);
}
if (mosaic) {
  // Compile every world now, not in front of people.
  for (const w of [places[1].world, golf!, glass]) stage.warm(w);
  glass.cam.warm();
  void loadSamples().then((s) => {
    mosaic.setSamples(s);
    stage.warm(mosaic);
  });
}
requestAnimationFrame(frame);
