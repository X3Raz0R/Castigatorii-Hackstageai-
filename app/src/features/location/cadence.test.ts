import { describe, expect, it } from 'vitest';
import {
  LOCATION_INTERVAL_BACKGROUND_MS,
  LOCATION_INTERVAL_IDLE_MS,
  LOCATION_INTERVAL_MOVING_MS,
} from '@shared/contracts';
import { metresToLngLat } from '@/lib/geo';
import {
  acceptDuringWarmup,
  angleDiff,
  createCadence,
  hasMoved,
  headingFromOrientation,
  intervalFor,
  isValidRaw,
  moveThreshold,
  pickHeading,
  toFix,
} from './cadence';
import type { RawFix } from './cadence';

const ORIGIN = { lat: 43.964672, lng: 28.643956 };

function at(eastM: number, northM = 0, acc = 8): { lat: number; lng: number; acc: number } {
  const [lng, lat] = metresToLngLat([ORIGIN.lng, ORIGIN.lat], eastM, northM);
  return { lat, lng, acc };
}

function raw(patch: Partial<RawFix> = {}): RawFix {
  return { ...ORIGIN, acc: 8, ts: 1_700_000_000_000, source: 'fg', ...patch };
}

describe('movement', () => {
  it('needs more than about 5 m with a good fix', () => {
    expect(hasMoved(at(0), at(4), 8)).toBe(false);
    expect(hasMoved(at(0), at(6), 8)).toBe(true);
  });

  it('asks for more distance when the fix is noisy, up to a cap', () => {
    expect(moveThreshold(8)).toBe(5);
    expect(moveThreshold(24)).toBe(12);
    expect(moveThreshold(500)).toBe(20);
    expect(moveThreshold(Number.NaN)).toBe(20);
    expect(hasMoved(at(0), at(10), 30)).toBe(false);
    expect(hasMoved(at(0), at(16), 30)).toBe(true);
  });

  it('uses the contract intervals', () => {
    expect(intervalFor('foreground', true)).toBe(LOCATION_INTERVAL_MOVING_MS);
    expect(intervalFor('foreground', false)).toBe(LOCATION_INTERVAL_IDLE_MS);
    expect(intervalFor('background', true)).toBe(LOCATION_INTERVAL_BACKGROUND_MS);
    expect(intervalFor('background', false)).toBe(LOCATION_INTERVAL_BACKGROUND_MS);
  });
});

describe('cadence', () => {
  it('publishes the first fix immediately', () => {
    const c = createCadence();
    expect(c.due(0, 'foreground', at(0))).toBe(true);
    expect(c.due(0, 'background', at(0))).toBe(true);
  });

  it('publishes every 5 s while moving', () => {
    const c = createCadence();
    c.mark(1000, at(0));
    expect(c.due(3000, 'foreground', at(30))).toBe(false);
    expect(c.due(6000, 'foreground', at(30))).toBe(true);
  });

  it('heartbeats every 20 s while standing still', () => {
    const c = createCadence();
    c.mark(0, at(0));
    expect(c.due(6000, 'foreground', at(2))).toBe(false);
    expect(c.due(19_000, 'foreground', at(2))).toBe(false);
    expect(c.due(20_000, 'foreground', at(2))).toBe(true);
  });

  it('tolerates fixes that land just before the interval', () => {
    const c = createCadence();
    c.mark(0, at(0));
    expect(c.due(4800, 'foreground', at(30))).toBe(true);
    expect(c.due(4500, 'foreground', at(30))).toBe(false);
  });

  it('pings once a minute from the background, moving or not', () => {
    const c = createCadence();
    c.mark(0, at(0));
    expect(c.due(30_000, 'background', at(200))).toBe(false);
    expect(c.due(59_800, 'background', at(0))).toBe(true);
    expect(c.due(61_000, 'background', at(200))).toBe(true);
  });

  it('measures movement from the last published position, not the last seen one', () => {
    const c = createCadence();
    c.mark(0, at(0));
    // Drifting 2 m at a time never counts as moving on its own, but adds up.
    expect(c.due(5000, 'foreground', at(2))).toBe(false);
    expect(c.due(5000, 'foreground', at(4))).toBe(false);
    expect(c.due(5000, 'foreground', at(6))).toBe(true);
  });

  it('reset makes the next fix go out at once', () => {
    const c = createCadence();
    c.mark(0, at(0));
    expect(c.due(100, 'foreground', at(0))).toBe(false);
    c.reset();
    expect(c.due(100, 'foreground', at(0))).toBe(true);
  });
});

