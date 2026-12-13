import { describe, expect, it } from 'vitest';
import { handsOf, NO_HAND, People, sights, THEIR_HAND } from '../src/mirror/people.ts';
import type { Body, Face } from '../src/mirror/types.ts';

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

/** A face looking at the camera; places in the picture, 0..1, y down. */
const face = (x: number, y: number, size = 0.1, more: Partial<Face> = {}): Face => ({
  x, y, size, eyeX: x, eyeY: y - size * 0.2, eyeSpan: size * 0.5, yaw: 0, pitch: 0, roll: 0, mouth: 0, blinkL: 0, blinkR: 0, smile: 0, shirtLight: 0.5, late: 0, ...more,
});

describe('glasses on a face', () => {
  it('sit on the eyes and do not shrink when the head turns', () => {
    const people = new People();
    for (let i = 0; i < 10; i++) people.update([], [face(0.4, 0.3)], 0.033);
    const { head } = people.list[0];
    expect(head.eyeX).toBeCloseTo(0.2, 3);
    expect(head.eyeY).toBeCloseTo(0.44, 3);
    expect(head.eyeR).toBeCloseTo(0.1, 3);
    for (let i = 0; i < 60; i++) people.update([], [face(0.4, 0.3, 0.1, { yaw: 0.8, eyeSpan: 0.05 * Math.cos(0.8) })], 0.033);
    expect(people.list[0].head.eyeR).toBeCloseTo(0.1, 3);
  });

  it('keep up with a head that moves, and sit still on one that does not', () => {
    const people = new People();
    let worst = 0;
    for (let i = 0; i < 60; i++) {
      // Half the mirror in a second.
      const x = 0.2 + i * 0.008;
      people.update([], [face(x, 0.3)], 0.033);
      if (i > 10) worst = Math.max(worst, Math.abs(people.list[0].head.eyeX - (1 - 2 * x)));
    }
    expect(worst).toBeLessThan(0.006);
    let shake = 0;
    let last = 0;
    for (let i = 0; i < 60; i++) {
      people.update([], [face(0.672 + (i % 2 ? 0.0006 : -0.0006), 0.3)], 0.033);
      if (i > 20) shake = Math.max(shake, Math.abs(people.list[0].head.eyeX - last));
      last = people.list[0].head.eyeX;
    }
    // The reading itself jumps 0.0024 to and fro.
    expect(shake).toBeLessThan(0.001);
  });

  it('are gone soon after the face is, though the body stays', () => {
    const people = new People();
    const seen = (f: Face[], s: number): number => {
      for (let t = 0; t < s - 0.001; t += 0.025) people.update([body(0.12, 0)], [...f], 0.025);
      return people.list[0].head.eyes;
    };
    expect(seen([face(0.5, 0.3)], 0.5)).toBe(1);
    expect(seen([], 0.15)).toBe(1);
    expect(seen([], 0.25)).toBe(0);
    expect(people.list[0].missing).toBe(0);
    // Back again somewhere else: there at once, not sliding over.
    people.update([body(0.12, 0)], [face(0.53, 0.3)], 0.025);
    expect(people.list[0].head.eyeX).toBeCloseTo(-0.06, 3);
  });

  it('do not stay because the same old reading is handed over again', () => {
    const people = new People();
    const old = [face(0.5, 0.3)];
    for (let i = 0; i < 30; i++) people.update([body(0.12, 0)], old, 0.033);
    expect(people.list[0].head.eyes).toBe(0);
  });
});

/** Places in the picture: nose, shoulders, hips. */
function at(nose: [number, number], sh: [number, number, number, number], hip: [number, number, number, number], hipsSeen = 1): Body {
  const pose = new Float32Array(33 * 4);
  const put = (i: number, x: number, y: number, v = 1): void => pose.set([x, y, 0, v], i * 4);
  const ear = Math.hypot(sh[0] - sh[2], sh[1] - sh[3]) * 0.22;
  for (let i = 0; i < 33; i++) put(i, ...nose);
  put(7, nose[0] + ear, nose[1]);
  put(8, nose[0] - ear, nose[1]);
  put(11, sh[0], sh[1]);
  put(12, sh[2], sh[3]);
  put(23, hip[0], hip[1], hipsSeen);
  put(24, hip[2], hip[3], hipsSeen);
  return { pose, shirtLight: 0.5, late: 0 };
}

