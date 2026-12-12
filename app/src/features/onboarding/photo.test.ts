import { describe, expect, it } from 'vitest';
import { ENCODE_LADDER, PHOTO_BUDGET_BYTES, PHOTO_SIZE, dataUrlBytes, fitToBudget, squareCrop } from './photo';
import type { EncodeStep } from './photo';

/** A fake encoder whose output size depends on area × quality, like a real JPEG roughly does. */
function fakeEncoder(bytesPerUnit: number, calls: EncodeStep[] = []) {
  return (step: EncodeStep): string => {
    calls.push(step);
    const payload = Math.round(step.size * step.size * step.quality * bytesPerUnit);
    return `data:image/jpeg;base64,${'A'.repeat(payload)}`;
  };
}

describe('photo budget', () => {
  it('is the contract: 96 px, 6 KB', () => {
    expect(PHOTO_SIZE).toBe(96);
    expect(PHOTO_BUDGET_BYTES).toBe(6144);
    expect(ENCODE_LADDER[0].size).toBe(PHOTO_SIZE);
  });

  it('counts the whole data URL, header included', () => {
    expect(dataUrlBytes('data:image/jpeg;base64,AAAA')).toBe(27);
  });

  it('keeps the first step when it already fits', () => {
    const calls: EncodeStep[] = [];
    const fitted = fitToBudget(fakeEncoder(0.5, calls));
    expect(fitted?.step).toEqual(ENCODE_LADDER[0]);
    expect(calls).toHaveLength(1);
  });

  it('lowers quality before it lowers resolution', () => {
    // 96² × 0.82 × 1.0 ≈ 7557 B: too big. 96² × 0.62 ≈ 5714 B: fits.
    const fitted = fitToBudget(fakeEncoder(1.0));
    expect(fitted?.step).toEqual({ size: 96, quality: 0.62 });
    expect(fitted!.bytes).toBeLessThanOrEqual(PHOTO_BUDGET_BYTES);
  });

  it('shrinks the image for a very busy photo', () => {
    const fitted = fitToBudget(fakeEncoder(3.2));
    expect(fitted).not.toBeNull();
    expect(fitted!.step.size).toBeLessThan(96);
    expect(fitted!.bytes).toBeLessThanOrEqual(PHOTO_BUDGET_BYTES);
  });

  it('never returns something over budget', () => {
    for (const k of [0.1, 0.7, 1.3, 2.1, 4, 8]) {
      const fitted = fitToBudget(fakeEncoder(k));
      if (fitted) expect(fitted.bytes).toBeLessThanOrEqual(PHOTO_BUDGET_BYTES);
    }
  });

  it('gives up with null when nothing fits', () => {
    const calls: EncodeStep[] = [];
    expect(fitToBudget(fakeEncoder(50, calls))).toBeNull();
    expect(calls).toHaveLength(ENCODE_LADDER.length);
  });

  it('skips steps the encoder could not produce', () => {
    const fitted = fitToBudget((step) => (step.quality > 0.7 ? '' : 'data:image/jpeg;base64,AA'));
    expect(fitted?.step).toEqual({ size: 96, quality: 0.62 });
  });

  it('honours a custom budget', () => {
    const fitted = fitToBudget(fakeEncoder(0.5), 2000);
    expect(fitted!.bytes).toBeLessThanOrEqual(2000);
  });

  it('has a ladder that only ever gets smaller', () => {
    for (let i = 1; i < ENCODE_LADDER.length; i++) {
      const prev = ENCODE_LADDER[i - 1];
      const step = ENCODE_LADDER[i];
      expect(step.size).toBeLessThanOrEqual(prev.size);
      expect(step.size * step.size * step.quality).toBeLessThan(prev.size * prev.size * prev.quality);
    }
  });
});

describe('squareCrop', () => {
  it('centres a landscape frame', () => {
    expect(squareCrop(1280, 720)).toEqual({ sx: 280, sy: 0, side: 720 });
  });

  it('biases a portrait frame towards the top, where the face is', () => {
    const crop = squareCrop(720, 1280);
    expect(crop.side).toBe(720);
    expect(crop.sx).toBe(0);
    expect(crop.sy).toBeGreaterThan(0);
    expect(crop.sy).toBeLessThan((1280 - 720) / 2);
    expect(crop.sy + crop.side).toBeLessThanOrEqual(1280);
  });

  it('is the identity for a square and safe for an empty source', () => {
    expect(squareCrop(500, 500)).toEqual({ sx: 0, sy: 0, side: 500 });
    expect(squareCrop(0, 0)).toEqual({ sx: 0, sy: 0, side: 0 });
  });
});