describe('validity', () => {
  it('rejects impossible coordinates', () => {
    expect(isValidRaw(raw())).toBe(true);
    expect(isValidRaw(raw({ lat: 91 }))).toBe(false);
    expect(isValidRaw(raw({ lng: -181 }))).toBe(false);
    expect(isValidRaw(raw({ lat: Number.NaN }))).toBe(false);
    expect(isValidRaw(raw({ lat: 0, lng: 0 }))).toBe(false);
  });

  it('drops coarse fixes only while the GPS warms up', () => {
    expect(acceptDuringWarmup(raw({ acc: 900 }), 0, 3000)).toBe(false);
    expect(acceptDuringWarmup(raw({ acc: 40 }), 0, 3000)).toBe(true);
    expect(acceptDuringWarmup(raw({ acc: 900 }), 0, 12_000)).toBe(true);
  });
});

describe('heading', () => {
  it('measures the short way round', () => {
    expect(angleDiff(350, 10)).toBe(20);
    expect(angleDiff(10, 350)).toBe(20);
    expect(angleDiff(90, 270)).toBe(180);
    expect(angleDiff(-10, 350)).toBe(0);
  });

  it('turns an absolute alpha into a clockwise compass heading', () => {
    expect(headingFromOrientation({ alpha: 0, absolute: true })).toBe(0);
    expect(headingFromOrientation({ alpha: 90, absolute: true })).toBe(270);
    expect(headingFromOrientation({ alpha: 270, absolute: true })).toBe(90);
    expect(headingFromOrientation({ alpha: 90, absolute: true }, 90)).toBe(0);
  });

  it('ignores orientation that is not referenced to north', () => {
    expect(headingFromOrientation({ alpha: 120, absolute: false })).toBeUndefined();
    expect(headingFromOrientation({ alpha: 120 })).toBeUndefined();
    expect(headingFromOrientation({ alpha: null, absolute: true })).toBeUndefined();
  });

  it('prefers the Safari compass value', () => {
    expect(headingFromOrientation({ alpha: 10, webkitCompassHeading: 123 })).toBe(123);
  });

  it('uses a fresh compass, then a walking course, else nothing', () => {
    expect(pickHeading({ now: 5000, compass: 80, compassAt: 4000, gps: 200, speed: 2 })).toBe(80);
    expect(pickHeading({ now: 9000, compass: 80, compassAt: 4000, gps: 200, speed: 2 })).toBe(200);
    expect(pickHeading({ now: 9000, compass: 80, compassAt: 4000, gps: 200, speed: 0.2 })).toBeUndefined();
    expect(pickHeading({ now: 9000, gps: 200, speed: 0, gpsIsCompass: true })).toBe(200);
    expect(pickHeading({ now: 9000, gps: -1, speed: 3 })).toBeUndefined();
    expect(pickHeading({ now: 9000 })).toBeUndefined();
  });
});

describe('toFix', () => {
  it('builds a contract fix with optional fields only when known', () => {
    const fix = toFix('NIBI-7K3F', raw({ acc: 12.34 }), { now: 1_700_000_005_000 });
    expect(fix).toEqual({ userId: 'NIBI-7K3F', lat: ORIGIN.lat, lng: ORIGIN.lng, acc: 12.3, ts: 1_700_000_000_000 });
    expect('heading' in fix).toBe(false);
    expect('battery' in fix).toBe(false);
  });

  it('rounds and clamps heading and battery', () => {
    const fix = toFix('NIBI-7K3F', raw(), { now: 1_700_000_005_000, heading: 361.4, battery: 104.2 });
    expect(fix.heading).toBe(1);
    expect(fix.battery).toBe(100);
  });

  it('never reports a time in the future or a missing accuracy', () => {
    const fix = toFix('NIBI-7K3F', raw({ ts: 2_000_000_000_000, acc: Number.NaN }), { now: 1_700_000_005_000 });
    expect(fix.ts).toBe(1_700_000_005_000);
    expect(fix.acc).toBe(255);
    expect(toFix('NIBI-7K3F', raw({ ts: 0 }), { now: 42 }).ts).toBe(42);
  });
});
