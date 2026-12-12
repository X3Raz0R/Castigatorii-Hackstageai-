import { describe, expect, it } from 'vitest';
import {
  PUBLISH_AUDIO_BITRATE,
  PUBLISH_VIDEO,
  PUBLISH_VIDEO_LOW,
  RECONNECT_MAX_DELAY_MS,
  publishPlanFor,
  reconnectDelayMs,
  subscribePlanFor,
  videoPausedFor,
  wantsTrack,
} from './presets';

describe('subscription ramp and filter', () => {
  it('starts an online viewer on the lowest layer until ramped', () => {
    expect(subscribePlanFor('online', false, false)).toEqual({ video: true, quality: 'low' });
    expect(subscribePlanFor('online', false, true)).toEqual({ video: true, quality: 'high' });
  });

  it('downloads only the shown publisher, and its audio only when audible', () => {
    const plan = subscribePlanFor('online');
    expect(wantsTrack('stagecam:a', 'video', plan, { identityPrefix: 'stagecam:' })).toBe(true);
    expect(wantsTrack('portal:caller', 'audio', plan, { identityPrefix: 'kiosk:' })).toBe(false);
    expect(wantsTrack('stagecam:a', 'audio', plan, { audio: false })).toBe(false);
    expect(wantsTrack('user:x', 'audio', plan)).toBe(true);
    expect(wantsTrack('user:x', 'video', subscribePlanFor('weak'))).toBe(false);
  });
});

describe('publish presets', () => {
  it('caps the camera at about 360p / 15 fps / 250 kbps with a 180p layer', () => {
    expect(PUBLISH_VIDEO).toMatchObject({ height: 360, maxFramerate: 15 });
    expect(PUBLISH_VIDEO.maxBitrate).toBeLessThanOrEqual(250_000);
    expect(PUBLISH_VIDEO_LOW.height).toBe(180);
    expect(PUBLISH_VIDEO_LOW.maxBitrate).toBeLessThan(PUBLISH_VIDEO.maxBitrate);
    expect(PUBLISH_AUDIO_BITRATE).toBe(24_000);
  });
});

describe('subscribePlanFor', () => {
  it('takes full video when online', () => {
    expect(subscribePlanFor('online')).toEqual({ video: true, quality: 'high' });
    expect(subscribePlanFor('online', true)).toEqual({ video: true, quality: 'high' });
  });

  it('never pulls video on a weak link unless the user asks', () => {
    expect(subscribePlanFor('weak')).toEqual({ video: false, quality: 'low' });
  });

  it('loads only the lowest layer when forced on a weak link', () => {
    expect(subscribePlanFor('weak', true)).toEqual({ video: true, quality: 'low' });
  });

  it('pulls nothing while offline, even when forced', () => {
    expect(subscribePlanFor('offline').video).toBe(false);
    expect(subscribePlanFor('offline', true).video).toBe(false);
  });
});

describe('publishPlanFor', () => {
  it('falls back to audio on a weak link', () => {
    expect(publishPlanFor('online')).toEqual({ video: true, quality: 'high' });
    expect(publishPlanFor('weak')).toEqual({ video: false, quality: 'low' });
    expect(publishPlanFor('weak', true)).toEqual({ video: true, quality: 'low' });
    expect(publishPlanFor('offline', true).video).toBe(false);
  });
});

describe('videoPausedFor', () => {
  it('mirrors the subscribe plan', () => {
    expect(videoPausedFor('online')).toBe(false);
    expect(videoPausedFor('weak')).toBe(true);
    expect(videoPausedFor('weak', true)).toBe(false);
    expect(videoPausedFor('offline')).toBe(true);
  });
});

const mid = (): number => 0.5;

describe('reconnectDelayMs', () => {
  it('jitters each step by at most 20 %', () => {
    expect(reconnectDelayMs(4, () => 0)).toBe(RECONNECT_MAX_DELAY_MS * 0.8);
    expect(reconnectDelayMs(4, () => 1)).toBe(RECONNECT_MAX_DELAY_MS * 1.2);
  });

  it('backs off and then keeps trying forever', () => {
    expect(reconnectDelayMs(0, mid)).toBe(300);
    expect(reconnectDelayMs(1, mid)).toBe(1_000);
    expect(reconnectDelayMs(3, mid)).toBe(4_000);
    expect(reconnectDelayMs(4, mid)).toBe(RECONNECT_MAX_DELAY_MS);
    expect(reconnectDelayMs(500, mid)).toBe(RECONNECT_MAX_DELAY_MS);
  });

  it('tolerates odd input', () => {
    expect(reconnectDelayMs(-2, mid)).toBe(300);
    expect(reconnectDelayMs(1.7, mid)).toBe(1_000);
  });
});
