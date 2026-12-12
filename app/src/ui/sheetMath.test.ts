import { describe, expect, it } from 'vitest';
import { CLOSE, maxSheetHeight, pickStop, releaseVelocity, resolveDetents, rubber } from './sheetMath';

describe('resolveDetents', () => {
  it('converts percentages and px, sorted ascending', () => {
    expect(resolveDetents(['92%', '40%'], 800, 0)).toEqual([320, 736]);
    expect(resolveDetents([200, '50%'], 800, 0)).toEqual([200, 400]);
  });
  it('uses the measured height for auto and caps everything', () => {
    expect(resolveDetents(['auto'], 800, 310)).toEqual([310]);
    expect(resolveDetents(['auto'], 800, 5000)).toEqual([maxSheetHeight(800)]);
    expect(resolveDetents(['100%'], 800, 0)).toEqual([752]);
  });
  it('drops duplicates so there is never a zero-distance drag', () => {
    expect(resolveDetents(['auto', '50%'], 800, 400)).toEqual([400]);
  });
});

describe('releaseVelocity', () => {
  it('measures the last 100 ms only', () => {
    const samples = [
      { t: 0, y: 0 },
      { t: 900, y: 100 },
      { t: 950, y: 150 },
      { t: 1000, y: 200 },
    ];
    expect(releaseVelocity(samples, 1000)).toBeCloseTo(1);
  });
  it('is zero after a pause or with one sample', () => {
    expect(releaseVelocity([{ t: 0, y: 0 }, { t: 10, y: 50 }], 500)).toBe(0);
    expect(releaseVelocity([{ t: 0, y: 0 }], 0)).toBe(0);
  });
});

describe('pickStop', () => {
  // 800 px viewport, detents 320 and 736: y offsets are 416 (small) and 0 (large).
  const stops = [416, 0];
  const closedY = 768;

  it('snaps to the nearest detent on a slow release', () => {
    expect(pickStop({ y: 100, velocity: 0, stops, closedY, dismissible: true })).toBe(1);
    expect(pickStop({ y: 300, velocity: 0, stops, closedY, dismissible: true })).toBe(0);
  });
  it('lets a flick carry it to the next detent', () => {
    expect(pickStop({ y: 380, velocity: -1.2, stops, closedY, dismissible: true })).toBe(1);
    expect(pickStop({ y: 40, velocity: 1.2, stops, closedY, dismissible: true })).toBe(0);
  });
  it('closes when dragged or flicked past the smallest detent', () => {
    expect(pickStop({ y: 640, velocity: 0, stops, closedY, dismissible: true })).toBe(CLOSE);
    expect(pickStop({ y: 440, velocity: 1, stops, closedY, dismissible: true })).toBe(CLOSE);
  });
  it('never closes a non-dismissible sheet', () => {
    expect(pickStop({ y: 700, velocity: 2, stops, closedY, dismissible: false })).toBe(0);
  });
  it('a single-detent sheet returns to its detent on a small drag', () => {
    expect(pickStop({ y: 60, velocity: 0, stops: [0], closedY: 352, dismissible: true })).toBe(0);
    expect(pickStop({ y: 200, velocity: 0, stops: [0], closedY: 352, dismissible: true })).toBe(CLOSE);
  });
});

describe('rubber', () => {
  it('grows monotonically and stays under the limit', () => {
    expect(rubber(0)).toBe(0);
    expect(rubber(-10)).toBe(0);
    expect(rubber(20)).toBeGreaterThan(rubber(10));
    expect(rubber(10_000)).toBeLessThan(28);
  });
});
