/** Pure layout and wording helpers for photo grids. */
import type { Shot } from '@shared/v2';

export type BlockKind = 'one' | 'two' | 'three' | 'heroLeft' | 'heroRight';

export interface Block {
  kind: BlockKind;
  /** Index of the block's first shot. */
  from: number;
  count: number;
}

const SIZE: Record<BlockKind, number> = { one: 1, two: 2, three: 3, heroLeft: 3, heroRight: 3 };
const RHYTHM: readonly BlockKind[] = ['heroLeft', 'three', 'two', 'heroRight', 'three'];

/**
 * Cuts n photos into rows of mixed sizes that always fill the width.
 * `seed` shifts the rhythm so neighbouring groups do not look alike.
 */
export function gridBlocks(n: number, seed = 0): Block[] {
  const out: Block[] = [];
  let from = 0;
  let step = seed;
  while (from < n) {
    const left = n - from;
    let kind: BlockKind = left === 1 ? 'one' : left === 2 ? 'two' : RHYTHM[step % RHYTHM.length];
    // 4 left: two pairs, never three and a lonely one.
    if (left === 4) kind = 'two';
    out.push({ kind, from, count: SIZE[kind] });
    from += SIZE[kind];
    step += 1;
  }
  return out;
}

export interface HourGroup {
  key: string;
  /** Start of the hour. */
  at: number;
  /** First group of its day: show the day too. */
  newDay: boolean;
  shots: Shot[];
}

/** Newest first, one group per hour. */
export function groupByHour(shots: readonly Shot[]): HourGroup[] {
  const sorted = [...shots].sort((a, b) => b.takenAt - a.takenAt);
  const out: HourGroup[] = [];
  let day = '';
  for (const shot of sorted) {
    const d = new Date(shot.takenAt);
    const dayKey = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    const key = `${dayKey}-${d.getHours()}`;
    const last = out[out.length - 1];
    if (last?.key === key) {
      last.shots.push(shot);
      continue;
    }
    d.setMinutes(0, 0, 0);
    out.push({ key, at: d.getTime(), newDay: dayKey !== day, shots: [shot] });
    day = dayKey;
  }
  return out;
}

/** "1 poză", "7 poze", "24 de poze". */
export function countRo(n: number, one: string, many: string): string {
  if (n === 1) return `1 ${one}`;
  const tail = n % 100;
  const plain = n === 0 || (tail >= 1 && tail <= 19);
  return `${n} ${plain ? '' : 'de '}${many}`;
}

const DAY = 86_400_000;

/** "Azi", "Ieri" or "Vineri, 11 decembrie". */
export function dayLabel(at: number, now = Date.now()): string {
  const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);
  const diff = Math.round((midnight(now) - midnight(at)) / DAY);
  if (diff === 0) return 'Azi';
  if (diff === 1) return 'Ieri';
  const text = new Date(at).toLocaleDateString('ro-RO', { weekday: 'long', day: 'numeric', month: 'long' });
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function clock(at: number): string {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
