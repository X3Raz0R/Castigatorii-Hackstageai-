/** Waveform maths for voice notes. Pure: no DOM, no audio APIs. */

/** `MessageBody.voice.waveform` always carries this many peaks. */
export const PEAK_COUNT = 32;

/**
 * Reduces any number of amplitude samples (PCM in −1..1, or live levels in 0..1)
 * to `count` peaks in 0..1, normalised so the loudest bucket is 1.
 * Silence, or no samples at all, gives a flat line of zeros.
 */
export function computePeaks(samples: ArrayLike<number>, count: number = PEAK_COUNT): number[] {
  const n = Math.max(1, Math.floor(count));
  const peaks = new Array<number>(n).fill(0);
  const len = samples.length;
  if (len === 0) return peaks;

  let loudest = 0;
  for (let i = 0; i < n; i += 1) {
    // Fewer samples than buckets: neighbouring buckets share a sample.
    const start = Math.min(len - 1, Math.floor((i * len) / n));
    const end = Math.min(len, Math.max(start + 1, Math.floor(((i + 1) * len) / n)));
    let peak = 0;
    for (let j = start; j < end; j += 1) {
      const v = Math.abs(samples[j]);
      if (v > peak) peak = v;
    }
    // NaN from a broken decoder must not poison the whole waveform.
    peaks[i] = Number.isFinite(peak) ? peak : 0;
    if (peaks[i] > loudest) loudest = peaks[i];
  }
  if (loudest <= 0) return peaks;
  return peaks.map((p) => Math.round(Math.min(1, p / loudest) * 100) / 100);
}

/**
 * Loudness (RMS, 0..1) of one analyser frame of unsigned 8-bit time-domain
 * data, where 128 is silence. Drives the live waveform while recording.
 */
export function levelOf(frame: ArrayLike<number>): number {
  const len = frame.length;
  if (len === 0) return 0;
  let sum = 0;
  for (let i = 0; i < len; i += 1) {
    const v = (frame[i] - 128) / 128;
    sum += v * v;
  }
  // Speech rarely exceeds an RMS of ~0.35; stretch it so the bars use their full height.
  return Math.min(1, Math.sqrt(sum / len) * 2.8);
}

/** Peaks as received over the wire: always `count` finite values in 0..1, whatever was sent. */
export function sanitisePeaks(waveform: readonly number[] | undefined, count: number = PEAK_COUNT): number[] {
  if (!waveform || waveform.length === 0) return new Array<number>(count).fill(0);
  const clean = waveform.map((v) => (Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0));
  if (clean.length === count) return clean;
  const out = new Array<number>(count);
  for (let i = 0; i < count; i += 1) {
    out[i] = clean[Math.min(clean.length - 1, Math.floor((i * clean.length) / count))];
  }
  return out;
}
