import { describe, expect, it } from 'vitest';
import { apart, assign, pack } from '../src/mosaic/pack.ts';
import { seeded } from '../src/worlds/kit.ts';

const COUNTS = [1, 5, 12, 29, 60, 200];

describe.each(COUNTS)('a mosaic of %i photos', (n) => {
  const rounds = Array.from({ length: 12 }, (_, i) => {
    const rnd = seeded(i * 31 + n);
    const aspects = Array.from({ length: n }, () => [0.75, 0.5625, 1.333, 1][Math.floor(rnd() * 4)]);
    const { grid, slots } = pack(n, aspects[0], rnd);
    return { grid, slots, who: assign(slots, aspects, rnd) };
  });

  it('covers the whole circle, each point once', () => {
    for (const { grid, slots } of rounds) {
      for (let i = 0; i < 900; i++) {
        const a = i * 2.399963;
        const r = (grid / 2) * 0.9999 * Math.sqrt(i / 900);
        const x = grid / 2 + Math.cos(a) * r;
        const y = grid / 2 + Math.sin(a) * r;
        if (slots.filter((s) => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h).length !== 1) expect.fail(`at ${x} ${y}`);
      }
    }
  });

  it('keeps the newest large and close to the middle, once', () => {
    for (const { grid, slots, who } of rounds) {
      const [hero, ...rest] = slots;
      expect(who[0]).toBe(0);
      expect(hero.w * hero.h).toBeGreaterThan(2 * Math.max(...rest.map((s) => s.w * s.h)));
      expect(Math.hypot(hero.x + hero.w / 2 - grid / 2, hero.y + hero.h / 2 - grid / 2)).toBeLessThan(2.2);
    }
  });

  it('mixes sizes', () => {
    for (const { slots } of rounds) expect(new Set(slots.map((s) => `${s.w}x${s.h}`)).size).toBeGreaterThan(4);
  });

  it('gives everyone a place before repeating, and never side by side', () => {
    for (const { slots, who } of rounds) {
      expect(new Set(who).size).toBe(Math.min(n, slots.length));
      if (n < 5) continue;
      let touching = 0;
      slots.forEach((a, i) =>
        slots.forEach((b, j) => {
          if (j > i && who[i] === who[j] && apart(a, b) === 0) touching++;
        }),
      );
      // Five photos must repeat about ten times each: a rare touching corner is allowed there.
      expect(touching).toBeLessThanOrEqual(n < 12 ? 3 : 0);
    }
  });
});
