import { describe, expect, it } from 'vitest';
import { People } from '../src/mirror/people.ts';
import type { Body } from '../src/mirror/types.ts';

/** Someone upright in the middle of the picture; `half` and `tilt`: the shoulder line as the camera sees it. */
function body(half: number, tilt: number): Body {
  const pose = new Float32Array(33 * 4);
  const put = (i: number, x: number, y: number): void => pose.set([x, y, 0, 1], i * 4);
  for (let i = 0; i < 33; i++) put(i, 0.5, 0.6);
  put(0, 0.5, 0.3);
  put(7, 0.53, 0.3);
  put(8, 0.47, 0.3);
  put(11, 0.5 + half, 0.45 + tilt);
  put(12, 0.5 - half, 0.45 - tilt);
  put(23, 0.5 + half, 0.75);
  put(24, 0.5 - half, 0.75);
  return { pose, shirtLight: 0.5, late: 0 };
}

const meet = (b: () => Body) => {
  const people = new People();
  for (let i = 0; i < 10; i++) people.update([b()], [], 0.05);
  return people.list[0];
};

describe('a shirt on a body', () => {
  it('hangs straight on someone seen from the side', () => {
    const { side, down } = meet(() => body(0.012, 0.03));
    // Not along the steep stub that is left of the shoulder line.
    expect(Math.abs(side[1] / side[0])).toBeLessThan(0.2);
    expect(Math.abs(side[0] * down[0] + side[1] * down[1])).toBeLessThan(0.01);
    expect(side[0]).toBeGreaterThan(0.1);
  });

  it('leans with the shoulders of someone seen from the front', () => {
    const { side } = meet(() => body(0.12, 0.03));
    expect(Math.abs(side[1] / side[0])).toBeCloseTo(0.25, 1);
  });
});
