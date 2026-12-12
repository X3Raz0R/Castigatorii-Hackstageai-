import { describe, expect, it } from 'vitest';
import { DEPTH, Pile, SLOTS, covers, spot } from '../src/logo/pile.ts';

const points = Array.from({ length: 6000 }, (_, i) => {
  const r = 0.9999 * Math.sqrt(i / 6000);
  return [Math.cos(i * 2.399963) * r, Math.sin(i * 2.399963) * r] as const;
});
const round = (lap: number, count = SLOTS) => Array.from({ length: count }, (_, i) => spot(lap * SLOTS + i));

describe('notes round the logo', () => {
  it('cover the whole opening in one round, the logo included, round after round', () => {
    for (const lap of [0, 1, 2, 7, 40]) {
      const notes = round(lap);
      const bare = points.filter(([x, y]) => !notes.some((s) => covers(s, x, y)));
      // Slivers between crooked notes, no more; the round under it shows through them.
      expect(bare.length / points.length).toBeLessThan(0.005);
      // The logo reaches 0.6 from the middle.
      expect(bare.filter(([x, y]) => Math.hypot(x, y) < 0.6).length).toBeLessThan(3);
    }
  });

  it('start at the rim and leave the logo for the end', () => {
    const logo = points.filter(([x, y]) => Math.hypot(x, y) < 0.3);
    const hidden = (count: number): number => logo.filter(([x, y]) => round(0, count).some((s) => covers(s, x, y))).length / logo.length;
    expect(hidden(Math.round(SLOTS * 0.4))).toBe(0);
    expect(hidden(Math.round(SLOTS * 0.75))).toBeLessThan(0.5);
    expect(hidden(SLOTS)).toBe(1);
    for (const s of round(0, 12)) expect(Math.hypot(s.x, s.y)).toBeGreaterThan(0.75);
  });

  it('are never straight, never alike, and never beside the one before', () => {
    const notes = round(0);
    expect(notes.filter((s) => Math.abs(s.turn) < 0.01).length).toBeLessThan(4);
    expect(Math.max(...notes.map((s) => s.turn))).toBeGreaterThan(0.2);
    expect(Math.min(...notes.map((s) => s.turn))).toBeLessThan(-0.2);
    expect(new Set(notes.map((s) => s.w.toFixed(3))).size).toBeGreaterThan(30);
    expect(new Set(notes.map((s) => s.paper)).size).toBeGreaterThan(4);
    for (let i = 1; i < 40; i++) expect(Math.hypot(notes[i].x - notes[i - 1].x, notes[i].y - notes[i - 1].y)).toBeGreaterThan(0.5);
  });

  it('hang in loose circles and lean with them, by hand and not by ruler', () => {
    // Between two circles there is room: the middles of the notes keep to their own.
    const far = Array.from({ length: 5 }, (_, lap) => round(lap)).flat().map((s) => Math.hypot(s.x, s.y));
    for (const gap of [0.79, 0.57, 0.355]) expect(far.filter((r) => Math.abs(r - gap) < 0.05).length).toBe(0);
    // Off the line a circle would have them on, each by its own bit.
    const rim = round(0, 30);
    const along = rim.map((s) => s.turn + 0.55 * Math.sin(2 * Math.atan2(s.y, s.x)));
    expect(Math.max(...along.map(Math.abs))).toBeLessThan(0.3);
    expect(Math.max(...along) - Math.min(...along)).toBeGreaterThan(0.2);
    expect(new Set(rim.map((s) => Math.hypot(s.x, s.y).toFixed(3))).size).toBeGreaterThan(15);
    // The inner circles lean too.
    const inner = round(0).slice(30, 73).map((s) => s.turn + 0.55 * Math.sin(2 * Math.atan2(s.y, s.x)));
    expect(Math.max(...inner.map(Math.abs))).toBeLessThan(0.35);
    // Faces stay upright.
    expect(Math.max(...round(0).map((s) => Math.abs(s.turn)))).toBeLessThan(0.8);
  });

  it('are not hidden by the very next one, not even in the middle', () => {
    for (let n = 0; n < 40 * SLOTS; n++) {
      const [a, b] = [spot(n), spot(n + 1)];
      const of = Array.from({ length: 100 }, (_, i) => [a.x + ((i % 10) / 9 - 0.5) * a.w * 0.9, a.y + (Math.floor(i / 10) / 9 - 0.5) * a.h * 0.9]);
      expect(of.filter(([x, y]) => covers(b, x, y)).length).toBeLessThan(75);
    }
  });

  it('go on top in the same places the next time round, each a little off', () => {
    for (let i = 0; i < SLOTS; i++) {
      const [a, b] = [spot(i), spot(i + SLOTS)];
      expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(0.12);
      expect(a).not.toEqual(b);
    }
    expect(spot(5)).toEqual(spot(5));
  });
});

