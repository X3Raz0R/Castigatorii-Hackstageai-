import { describe, expect, it } from 'vitest';
import { createFlickDetector, createGravitySplitter, swipeSpeed } from './gesture';
import type { MotionSample, Vec } from './gesture';

/** Phone held the way people read it: leaning back by `lean` degrees from upright. */
function pose(lean: number): { up: Vec; ahead: Vec } {
  const a = (lean * Math.PI) / 180;
  return { up: { x: 0, y: Math.cos(a), z: Math.sin(a) }, ahead: { x: 0, y: Math.sin(a), z: -Math.cos(a) } };
}

type Curve = (t: number) => { up?: number; ahead?: number; side?: number };

/** Samples a motion (seconds → m/s²) at `hz`, with the noise a hand and a sensor add. */
function trace(seconds: number, curve: Curve, { lean = 40, hz = 60, noise = 0.35 } = {}): MotionSample[] {
  const { up, ahead } = pose(lean);
  const out: MotionSample[] = [];
  let r = 7;
  const rnd = (): number => {
    r = (r * 16807) % 2147483647;
    return (r / 2147483647 - 0.5) * 2 * noise;
  };
  for (let i = 0; i < seconds * hz; i++) {
    const t = i / hz;
    const c = curve(t);
    const u = (c.up ?? 0) + rnd();
    const f = (c.ahead ?? 0) + rnd();
    out.push({
      t: t * 1000,
      up,
      linear: { x: (c.side ?? 0) + rnd(), y: up.y * u + ahead.y * f, z: up.z * u + ahead.z * f },
    });
  }
  return out;
}

const bump = (t: number, from: number, ms: number): number => {
  const p = (t - from) / (ms / 1000);
  return p > 0 && p < 1 ? Math.sin(p * Math.PI) : 0;
};

/** Push, then the arm stops: the same area under both halves. */
const flick =
  (peak: number, ms = 130, at = 1, windUp = 0): Curve =>
  (t) => ({
    up: peak * bump(t, at, ms) - peak * 1.25 * bump(t, at + ms / 1000, ms / 1.25) - windUp * bump(t, at - 0.2, 190),
  });

function fires(samples: MotionSample[]): { at: number; speed: number }[] {
  const push = createFlickDetector();
  return samples.flatMap((s) => {
    const speed = push(s);
    return speed === null ? [] : [{ at: s.t, speed }];
  });
}

describe('a flick', () => {
  it('fires once, right after the stop', () => {
    for (const lean of [5, 30, 50, 80]) {
      const hits = fires(trace(3, flick(22), { lean }));
      expect(hits, `lean ${lean}`).toHaveLength(1);
      expect(hits[0].at).toBeGreaterThan(1100);
      expect(hits[0].at).toBeLessThan(1300);
    }
  });

  it('works at 30, 60, 100 and 200 samples a second', () => {
    for (const hz of [30, 60, 100, 200]) expect(fires(trace(3, flick(24), { hz })), `${hz} Hz`).toHaveLength(1);
  });

  it('accepts a wind-up, and an up-and-forward throw', () => {
    expect(fires(trace(3, flick(24, 130, 1, 7)))).toHaveLength(1);
    const slanted: Curve = (t) => {
      const u = flick(17)(t).up ?? 0;
      return { up: u * 0.8, ahead: u * 0.75 };
    };
    expect(fires(trace(3, slanted))).toHaveLength(1);
  });

  it('is faster when thrown harder', () => {
    const [soft] = fires(trace(3, flick(15)));
    const [hard] = fires(trace(3, flick(34)));
    expect(soft.speed).toBeLessThan(0.35);
    expect(hard.speed).toBeGreaterThan(0.6);
  });

  it('can be repeated', () => {
    const twice: Curve = (t) => ({ up: (flick(22, 130, 1)(t).up ?? 0) + (flick(22, 130, 3)(t).up ?? 0) });
    expect(fires(trace(5, twice))).toHaveLength(2);
  });
});

describe('ordinary life', () => {
  it('ignores walking, also brisk', () => {
    const walk: Curve = (t) => ({
      up: 4.5 * Math.sin(t * 2 * Math.PI * 1.9) + 2 * Math.sin(t * 2 * Math.PI * 3.8 + 1),
      ahead: 1.8 * Math.sin(t * 2 * Math.PI * 1.9 + 0.7),
      side: 1.2 * Math.sin(t * 2 * Math.PI * 0.95),
    });
    expect(fires(trace(20, walk))).toEqual([]);
  });

  it('ignores lifting the phone to look at it', () => {
    const lift: Curve = (t) => ({ up: 5 * bump(t, 1, 330) - 5 * bump(t, 1.33, 330) });
    expect(fires(trace(3, lift))).toEqual([]);
  });

  it('ignores a shake, sideways and up and down', () => {
    // The hand swings to and fro around one point, so its speed is the sine.
    for (const f of [3.5, 4.5, 6]) {
      for (const peak of [13, 22, 35]) {
        const wave = (t: number): number => (t > 1 && t < 3 ? peak * Math.cos((t - 1) * 2 * Math.PI * f) : 0);
        const what = `${peak} m/s², ${f} Hz`;
        expect(fires(trace(2.9, (t) => ({ side: wave(t) }))), `sideways ${what}`).toEqual([]);
        expect(fires(trace(2.9, (t) => ({ up: wave(t) }))), `up first ${what}`).toEqual([]);
        expect(fires(trace(2.9, (t) => ({ up: -wave(t) }))), `down first ${what}`).toEqual([]);
      }
    }
  });

  it('ignores putting it down on a table', () => {
    // Lowered at half a metre per second, then the knock.
    const down: Curve = (t) => ({ up: -2.2 * bump(t, 1, 400) + 28 * bump(t, 1.42, 32) - 6 * bump(t, 1.46, 20) });
    expect(fires(trace(3, down, { lean: 85, hz: 100 }))).toEqual([]);
  });
});

describe('phones without a linear sensor', () => {
  it('finds the same flick on both sign conventions', () => {
    for (const sign of [1, -1] as const) {
      const split = createGravitySplitter(sign);
      const push = createFlickDetector();
      const hits = trace(3, flick(24)).filter((s) => {
        const raw = {
          x: s.linear.x + s.up.x * 9.81 * sign,
          y: s.linear.y + s.up.y * 9.81 * sign,
          z: s.linear.z + s.up.z * 9.81 * sign,
        };
        return push(split(s.t, raw, null)) !== null;
      });
      expect(hits, `sign ${sign}`).toHaveLength(1);
    }
  });
});

it('reads finger swipes', () => {
  expect(swipeSpeed(-1800, -120, 800)).toBeGreaterThan(0.5);
  expect(swipeSpeed(-40, -300, 800)).toBe(0.15);
  expect(swipeSpeed(-100, -40, 800)).toBeNull();
  expect(swipeSpeed(900, 80, 800)).toBeNull();
});
