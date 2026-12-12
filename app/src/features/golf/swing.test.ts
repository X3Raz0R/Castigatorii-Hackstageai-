import { describe, expect, it } from 'vitest';
import { createSwing, slingshot } from './swing';
import type { SwingSample } from './swing';

/** `speed(ms)` round the x axis, `turn(ms)` round the vertical; the phone points at the floor. */
function run(ms: number, speed: (t: number) => number, turn: (t: number) => number = () => 0) {
  const read = createSwing();
  const hits: { power: number; yaw: number; at: number }[] = [];
  let yaw = 0;
  for (let t = 0; t <= ms; t += 1000 / 60) {
    const noise = Math.sin(t * 1.7) * 6;
    // Pointing down: the phone's y axis points at the ground, so up is -y.
    const s: SwingSample = { t: t + 1, rx: speed(t) + noise, ry: -turn(t), rz: noise * 0.5, up: { x: 0, y: -9.8, z: 0.4 } };
    const r = read(s);
    yaw = r.yaw;
    if (r.hit) hits.push({ ...r.hit, at: t });
  }
  return { hits, yaw };
}

const bump = (t: number, at: number, len: number, peak: number): number =>
  t > at && t < at + len ? peak * Math.sin(((t - at) / len) * Math.PI) : 0;

describe('the club', () => {
  it('hits once, with the stroke that comes back', () => {
    const { hits } = run(2000, (t) => bump(t, 300, 420, -260) + bump(t, 760, 260, 640));
    expect(hits).toHaveLength(1);
    expect(hits[0].at).toBeGreaterThan(850);
    expect(hits[0].at).toBeLessThan(1020);
    expect(hits[0].power).toBeGreaterThan(0.55);
    expect(hits[0].power).toBeLessThan(0.75);
  });

  it('hits straight away without a wind-up', () => {
    const { hits } = run(1500, (t) => bump(t, 300, 260, 800));
    expect(hits).toHaveLength(1);
    expect(hits[0].at).toBeLessThan(560);
    expect(hits[0].power).toBeGreaterThan(0.75);
  });

  it('does not take lowering the phone for a hit', () => {
    expect(run(2600, (t) => bump(t, 300, 600, 236)).hits).toHaveLength(0);
  });

  it('waits at the top of a slow backswing', () => {
    const { hits } = run(3000, (t) => bump(t, 300, 500, -224) + bump(t, 1300, 260, 640));
    expect(hits).toHaveLength(1);
    expect(hits[0].at).toBeGreaterThan(1380);
    expect(hits[0].power).toBeGreaterThan(0.5);
  });

  it('plays a firm stroke that has no backswing', () => {
    const { hits } = run(2600, (t) => bump(t, 300, 300, 420));
    expect(hits).toHaveLength(1);
  });

  it('a harder swing is more power', () => {
    const p = [300, 500, 700, 900].map((v) => run(2000, (t) => bump(t, 200, 400, -200) + bump(t, 640, 260, v)).hits[0].power);
    expect([...p].sort((a, b) => a - b)).toEqual(p);
  });

  it('only aims while the hand turns slowly', () => {
    const { hits, yaw } = run(2000, () => 0, (t) => bump(t, 200, 1000, -40));
    expect(hits).toHaveLength(0);
    // Clockwise seen from above is to the right: 40 * 2/pi over one second.
    expect(yaw).toBeGreaterThan(20);
    expect(yaw).toBeLessThan(31);
  });

  it('keeps the aim from before the swing', () => {
    const { hits } = run(
      2600,
      (t) => bump(t, 1300, 400, -260) + bump(t, 1740, 260, 600),
      (t) => bump(t, 100, 900, -30) + bump(t, 1300, 400, 180),
    );
    expect(hits).toHaveLength(1);
    expect(hits[0].yaw).toBeGreaterThan(12);
    expect(hits[0].yaw).toBeLessThan(24);
  });

  it('a steady or trembling hand does nothing', () => {
    expect(run(4000, (t) => Math.sin(t / 60) * 60).hits).toHaveLength(0);
  });
});

describe('the finger', () => {
  it('pulls back like a sling', () => {
    const straight = slingshot(0, 160, 160);
    expect(straight?.power).toBe(1);
    expect(straight?.yaw).toBeCloseTo(0);
    expect(slingshot(-60, 100, 200)!.yaw).toBeGreaterThan(20);
    expect(slingshot(3, 5, 160)).toBeNull();
    expect(slingshot(0, -90, 160)).toBeNull();
  });
});
