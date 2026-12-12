import { describe, expect, it } from 'vitest';
import { contrast, groundFor } from '../src/logo/brand.ts';
import { CELLS, GAP, clearing, distance } from '../src/logo/layout.ts';
import { Memory } from '../src/logo/memory.ts';

const points = Array.from({ length: 6000 }, (_, i) => {
  const r = 0.9999 * Math.sqrt(i / 6000);
  return [Math.cos(i * 2.399963) * r, Math.sin(i * 2.399963) * r] as const;
});

describe('places round the logo', () => {
  it('cover the whole opening, with nothing but small gaps between them, and never overlap', () => {
    let covered = 0;
    for (const [x, y] of points) {
      const d = CELLS.map((c) => distance(c, x, y));
      if (Math.min(...d) > GAP * 1.6) expect.fail(`hole at ${x} ${y}`);
      const over = d.filter((v) => v < 0).length;
      if (over > 1) expect.fail(`overlap at ${x} ${y}`);
      covered += over;
    }
    expect(CELLS.length).toBeGreaterThanOrEqual(24);
    expect(covered / points.length).toBeGreaterThan(0.91);
  });

  it('leave no sliver: all are about the same size', () => {
    const size = CELLS.map((c) => points.filter(([x, y]) => distance(c, x, y) < 0).length);
    // The middle one is the last and the largest.
    const rest = size.slice(0, -1);
    expect(Math.max(...rest) / Math.min(...rest)).toBeLessThan(1.4);
    expect(size.at(-1)!).toBeGreaterThan(Math.max(...rest));
  });

  it('are taken from the outside in, clockwise from the top', () => {
    for (let i = 1; i < CELLS.length; i++) {
      expect(CELLS[i].circle).toBeGreaterThanOrEqual(CELLS[i - 1].circle);
      if (CELLS[i].circle === CELLS[i - 1].circle) expect(CELLS[i].a).toBeLessThan(CELLS[i - 1].a);
      else expect(CELLS[i].a).toBeCloseTo(Math.PI / 2);
    }
    expect(CELLS[0].y).toBeGreaterThan(0.7);
    expect(CELLS[1].x).toBeGreaterThan(0.2);
  });

  it('leave the middle free until the last circle', () => {
    const taken = (n: number): boolean[] => CELLS.map((_, i) => i < n);
    expect(clearing(taken(0))).toBe(1);
    expect(clearing(taken(14))).toBeGreaterThan(0.6);
    expect(clearing(taken(23))).toBeGreaterThan(0.25);
    expect(clearing(taken(24))).toBe(0);
  });

  it('keep the second camera inside its own cell', () => {
    for (const c of CELLS)
      for (const p of [-0.5, 0.5]) for (const q of [-0.5, 0.5]) expect(distance(c, c.x + c.inset.x + p * c.inset.s, c.y + c.inset.y + q * c.inset.s)).toBeLessThan(0);
  });
});

describe('who stands where', () => {
  const box = () => {
    const kept = new Map<string, string>();
    return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
  };
  const wall = (n: number): string[] => Array.from({ length: n }, (_, i) => `p${n - 1 - i}`);

  it('fills in order, then replaces the oldest', () => {
    const m = new Memory(3, null);
    expect(['a', 'b', 'c', 'd', 'e', 'a'].map((id) => m.take(id))).toEqual([0, 1, 2, 0, 1, 2]);
    expect(m.take('d')).toBe(0);
  });

  it('gives a removed photo’s place to the next one', () => {
    const m = new Memory(4, null);
    for (const id of ['a', 'b', 'c']) m.take(id);
    m.free('b');
    expect(m.take('d')).toBe(1);
    expect(m.take('e')).toBe(3);
  });

  it('finds everyone in the same place after a reload', () => {
    const store = box();
    const m = new Memory(5, store);
    for (let i = 0; i < 8; i++) m.take(`p${i}`);
    m.free('p4');
    const after = new Memory(5, store).restore(wall(8).filter((p) => p !== 'p4'));
    expect(after.size).toBe(4);
    for (const [id, at] of after) expect(m.placeOf(id)).toBe(at);
    // And those thrown while the page was away come after them.
    const late = new Memory(5, store).restore(['p8', ...wall(8)].filter((p) => p !== 'p4'));
    expect(late.get('p8')).toBe(4);
    expect(late.size).toBe(5);
  });

  it('starts from a long wall with the newest, oldest of them first', () => {
    const m = new Memory(4, null);
    expect([...m.restore(wall(50))]).toEqual([['p46', 0], ['p47', 1], ['p48', 2], ['p49', 3]]);
    // The same list again changes nothing.
    expect(m.restore(wall(50)).get('p46')).toBe(0);
    expect(m.take('new')).toBe(0);
  });

  it('keeps a photo thrown before the wall was read', () => {
    const m = new Memory(4, null);
    m.take('p9');
    const r = m.restore(wall(10));
    expect(r.size).toBe(4);
    expect(r.get('p9')).toBe(0);
  });
});

describe('a ground for any logo', () => {
  it('keeps the brand’s colour when the logo reads on it', () => {
    expect(groundFor('#1238ff', [0.95, 0.9]).color[2]).toBe(1);
  });

  it('moves away from a logo of the same colour, black or white', () => {
    for (const color of ['#e4471c', '#ffffff', '#101010', '#8a8a8a', '#ffd400'])
      for (const l of [0, 0.02, 0.2, 0.5, 1]) {
        const g = groundFor(color, [l]);
        expect(contrast(l, g.lum)).toBeGreaterThan(2);
        expect(g.clear).toBe(1);
      }
  });
});
