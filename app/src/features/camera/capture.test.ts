import { describe, expect, it } from 'vitest';
import { aspectOf, captureSize, cropTo, pickVideoType } from './capture';
import { pickCameras } from './streams';

describe('captureSize', () => {
  it('caps the longest side and keeps the shape', () => {
    expect(captureSize(3840, 2160)).toEqual({ w: 1920, h: 1080 });
    expect(captureSize(2160, 3840)).toEqual({ w: 1080, h: 1920 });
  });

  it('never enlarges', () => {
    expect(captureSize(720, 1280)).toEqual({ w: 720, h: 1280 });
  });
});

describe('cropTo', () => {
  it('cuts the centre to the format, at full resolution', () => {
    expect(cropTo(1080, 1920, aspectOf('3:4', false))).toEqual({ x: 0, y: 240, w: 1080, h: 1440 });
    expect(cropTo(1080, 1920, aspectOf('9:16', false))).toEqual({ x: 0, y: 0, w: 1080, h: 1920 });
    expect(cropTo(1080, 1920, 1)).toEqual({ x: 0, y: 420, w: 1080, h: 1080 });
  });

  it('handles a landscape camera on a tall and on a wide screen', () => {
    expect(cropTo(1280, 720, aspectOf('3:4', false))).toEqual({ x: 370, y: 0, w: 540, h: 720 });
    expect(cropTo(1280, 720, aspectOf('3:4', true))).toEqual({ x: 160, y: 0, w: 960, h: 720 });
  });
});

describe('pickVideoType', () => {
  it('prefers mp4, falls back to webm, then to the browser default', () => {
    expect(pickVideoType(() => true)).toContain('video/mp4');
    expect(pickVideoType((t) => t.startsWith('video/webm'))).toBe('video/webm;codecs=vp8,opus');
    expect(pickVideoType(() => false)).toBeUndefined();
  });
});

describe('pickCameras', () => {
  const cam = (n: number, facing: string) => ({ kind: 'videoinput' as const, deviceId: `id${n}`, label: `camera ${n}, facing ${facing}` });

  it('takes the lowest number each way, whatever the order', () => {
    expect(pickCameras([cam(3, 'front'), cam(2, 'back'), cam(1, 'front'), cam(0, 'back')])).toEqual({ environment: 'id0', user: 'id1' });
    expect(pickCameras([{ ...cam(0, 'back'), label: 'camera2 0, facing back' }])).toEqual({ environment: 'id0', user: undefined });
  });

  it('leaves the choice to the browser when there are no names', () => {
    expect(pickCameras([{ ...cam(0, 'back'), label: '' }, { ...cam(1, 'front'), label: 'Integrated Webcam' }])).toEqual({ environment: undefined, user: undefined });
  });
});
