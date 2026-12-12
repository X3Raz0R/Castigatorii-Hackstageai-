import { expect, test } from 'vitest';
import { fill } from '../src/fill.ts';

test.each([9 / 16, 0.75, 1, 4 / 3, 16 / 9, 2.6, 0.4])('a photo of aspect %f covers the ring, keeps its shape and shows its upper middle', (a) => {
  const { w, h, y } = fill(a);
  expect(w / h).toBeCloseTo(a);
  expect(w / 2).toBeGreaterThanOrEqual(1);
  expect(y + h / 2).toBeGreaterThanOrEqual(1 - 1e-9);
  expect(y - h / 2).toBeLessThanOrEqual(-1 + 1e-9);
  // Never looks lower than the middle.
  expect(y).toBeLessThanOrEqual(1e-9);
});
