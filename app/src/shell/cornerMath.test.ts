import { describe, expect, it } from 'vitest';
import { CORNER_PX, flickSpeed, pulledRadius, shouldOpen } from './cornerMath';

describe('corner pull', () => {
  it('follows the finger one to one outwards and resists inwards', () => {
    expect(pulledRadius(CORNER_PX, 140)).toBe(CORNER_PX + 140);
    const pushed = pulledRadius(CORNER_PX, -60);
    expect(pushed).toBeLessThan(CORNER_PX);
    expect(pushed).toBeGreaterThan(CORNER_PX - 20);
  });

  it('opens past 38% of the diagonal or with a flick, never when thrown back', () => {
    const diag = 894;
    expect(shouldOpen(diag * 0.39, 0, diag)).toBe(true);
    expect(shouldOpen(diag * 0.37, 0, diag)).toBe(false);
    expect(shouldOpen(CORNER_PX + 30, 1.2, diag)).toBe(true);
    expect(shouldOpen(diag * 0.6, -1.2, diag)).toBe(false);
  });

  it('measures only the last moments before release', () => {
    const samples = [0, 20, 40, 60, 80].map((t) => ({ t, d: t * 1.5 }));
    expect(flickSpeed(samples, 80)).toBeCloseTo(1.5);
    expect(flickSpeed(samples, 400)).toBe(0);
  });
});