describe('who has which note', () => {
  const box = () => {
    const kept = new Map<string, string>();
    return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
  };
  const wall = (n: number): string[] => Array.from({ length: n }, (_, i) => `p${n - 1 - i}`);

  it('numbers them as they come; thrown again, a photo is a new note', () => {
    const m = new Pile(null);
    expect(['a', 'b', 'c', 'a'].map((id) => m.take(id))).toEqual([0, 1, 2, 3]);
    expect(m.numberOf('a')).toBe(3);
    expect(m.numberOf('b')).toBe(1);
  });

  it('holds thousands of photos with two rounds of notes', () => {
    const m = new Pile(box());
    for (let i = 0; i < 5000; i++) m.take(`p${i}`);
    const up = Array.from({ length: 5000 }, (_, i) => `p${i}`).filter((id) => m.numberOf(id) !== null);
    expect(up.length).toBe(SLOTS * DEPTH);
    expect(up[0]).toBe(`p${5000 - SLOTS * DEPTH}`);
    expect(m.had('p4000')).toBe(true);
    expect(m.had('p4999')).toBe(false);
  });

  it('finds everyone under the same number after a reload, and does not put the covered ones up again', () => {
    const store = box();
    const m = new Pile(store);
    const n = SLOTS * DEPTH + 30;
    for (let i = 0; i < n; i++) m.take(`p${i}`);
    m.free(`p${n - 5}`);
    const list = wall(n).filter((p) => p !== `p${n - 5}`);
    const after = new Pile(store).restore(list);
    expect(after.size).toBe(SLOTS * DEPTH - 1);
    for (const [id, at] of after) expect(m.numberOf(id)).toBe(at);
    expect(after.has('p3')).toBe(false);
    // Those thrown while the page was away come after them.
    const late = new Pile(store).restore(['new', ...list]);
    expect(late.get('new')).toBe(n);
  });

  it('starts from a long wall with the newest, oldest of them first', () => {
    const m = new Pile(null);
    const r = m.restore(wall(1000));
    expect(r.size).toBe(SLOTS * DEPTH);
    expect(r.get(`p${1000 - SLOTS * DEPTH}`)).toBe(0);
    expect(r.get('p999')).toBe(SLOTS * DEPTH - 1);
    // The same list again changes nothing.
    expect(m.restore(wall(1000)).get('p999')).toBe(SLOTS * DEPTH - 1);
  });

  it('starts at the rim again once the photos are over, and puts none of them up again', () => {
    const store = box();
    const m = new Pile(store);
    for (let i = 0; i < 300; i++) m.take(`p${i}`);
    m.clear();
    expect(m.had('p299')).toBe(true);
    expect(new Pile(store).restore(wall(300)).size).toBe(0);
    expect(m.take('next')).toBe(0);
  });

  it('gives the numbers of forgotten sample notes away again', () => {
    const m = new Pile(null);
    m.take('a');
    expect([m.next(), m.next()]).toEqual([1, 2]);
    m.rewind();
    expect(m.take('b')).toBe(1);
  });
});
