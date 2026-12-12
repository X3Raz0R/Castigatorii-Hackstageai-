import { describe, expect, it } from 'vitest';
import { ranked } from '../src/golf/best.ts';
import { HOLES, LAWN_R, TEE } from '../src/golf/holes.ts';
import { STEP, assisted, height, launch, lawn, play, step, toCup } from '../src/golf/physics.ts';
import { seeded } from '../src/worlds/kit.ts';

describe.each(HOLES.map((h) => [h.name, h] as const))('%s', (_, hole) => {
  it('can be sunk from the tee, whatever the moon does', () => {
    for (let t = 0; t < 7; t += 0.7) {
      let ways = 0;
      for (let p = 0; p <= 1; p += 1 / 24) for (let y = -30; y <= 30; y += 2.5) if (play(hole, TEE, p, y, t).rest === 'sunk') ways++;
      expect(ways, `at ${t} s`).toBeGreaterThan(8);
    }
  });

  it('never lets the ball off the lawn, and always ends', () => {
    for (let p = 0; p <= 1; p += 0.1) {
      for (let y = -70; y <= 70; y += 10) {
        const b = launch(hole, TEE, p, y, p * 9);
        let r = 'rolling';
        let n = 0;
        while (r === 'rolling' && n++ < 14 / STEP) {
          r = step(hole, b, STEP);
          expect(lawn(hole, b.x, b.y).d).toBeLessThanOrEqual(LAWN_R);
        }
        expect(r, `power ${p} yaw ${y}`).not.toBe('rolling');
      }
    }
  });

  it('a hard swing goes much further than a gentle one, help included', () => {
    const reach = (power: number): number => {
      const a = assisted(hole, TEE, 1, power, 12);
      const b = launch(hole, TEE, a.power, a.yaw);
      let far = 0;
      for (let i = 0; i < 14 / STEP && step(hole, b, STEP) === 'rolling'; i++) far += Math.hypot(b.vx, b.vy) * STEP;
      return far;
    };
    expect(reach(0.75)).toBeGreaterThan(reach(0.12) + 2.5);
  });

  /** Guesses the power, aims roughly: what a stranger from the jury does. Like a person, looks round the crater. */
  function game(seed: number): number {
    const rnd = seeded(seed);
    let at = { ...TEE };
    for (let shot = 1; shot <= hole.shots; shot++) {
      const wish = Math.min(1, toCup(hole, at) / 13 + 0.08);
      const power = Math.min(1, Math.max(0.05, wish + (rnd() - 0.5) * 0.6));
      const yaw = (rnd() - 0.5) * 36;
      const t = rnd() * 7;
      const a = assisted(hole, at, shot, power, yaw, t);
      const r = play(hole, at, a.power, a.yaw, t);
      if (r.rest === 'sunk') return shot;
      at = r.end;
    }
    return 0;
  }

  it('is kind to a first-timer, and not won by any first shot', () => {
    const results = Array.from({ length: 60 }, (_, i) => game(i + 1));
    const share = (f: (r: number) => boolean): number => results.filter(f).length / results.length;
    const won = share((r) => r > 0);
    console.log(hole.name, 'won', won.toFixed(2), 'first shot', share((r) => r === 1).toFixed(2), 'mean', (results.reduce((s, r) => s + (r || hole.shots + 1), 0) / 60).toFixed(2));
    expect(won).toBeGreaterThan(hole === HOLES[0] ? 0.93 : 0.8);
    expect(share((r) => r === 1)).toBeLessThan(0.55);
  }, 60_000);
});

describe('the ball', () => {
  it('goes back where it was hit from when the crater takes it', () => {
    const hole = HOLES[1];
    const from = { x: 0.2, y: 2 };
    const aim = (Math.atan2(0, 1) - Math.atan2(hole.cup.x - from.x, hole.cup.y - from.y)) * (180 / Math.PI);
    const r = play(hole, from, 0.5, aim);
    expect(r.rest).toBe('lost');
    expect(r.end).toEqual(from);
  });

  it('jumps over the cup when it is too fast', () => {
    const { cup } = HOLES[0];
    expect(step(HOLES[0], { x: cup.x, y: cup.y - 0.1, vx: 0, vy: 6, t: 0, knock: null, slow: 0 }, STEP)).toBe('rolling');
  });

  it('is bent by the hills and thrown back by stones', () => {
    expect(height(HOLES[0], 1.15, 2.9)).toBeGreaterThan(0.35);
    const s = HOLES[1].bumpers[0];
    const b = { x: s.x, y: s.y - s.r - 0.2, vx: 0, vy: 3, t: 0, knock: null, slow: 0 };
    for (let i = 0; i < 12; i++) step(HOLES[1], b, STEP);
    expect(b.vy).toBeLessThan(0);
  });

  it('gets its help quickly enough not to be noticed', () => {
    const t = performance.now();
    for (let i = 0; i < 10; i++) assisted(HOLES[2], TEE, 1, 0.1 * i, 40 - i * 8, i);
    const ms = (performance.now() - t) / 10;
    console.log('help takes', ms.toFixed(1), 'ms');
    expect(ms).toBeLessThan(120);
  });
});

it('the table keeps five, one line per guest, tonight only', () => {
  const now = 1e12;
  const b = (id: string, total: number, ago = 0) => ({ id, name: id, total, at: now - ago });
  const list = ranked([b('a', 9, 50), b('a', 7, 40), b('b', 7, 60), b('c', 5, 13 * 3600_000), b('d', 12), b('e', 8), b('f', 10), b('g', 11)], now);
  expect(list.map((x) => x.id)).toEqual(['b', 'a', 'e', 'f', 'g']);
});