describe('who is in the picture', () => {
  // Read from the film neon.mp4: someone close to the camera, hips below the picture.
  const near = at([0.63, 0.11], [0.92, 0.33, 0.38, 0.35], [0.85, 1.22, 0.5, 1.2], 0.1);

  it('a smaller body found inside a big one is nobody', () => {
    for (const second of [
      at([0.55, 0.06], [0.69, 0.12, 0.37, 0.15], [0.64, 0.39, 0.48, 0.41]),
      at([0.62, 0.14], [0.55, 0.09, 0.61, 0.06], [0.53, -0.23, 0.58, -0.24], 0.1),
      at([0.76, 0.47], [0.83, 0.47, 0.71, 0.52], [0.86, 0.62, 0.78, 0.64]),
    ]) {
      const seen = sights([second, near], []);
      expect(seen).toHaveLength(1);
      expect(seen[0].body).toBe(near);
    }
  });

  it('the face goes to the real body, not to the one inside it', () => {
    const seen = sights([at([0.64, 0.1], [0.77, 0.29, 0.5, 0.29], [0.71, 0.81, 0.51, 0.81]), near], [face(0.63, 0.1, 0.12)]);
    expect(seen).toHaveLength(1);
    expect(seen[0].body).toBe(near);
    expect(seen[0].face).not.toBeNull();
  });

  const front = at([0.5, 0.3], [0.65, 0.5, 0.35, 0.5], [0.6, 0.95, 0.4, 0.95]);

  it('two people side by side, and one looking over the shoulder of the other, are two', () => {
    expect(sights([front, at([0.78, 0.3], [0.93, 0.5, 0.63, 0.5], [0.88, 0.95, 0.68, 0.95])], [])).toHaveLength(2);
    expect(sights([front, at([0.71, 0.25], [0.83, 0.42, 0.59, 0.42], [0.79, 0.8, 0.63, 0.8])], [])).toHaveLength(2);
  });

  it('a child in front of a parent counts when its face is seen', () => {
    const child = at([0.5, 0.6], [0.58, 0.72, 0.42, 0.72], [0.56, 0.95, 0.44, 0.95]);
    expect(sights([front, child], [face(0.5, 0.3, 0.08), face(0.5, 0.6, 0.06)])).toHaveLength(2);
  });
});

describe('hands the hand model finds', () => {
  // Two people a little apart, shoulders 0.5 wide; their guessed hands up beside their heads.
  const left = { hands: [{ x: -0.8, y: 0.5 }, { x: -0.3, y: 0.5 }], width: 0.5 };
  const right = { hands: [{ x: 0.3, y: 0.5 }, { x: 0.8, y: 0.5 }], width: 0.5 };

  it('go to the person and side whose guessed hand is nearest', () => {
    expect(handsOf([{ x: 0.75, y: 0.6 }, { x: -0.25, y: 0.55 }], [left, right])).toEqual([[NO_HAND, 1], [NO_HAND, 0]]);
  });

  it('two hands both nearest one side go one there and one to the other side', () => {
    expect(handsOf([{ x: -0.3, y: 0.5 }, { x: -0.35, y: 0.5 }], [left])).toEqual([[1, 0]]);
  });

  it('a hand far from every guess is nobody\'s', () => {
    expect(handsOf([{ x: 0, y: -0.5 }], [left, right])).toEqual([[NO_HAND, NO_HAND], [NO_HAND, NO_HAND]]);
  });

  it('a side whose only near hand went to its other side gets none, not a second product', () => {
    // Both guesses fell on the one hand the model sees: the other hand is hidden.
    const both = { hands: [{ x: 0, y: 0.5 }, { x: 0.05, y: 0.5 }], width: 0.5 };
    expect(handsOf([{ x: 0.06, y: 0.5 }], [both])).toEqual([[THEIR_HAND, 0]]);
  });
});
