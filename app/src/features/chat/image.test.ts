import { describe, expect, it } from 'vitest';
import { PHOTO_MAX_PX, THUMB_PX, fitWithin } from './image';

describe('fitWithin', () => {
  it('scales the longer side down to the limit and keeps the aspect ratio', () => {
    expect(fitWithin(1920, 1080, PHOTO_MAX_PX)).toEqual({ w: 1280, h: 720 });
    expect(fitWithin(1080, 1920, PHOTO_MAX_PX)).toEqual({ w: 720, h: 1280 });
    expect(fitWithin(4000, 3000, PHOTO_MAX_PX)).toEqual({ w: 1280, h: 960 });
  });

  it('never upscales', () => {
    expect(fitWithin(640, 480, PHOTO_MAX_PX)).toEqual({ w: 640, h: 480 });
    expect(fitWithin(1280, 1280, PHOTO_MAX_PX)).toEqual({ w: 1280, h: 1280 });
  });

  it('makes thumbnails of about 24 px', () => {
    expect(fitWithin(1280, 720, THUMB_PX)).toEqual({ w: 24, h: 14 });
    expect(fitWithin(720, 1280, THUMB_PX)).toEqual({ w: 14, h: 24 });
  });

  it('never returns a zero or fractional size', () => {
    expect(fitWithin(5000, 3, 24)).toEqual({ w: 24, h: 1 });
    expect(fitWithin(0, 0, 24)).toEqual({ w: 1, h: 1 });
    expect(fitWithin(Number.NaN, 100, 24)).toEqual({ w: 1, h: 24 });
    const odd = fitWithin(1333, 777, 1280);
    expect(Number.isInteger(odd.w) && Number.isInteger(odd.h)).toBe(true);
  });
});
