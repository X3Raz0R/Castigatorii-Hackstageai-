import { describe, expect, it } from 'vitest';
import { HOLE, LAWN_R, STEP, TEE, assisted, height, launch, lawn, play, step } from '../src/golf/physics.ts';
import { seeded } from '../src/worlds/kit.ts';

describe('the ball', () => {
  it('always comes to rest, on the lawn', () => {
    for (let p = 0; p <= 1; p += 0.1) {
      for (let y = -60; y <= 60; y += 20) {
        const { end, sunk } = play(TEE, p, y);
        expect(lawn(end.x, end.y).d).toBeLessThanOrEqual(LAWN_R);
        expect(sunk || Number.isFinite(end.x)).toBe(true);
        const b = launch(TEE, p, y);
        let r: string = 'rolling';
        for (let i = 0; i < 240 * 14 && r === 'rolling'; i++) r = step(b, STEP);
        expect(r, `power ${p} yaw ${y}`).not.toBe('rolling');
      }
    }
  });

  it('goes further when hit harder', () => {
    expect(play(TEE, 0.15, 0).end.y).toBeLessThan(play(TEE, 0.35, 0).end.y);
  });

  it('is bent by the hills', () => {
    const b = launch(TEE, 0.6, 0);
    const heading = Math.atan2(b.vx, b.vy);
    for (let i = 0; i < 240 * 0.9; i++) step(b, STEP);
    expect(Math.abs(Math.atan2(b.vx, b.vy) - heading)).toBeGreaterThan(0.06);
    expect(height(0.95, 3.1)).toBeGreaterThan(0.4);
  });

  it('jumps over the cup when it is too fast', () => {
    const b = { x: HOLE.x, y: HOLE.y - 0.1, vx: 0, vy: 6, knocked: false, slow: 0 };
    expect(step(b, STEP)).toBe('rolling');
  });
});

describe('a first-timer', () => {
  /** Guesses the power, aims roughly: what a stranger from the jury does. */
  function game(seed: number, spread: number): number {
    const rnd = seeded(seed);
    let at = { ...TEE };
    for (let shot = 1; shot <= 3; shot++) {
      const far = Math.hypot(HOLE.x - at.x, HOLE.y - at.y);
      const wish = Math.min(1, far / 13 + 0.08);
      const power = Math.min(1, Math.max(0.05, wish + (rnd() - 0.5) * 0.7));
      const yaw = (rnd() - 0.5) * 2 * spread;
      const a = assisted(at, shot, power, yaw);
      const r = play(at, a.power, a.yaw);
      if (r.sunk) return shot;
      at = r.end;
    }
    return 0;
  }

  it('nearly always wins within three shots, and not always with the first', () => {
    const results = Array.from({ length: 60 }, (_, i) => game(i + 1, 18));
    const won = results.filter((r) => r > 0).length / results.length;
    const first = results.filter((r) => r === 1).length / results.length;
    console.log('won', won, 'with the first shot', first);
    expect(won).toBeGreaterThan(0.88);
    expect(first).toBeLessThan(0.6);
  }, 60_000);

  it('still misses when aiming away', () => {
    const a = assisted(TEE, 1, 0.3, 80);
    expect(play(TEE, a.power, a.yaw).sunk).toBe(false);
  });
});
