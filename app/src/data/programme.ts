/**
 * What is on now. NIBIRU is closed in winter, so the app replays one real evening
 * (evening.ts) with the published times, on a clock that is always inside its busy part.
 */
import { EVENING_SETS, SEASON_2027 } from './evening';
import type { FestivalSet, Upcoming } from './evening';

/** Minutes since the evening's own midnight: 23:00 = 1380, 01:30 = 1530. */
const DAY = 24 * 60;
const REAL_FROM = 23 * 60;
const REAL_TO = DAY + 2 * 60;
const LOOP_FROM = 23 * 60 + 55;
const LOOP = REAL_TO - LOOP_FROM;

const minutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return (h < 12 ? DAY : 0) + h * 60 + m;
};

/**
 * The festival's clock for a real time of day: between 23:00 and 02:00 it is the real one,
 * outside it runs at normal speed through 23:55–02:00 again and again, so music is always on.
 */
export function festivalMinute(now: Date): number {
  const real = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const evening = real < 12 * 60 ? real + DAY : real;
  if (evening >= REAL_FROM && evening < REAL_TO) return evening;
  const since = (real - 2 * 60 + DAY) % DAY;
  return LOOP_FROM + (since % LOOP);
}

/** "00:42" */
export function clockOf(minute: number): string {
  const m = Math.floor(minute) % DAY;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** A stage's whole evening, in order. */
export const setsOf = (stageId: string): FestivalSet[] =>
  EVENING_SETS.filter((s) => s.stageId === stageId).sort((a, b) => minutes(a.start) - minutes(b.start));

export interface OnStage {
  /** On stage now, with how much of the set has passed (0..1). */
  now: (FestivalSet & { progress: number }) | null;
  next: FestivalSet | null;
}

export function onStage(stageId: string, minute: number): OnStage {
  const sets = setsOf(stageId);
  const on = sets.find((s) => minutes(s.start) <= minute && minute < minutes(s.end));
  return {
    now: on ? { ...on, progress: (minute - minutes(on.start)) / (minutes(on.end) - minutes(on.start)) } : null,
    next: sets.find((s) => minutes(s.start) > minute) ?? null,
  };
}

/** Every concert that is running, one per stage. */
export const liveSets = (minute: number): FestivalSet[] => EVENING_SETS.filter((s) => minutes(s.start) <= minute && minute < minutes(s.end));

/** Announced 2027 events from a day on; of one stage, or the festivals when none is given. */
export function upcoming(from: string, count: number, stageId?: string): Upcoming[] {
  const list = SEASON_2027.filter((e) => e.date >= from && (stageId ? e.stageId === stageId : e.stageId === 'main' || e.stageId === null));
  return list.slice(0, count);
}
