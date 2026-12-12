import { describe, expect, it } from 'vitest';
import { NO_MEDIA, estimateMediaBytes, formatDuration, talkTimeMs } from './summary';

describe('formatDuration', () => {
  it('formats minutes and seconds', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(7_900)).toBe('0:07');
    expect(formatDuration(754_000)).toBe('12:34');
  });

  it('adds hours only when needed', () => {
    expect(formatDuration(3_723_000)).toBe('1:02:03');
  });

  it('never goes negative or NaN', () => {
    expect(formatDuration(-5)).toBe('0:00');
    expect(formatDuration(Number.NaN)).toBe('0:00');
  });
});

describe('talkTimeMs', () => {
  it('is zero for a call that never connected', () => {
    expect(talkTimeMs({ endedAt: 5000 }, 9000)).toBe(0);
  });

  it('runs to now while live and stops at the end', () => {
    expect(talkTimeMs({ liveAt: 1000 }, 4000)).toBe(3000);
    expect(talkTimeMs({ liveAt: 1000, endedAt: 2500 }, 9000)).toBe(1500);
  });

  it('survives a clock that went backwards', () => {
    expect(talkTimeMs({ liveAt: 5000 }, 1000)).toBe(0);
  });
});

describe('estimateMediaBytes', () => {
  it('is zero with no media', () => {
    expect(estimateMediaBytes(NO_MEDIA)).toBe(0);
  });

  it('a minute of audio costs about half a megabyte', () => {
    const bytes = estimateMediaBytes({ audio: 60, videoUp: 0, videoDown: 0 });
    expect(bytes).toBe(480_000);
  });

  it('video dominates and each direction counts on its own', () => {
    const audio = estimateMediaBytes({ audio: 60, videoUp: 0, videoDown: 0 });
    const oneWay = estimateMediaBytes({ audio: 60, videoUp: 60, videoDown: 0 });
    const twoWay = estimateMediaBytes({ audio: 60, videoUp: 60, videoDown: 60 });
    expect(oneWay - audio).toBe(1_500_000);
    expect(twoWay - oneWay).toBe(1_500_000);
  });

  it('ignores negative input', () => {
    expect(estimateMediaBytes({ audio: -3, videoUp: -1, videoDown: -1 })).toBe(0);
  });
});
