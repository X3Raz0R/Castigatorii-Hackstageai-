import { describe, expect, it } from 'vitest';
import type { LngLat, LocationFix } from '@shared/contracts';
import {
  bearing,
  boundsAround,
  destination,
  formatDistance,
  haversine,
  lerpAngle,
  lerpFix,
  lngLatToMetres,
  metresToLngLat,
  rectFootprint,
  walkMinutes,
} from './geo';

const NIBIRU: LngLat = [28.643956, 43.964672];

describe('geo', () => {
  it('measures distance', () => {
    expect(haversine(NIBIRU, NIBIRU)).toBe(0);
    // One degree of latitude is about 111.2 km.
    expect(haversine([0, 0], [0, 1])).toBeGreaterThan(111_000);
    expect(haversine([0, 0], [0, 1])).toBeLessThan(111_400);
  });

  it('projects metre offsets and back', () => {
    // NIBIRU Arena from the research file: 82 m west, 128 m south of the centre.
    const arena = metresToLngLat(NIBIRU, -82, -128);
    expect(arena[0]).toBeCloseTo(28.64293, 4);
    expect(arena[1]).toBeCloseTo(43.96352, 4);
    const back = lngLatToMetres(NIBIRU, arena);
    expect(back.east).toBeCloseTo(-82, 6);
    expect(back.north).toBeCloseTo(-128, 6);
    expect(haversine(NIBIRU, arena)).toBeCloseTo(Math.hypot(82, 128), 0);
  });

  it('computes bearings', () => {
    expect(bearing(NIBIRU, metresToLngLat(NIBIRU, 0, 100))).toBeCloseTo(0, 1);
    expect(bearing(NIBIRU, metresToLngLat(NIBIRU, 100, 0))).toBeCloseTo(90, 1);
    expect(bearing(NIBIRU, metresToLngLat(NIBIRU, 0, -100))).toBeCloseTo(180, 1);
    expect(bearing(NIBIRU, metresToLngLat(NIBIRU, -100, 0))).toBeCloseTo(270, 1);
  });

  it('finds a destination point', () => {
    const p = destination(NIBIRU, 250, 45);
    expect(haversine(NIBIRU, p)).toBeCloseTo(250, 1);
    expect(bearing(NIBIRU, p)).toBeCloseTo(45, 1);
  });

  it('interpolates fixes and angles', () => {
    const a: LocationFix = { userId: 'NIBI-AAAA', lat: 44, lng: 28, acc: 10, ts: 1000, heading: 350 };
    const b: LocationFix = { userId: 'NIBI-AAAA', lat: 45, lng: 29, acc: 20, ts: 3000, heading: 10 };
    const mid = lerpFix(a, b, 0.5);
    expect(mid.lat).toBeCloseTo(44.5);
    expect(mid.lng).toBeCloseTo(28.5);
    expect(mid.ts).toBe(2000);
    expect(mid.heading).toBeCloseTo(0);
    expect(lerpFix(a, b, 2).lat).toBe(45);
    expect(lerpAngle(10, 350, 0.5)).toBeCloseTo(0);
  });

  it('builds footprints and bounds', () => {
    const ring = rectFootprint(NIBIRU, 66, 41);
    expect(ring).toHaveLength(5);
    expect(ring[4]).toEqual(ring[0]);
    expect(haversine(ring[0], ring[1])).toBeCloseTo(66, 0);
    expect(haversine(ring[1], ring[2])).toBeCloseTo(41, 0);
    const rotated = rectFootprint(NIBIRU, 66, 41, 90);
    expect(Math.abs(lngLatToMetres(NIBIRU, rotated[0]).north)).toBeCloseTo(33, 3);
    const [w, s, e, n] = boundsAround(NIBIRU, 500, 400);
    expect(w).toBeLessThan(NIBIRU[0]);
    expect(e).toBeGreaterThan(NIBIRU[0]);
    expect(s).toBeLessThan(NIBIRU[1]);
    expect(n).toBeGreaterThan(NIBIRU[1]);
  });

  it('formats distance and walking time', () => {
    expect(formatDistance(84.6)).toBe('85 m');
    expect(formatDistance(243)).toBe('240 m');
    expect(formatDistance(1234)).toBe('1.2 km');
    expect(formatDistance(1234, 'ro')).toBe('1,2 km');
    expect(formatDistance(12_400)).toBe('12 km');
    expect(walkMinutes(0)).toBe(1);
    expect(walkMinutes(75)).toBe(1);
    expect(walkMinutes(300)).toBe(4);
  });
});
