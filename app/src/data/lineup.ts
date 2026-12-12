/**
 * Sample programme. Artist names: the five acts announced for Beach, Please!
 * 2027 plus Romanian trap and hip-hop names. Days, stages and times are NOT the
 * real schedule — every stage loops through its sets, re-based around "now",
 * so there is always someone on and someone up next.
 *
 * Snippet titles match public/snippets/manifest.json, which
 * scripts/fetch-snippets.mjs writes (it reads the `artist(...)` rows below).
 */
import type { Artist, Slot } from '@shared/contracts';
import { stages } from './stages';

/** How much of a preview the stage icon plays. */
export const SNIPPET_SECONDS = 15;

function artist(id: string, name: string, genre: string, title: string): Artist {
  return {
    id,
    name,
    genre,
    // '' = generated monogram tile (no photos of real people in the demo).
    image: '',
    snippet: { file: `snippets/${id}.ogg`, title, durationSec: SNIPPET_SECONDS },
  };
}

export const artists: Artist[] = [
  artist('lil-uzi-vert', 'Lil Uzi Vert', 'Rap', 'What You Saying'),
  artist('yeat', 'Yeat', 'Rage', 'COMË N GO'),
  artist('swae-lee', 'Swae Lee', 'Melodic rap', "Won't Be Late"),
  artist('trippie-redd', 'Trippie Redd', 'Emo rap', 'Forever Ever'),
  artist('ken-carson', 'Ken Carson', 'Rage', 'ss'),
  artist('ian', 'Ian', 'Trap', 'Sigur Dar Incet'),
  artist('azteca', 'Azteca', 'Trap', 'Nefiu'),
  artist('oscar', 'Oscar', 'Trap', 'Beast Mode'),
  artist('amuly', 'Amuly', 'Trap', 'Fratii Nu Pica'),
  artist('nane', 'NANE', 'Rap', 'Wifey a Ta'),
  artist('killa-fonic', 'Killa Fonic', 'Trap', 'Cum Am Știut'),
  artist('rava', 'Rava', 'Trap', 'M.J.'),
  artist('albert-nbn', 'Albert NBN', 'Trap', 'Victoria'),
  artist('yny-sebi', 'YNY Sebi', 'Trap', 'Lamborghini'),
];

export function artistById(id: string): Artist | undefined {
  return artists.find((a) => a.id === id);
}

