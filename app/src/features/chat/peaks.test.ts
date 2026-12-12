import { describe, expect, it } from 'vitest';
import { PEAK_COUNT, computePeaks, levelOf, sanitisePeaks } from './peaks';

describe('computePeaks', () => {
  it('always returns the requested number of peaks', () => {
    expect(computePeaks([])).toHaveLength(PEAK_COUNT);
    expect(computePeaks([0.5])).toHaveLength(PEAK_COUNT);
    expect(computePeaks(new Float32Array(48_000))).toHaveLength(PEAK_COUNT);
    expect(computePeaks([1, 2, 3], 8)).toHaveLength(8);
  });

  it('gives a flat line for silence and for no input', () => {
    expect(computePeaks([]).every((p) => p === 0)).toBe(true);
    expect(computePeaks(new Float32Array(1000)).every((p) => p === 0)).toBe(true);
  });

  it('takes the loudest absolute sample of each bucket', () => {
    // 4 buckets of 2 samples; negative samples count by magnitude.
    const peaks = computePeaks([0.1, -0.2, 0.4, 0.3, -0.8, 0.1, 0, 0.05], 4);
    expect(peaks).toEqual([0.25, 0.5, 1, 0.06]);
  });

  it('normalises so the loudest bucket is 1 and everything stays in 0..1', () => {
    const samples = new Float32Array(3200);
    for (let i = 0; i < samples.length; i += 1) samples[i] = Math.sin(i / 7) * 0.2 * (i / samples.length);
    const peaks = computePeaks(samples);
    expect(Math.max(...peaks)).toBe(1);
    expect(peaks.every((p) => p >= 0 && p <= 1)).toBe(true);
    // The signal gets louder over time, so the envelope must rise.
    expect(peaks[PEAK_COUNT - 1]).toBeGreaterThan(peaks[0]);
  });

  it('stretches a short input over all buckets instead of leaving gaps', () => {
    const peaks = computePeaks([0.2, 0.4], 4);
    expect(peaks).toEqual([0.5, 0.5, 1, 1]);
  });

  it('survives NaN samples', () => {
    const peaks = computePeaks([Number.NaN, 0.5, 0.25, Number.NaN], 2);
    expect(peaks.every((p) => Number.isFinite(p))).toBe(true);
    expect(Math.max(...peaks)).toBe(1);
  });

  it('works on live levels (0..1) as well as PCM', () => {
    const levels = [0, 0.1, 0.5, 0.9, 0.3, 0];
    const peaks = computePeaks(levels, 3);
    expect(peaks).toEqual([0.11, 1, 0.33]);
  });
});

describe('levelOf', () => {
  it('is 0 for silence (all 128) and for an empty frame', () => {
    expect(levelOf(new Uint8Array(256).fill(128))).toBe(0);
    expect(levelOf(new Uint8Array(0))).toBe(0);
  });

  it('grows with amplitude and is capped at 1', () => {
    const quiet = new Uint8Array(256).map((_, i) => 128 + (i % 2 ? 6 : -6));
    const loud = new Uint8Array(256).map((_, i) => 128 + (i % 2 ? 60 : -60));
    const clipped = new Uint8Array(256).map((_, i) => (i % 2 ? 255 : 0));
    expect(levelOf(quiet)).toBeGreaterThan(0);
    expect(levelOf(loud)).toBeGreaterThan(levelOf(quiet));
    expect(levelOf(clipped)).toBe(1);
  });
});

describe('sanitisePeaks', () => {
  it('passes a well-formed waveform through', () => {
    const good = Array.from({ length: PEAK_COUNT }, (_, i) => i / PEAK_COUNT);
    expect(sanitisePeaks(good)).toEqual(good);
  });

  it('fills in a missing or empty waveform', () => {
    expect(sanitisePeaks(undefined)).toHaveLength(PEAK_COUNT);
    expect(sanitisePeaks([]).every((p) => p === 0)).toBe(true);
  });

  it('clamps bad values and resamples a wrong length', () => {
    expect(sanitisePeaks([2, -1, Number.NaN, 0.5], 4)).toEqual([1, 0, 0, 0.5]);
    expect(sanitisePeaks([0.2, 0.8], 4)).toEqual([0.2, 0.2, 0.8, 0.8]);
    expect(sanitisePeaks([0.1, 0.2, 0.3, 0.4, 0.5, 0.6], 3)).toEqual([0.1, 0.3, 0.5]);
  });
});
