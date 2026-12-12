import { describe, expect, it, vi } from 'vitest';
import { Group } from 'three';
import { ranked } from '../src/golf/best.ts';
import type { GolfState, Guest } from '../../shared/v2.ts';
import { Golf } from '../src/golf/golf.ts';
import { HOLES, LAWN_R, TEE, moonAt } from '../src/golf/holes.ts';
import { BALL_R, STEP, assisted, clearOfMoon, height, launch, lawn, play, step, toCup } from '../src/golf/physics.ts';
import { seeded } from '../src/worlds/kit.ts';

const roll = vi.hoisted(() => vi.fn());
// The rules run without a screen.
vi.mock('../src/golf/hud.ts', () => ({ Hud: class { show() {} big() {} best() {} card() {} } }));
vi.mock('../src/golf/course.ts', async (real) => ({ ...(await real<object>()), Course: class { planet = new Group(); parts = [] } }));
vi.mock('../src/worlds/kit.ts', async (real) => ({ ...(await real<object>()), painted: () => null }));
vi.mock('../src/golf/tones.ts', () => ({ tones: { roll, boing() {}, fall() {}, miss() {}, final() {} } }));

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

it('a resting ball waits where the moon never comes, still on the lawn', () => {
  const hole = HOLES[2];
  const edge = LAWN_R - BALL_R;
  for (let x = -3; x <= 2; x += 0.1) {
    for (let y = 4.4; y <= 6.4; y += 0.1) {
      if (lawn(hole, x, y).d > edge) continue;
      const at = clearOfMoon(hole, { x, y });
      expect(lawn(hole, at.x, at.y).d).toBeLessThanOrEqual(edge + 0.001);
      const gaps = Array.from({ length: 70 }, (_, i) => moonAt(hole, i / 10)).map((m) => Math.hypot(at.x - m.x, at.y - m.y));
      expect(Math.min(...gaps), `${x} ${y}`).toBeGreaterThan(hole.moon!.r + BALL_R);
    }
  }
});

it('only the first hole allows four strokes: phones know a new game by it (turn.ts)', () => {
  expect(HOLES.map((h) => h.shots === 4)).toEqual([true, false, false]);
});

describe('leaving', () => {
  const ana: Guest = { id: 'ana', name: 'Ana', hue: 0 };
  const dan: Guest = { id: 'dan', name: 'Dan', hue: 0 };
  function start(): { golf: Golf; now(): GolfState; run(seconds: number): void; finish(): void } {
    let state!: GolfState;
    const golf = new Golf({ state: (s) => (state = s), label() {}, celebrate() {} });
    const run = (seconds: number): void => {
      for (let t = 0; t < seconds; t += 1 / 30) golf.play(1 / 30);
    };
    const phase = (): GolfState['phase'] => state.phase;
    golf.phone(ana, { e: 'join' });
    /** Plays, badly, to the end of the third hole. */
    const finish = (): void => {
      for (let hole = 0; hole < 3; hole++) {
        if (hole) golf.phone(ana, { e: 'join' });
        run(2.1);
        while (phase() === 'aim') {
          golf.phone(ana, { e: 'swing', power: 0.04, yaw: 70 });
          while (phase() === 'rolling') run(0.1);
        }
      }
    };
    return { golf, now: () => state, run, finish };
  }

  it.each([[null], [dan]])('after the last hole keeps the total, then hands the course on', (waiting) => {
    const { golf, now, run, finish } = start();
    finish();
    if (waiting) golf.phone(waiting, { e: 'join' });
    golf.phone(ana, { e: 'leave' });
    run(8);
    expect(now().playerId).toBe('ana');
    run(5);
    expect(now().playerId).toBe(waiting?.id ?? null);
    expect(golf.playing).toBe(waiting !== null);
  });

  it('while the ball rolls gives the course back at once, silent', () => {
    const { golf, now, run } = start();
    run(2.1);
    golf.phone(ana, { e: 'swing', power: 0.6, yaw: 0 });
    run(0.5);
    expect(roll.mock.lastCall![0]).toBeGreaterThan(0);
    golf.phone(ana, { e: 'leave' });
    expect(now().phase).toBe('waiting');
    expect(roll.mock.lastCall![0]).toBe(0);
  });
});

it('the table keeps five, one line per guest, tonight only', () => {
  const now = 1e12;
  const b = (id: string, total: number, ago = 0) => ({ id, name: id, total, at: now - ago });
  const list = ranked([b('a', 9, 50), b('a', 7, 40), b('b', 7, 60), b('c', 5, 13 * 3600_000), b('d', 12), b('e', 8), b('f', 10), b('g', 11)], now);
  expect(list.map((x) => x.id)).toEqual(['b', 'a', 'e', 'f', 'g']);
});
