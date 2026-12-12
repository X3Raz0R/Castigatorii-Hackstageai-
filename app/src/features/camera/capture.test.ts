import { describe, expect, it } from 'vitest';
import { captureSize, pickVideoType } from './capture';

describe('captureSize', () => {
  it('caps the longest side and keeps the shape', () => {
    expect(captureSize(3840, 2160)).toEqual({ w: 1920, h: 1080 });
    expect(captureSize(2160, 3840)).toEqual({ w: 1080, h: 1920 });
  });

  it('never enlarges', () => {
    expect(captureSize(720, 1280)).toEqual({ w: 720, h: 1280 });
  });
});

describe('pickVideoType', () => {
  it('prefers mp4, falls back to webm, then to the browser default', () => {
    expect(pickVideoType(() => true)).toContain('video/mp4');
    expect(pickVideoType((t) => t.startsWith('video/webm'))).toBe('video/webm;codecs=vp8,opus');
    expect(pickVideoType(() => false)).toBeUndefined();
  });
});