function hashOf(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Stable hue (0–359) for an artist's monogram tile. */
export function artistHue(id: string): number {
  return hashOf(id) % 360;
}

// ───────────────────────────── programme ─────────────────────────────

export interface StageProgramme {
  stageId: string;
  /** Minutes per set. */
  setMinutes: number;
  /** Minutes past the hour the first set starts, so stages do not all change over together. */
  offsetMinutes: number;
  /** Played in this order, repeating. */
  artistIds: string[];
}

// Within one venue no artist is on two stages, so a set never clashes with itself.
const PROGRAMME: StageProgramme[] = [
  { stageId: 'main', setMinutes: 60, offsetMinutes: 0, artistIds: ['ken-carson', 'trippie-redd', 'swae-lee', 'yeat', 'lil-uzi-vert'] },
  { stageId: 'essence', setMinutes: 45, offsetMinutes: 15, artistIds: ['amuly', 'oscar', 'azteca', 'ian'] },
  { stageId: 'garden', setMinutes: 45, offsetMinutes: 30, artistIds: ['rava', 'killa-fonic', 'nane'] },
  { stageId: 'space', setMinutes: 30, offsetMinutes: 10, artistIds: ['albert-nbn', 'yny-sebi'] },
  { stageId: 'hs-main', setMinutes: 45, offsetMinutes: 0, artistIds: ['ian', 'yeat', 'azteca', 'lil-uzi-vert'] },
  { stageId: 'hs-demo', setMinutes: 30, offsetMinutes: 20, artistIds: ['nane', 'swae-lee', 'killa-fonic', 'trippie-redd'] },
];

/**
 * The map agent may rename or add stages: a stage without a programme of its
 * own gets a rotation through the whole line-up, starting at a stable offset.
 */
export function programmeFor(stageId: string, knownStageIds: readonly string[] = stages.map((s) => s.id)): StageProgramme | null {
  const own = PROGRAMME.find((p) => p.stageId === stageId);
  if (own) return own;
  if (!knownStageIds.includes(stageId)) return null;
  const h = hashOf(stageId);
  const start = h % artists.length;
  const ids = artists.map((_, i) => artists[(start + i) % artists.length].id);
  return { stageId, setMinutes: 45, offsetMinutes: (h % 4) * 15, artistIds: ids };
}

const MINUTE = 60_000;
const HOUR = 3_600_000;
const HOURS_BEFORE = 3;
const HOURS_COVERED = 27;

/**
 * Start of set 0. Anchored to the hour three hours before `now`, so the
 * timetable shows round times and already has a past.
 */
export function programmeBase(now: number, p: StageProgramme): number {
  return Math.floor(now / HOUR) * HOUR - HOURS_BEFORE * HOUR + p.offsetMinutes * MINUTE;
}

/** Set number `index` of a stage (negative and far-future indexes are fine: the programme loops). */
export function slotAt(p: StageProgramme, base: number, index: number): Slot {
  const setMs = p.setMinutes * MINUTE;
  const n = p.artistIds.length;
  return {
    id: `${p.stageId}-${index}`,
    stageId: p.stageId,
    artistId: p.artistIds[((index % n) + n) % n],
    start: new Date(base + index * setMs).toISOString(),
    end: new Date(base + (index + 1) * setMs).toISOString(),
  };
}

/** Which set is on at `at`. */
export function slotIndexAt(p: StageProgramme, base: number, at: number): number {
  return Math.floor((at - base) / (p.setMinutes * MINUTE));
}

/** The visible timetable: three hours back and a full day ahead of `now`. */
export function buildSlots(now: number, programmes: readonly StageProgramme[]): Slot[] {
  const out: Slot[] = [];
  for (const p of programmes) {
    const base = programmeBase(now, p);
    const count = Math.ceil((HOURS_COVERED * HOUR) / (p.setMinutes * MINUTE));
    for (let i = 0; i < count; i++) out.push(slotAt(p, base, i));
  }
  return out;
}

/** Fixed at start-up, so slot ids and times stay stable while the app runs. */
const BOOT = Date.now();

const active: StageProgramme[] = [
  ...PROGRAMME,
  ...stages
    .filter((s) => !PROGRAMME.some((p) => p.stageId === s.id))
    .map((s) => programmeFor(s.id))
    .filter((p): p is StageProgramme => p !== null),
];

export const slots: Slot[] = buildSlots(BOOT, active);

/** Programme of one stage in time order. */
export function scheduleFor(stageId: string): Slot[] {
  return slots.filter((s) => s.stageId === stageId);
}

function resolve(slot: Slot): { artist: Artist; slot: Slot } | null {
  const found = artistById(slot.artistId);
  return found ? { artist: found, slot } : null;
}

/** Who is on a stage at `at` (default: now). Never null for a stage that has a programme. */
export function nowPlaying(
  stageId: string,
  at: number = Date.now(),
): { artist: Artist; slot: Slot } | null {
  const p = active.find((x) => x.stageId === stageId);
  if (!p) return null;
  const base = programmeBase(BOOT, p);
  return resolve(slotAt(p, base, slotIndexAt(p, base, at)));
}

/** The set after the current one, for "up next" lines. */
export function upNext(
  stageId: string,
  at: number = Date.now(),
): { artist: Artist; slot: Slot } | null {
  const p = active.find((x) => x.stageId === stageId);
  if (!p) return null;
  const base = programmeBase(BOOT, p);
  return resolve(slotAt(p, base, slotIndexAt(p, base, at) + 1));
}
