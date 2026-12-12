/** Tonight's best games, kept in this browser. */

export interface Best {
  id: string;
  name: string;
  total: number;
  at: number;
}

const KEY = 'nibi.golf.best';
/** An evening does not end at midnight. */
const EVENING_MS = 12 * 3600_000;

/** One line per guest, fewest strokes first; who did it first stays ahead. */
export function ranked(list: Best[], now: number): Best[] {
  const own = new Map<string, Best>();
  for (const b of list) {
    const had = own.get(b.id);
    if (now - b.at < EVENING_MS && (!had || b.total < had.total)) own.set(b.id, b);
  }
  return [...own.values()].sort((a, b) => a.total - b.total || a.at - b.at).slice(0, 5);
}

export function loadBest(now = Date.now()): Best[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? ranked(list as Best[], now) : [];
  } catch {
    return [];
  }
}

export function saveBest(entry: Best): Best[] {
  const list = ranked([...loadBest(entry.at), entry], entry.at);
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    // a full or closed store only costs the table
  }
  return list;
}
