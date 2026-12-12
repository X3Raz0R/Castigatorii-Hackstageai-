import { describe, expect, it, vi } from 'vitest';
import type { Guest } from '@shared/v2';
import { NIBIRU_CENTER, UNIT_M, gateById } from '@/data';
import { haversine, metresToLngLat } from '@/lib/geo';
import { useMyLocation } from '@/lib/location';
import { DEMO_START, mySpot, peopleOnMap, walkTo } from './places';
import { toLngLat } from './scene/layout';

// The stores talk to the relay on import, and the relay wants a browser.
vi.mock('@/lib/relay', () => ({ onRelay: () => () => {}, sendRelay: () => false, useRelay: () => null }));

const ana: Guest = { id: 'ana', name: 'Ana', hue: 10 };
const at = (p: [number, number], when = Date.now()) => ({ ana: { guestId: 'ana', lng: p[0], lat: p[1], at: when } });
const BUCHAREST: [number, number] = [26.1025, 44.4268];

describe('my position', () => {
  it('is the demo start, marked simulated, unless the phone is at the festival', () => {
    expect(mySpot(null)).toEqual({ xy: DEMO_START, simulated: true });
    expect(mySpot({ lng: BUCHAREST[0], lat: BUCHAREST[1], accuracy: 5, at: 0 }).simulated).toBe(true);
    const [lng, lat] = metresToLngLat(NIBIRU_CENTER, 40, 60);
    const here = mySpot({ lng, lat, accuracy: 5, at: 0 });
    expect(here.simulated).toBe(false);
    expect(here.xy[0]).toBeCloseTo(40 / UNIT_M, 1);
  });
});

describe('people', () => {
  it('shows sample people only while nobody real is there', () => {
    const samples = peopleOnMap({}, {});
    expect(samples).toHaveLength(4);
    expect(samples.every((p) => p.simulated && p.guest.id.startsWith('sample:'))).toBe(true);
    const live = peopleOnMap({ ana }, at(metresToLngLat(NIBIRU_CENTER, 10, 20)));
    expect(live.map((p) => [p.guest.id, p.simulated])).toEqual([['ana', false]]);
  });

  it('gives a friend who is not at the festival a fixed, simulated spot on a path', () => {
    const [p] = peopleOnMap({ ana }, at(BUCHAREST));
    expect(p.simulated).toBe(true);
    expect(p.at(0)).toEqual(p.at(1e6));
    expect(haversine(toLngLat(p.at(0)), NIBIRU_CENTER)).toBeLessThan(480);
  });

  it('forgets positions older than twenty minutes', () => {
    expect(peopleOnMap({ ana }, at(BUCHAREST, Date.now() - 30 * 60_000))[0].guest.id).toMatch(/^sample:/);
  });

  it('keeps sample people walking without jumps', () => {
    for (const p of peopleOnMap({}, {})) {
      for (let t = 0; t < 900_000; t += 9_000) {
        const [a, b] = [p.at(t), p.at(t + 1000)];
        expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(1);
      }
    }
  });
});

describe('walks', () => {
  it('takes a few minutes from the demo start to the Tokyo portal, over the real paths', () => {
    const walk = walkTo({ kind: 'gate', id: 'gate-tokyo' });
    expect(walk).toMatchObject({ label: 'Portal Tokyo', simulated: true, arrived: false });
    expect(walk!.minutes).toBeGreaterThanOrEqual(4);
    expect(walk!.minutes).toBeLessThanOrEqual(7);
    expect(walk!.path.length).toBeGreaterThan(4);
  });

  it('is over once I stand at the target', () => {
    const [lng, lat] = gateById('gate-tokyo')!.position;
    useMyLocation.setState({ fix: { lng, lat, accuracy: 5, at: Date.now() } });
    expect(walkTo({ kind: 'gate', id: 'gate-tokyo' })?.arrived).toBe(true);
    useMyLocation.setState({ fix: null });
  });

  it('leads to any stand, by its name', () => {
    expect(walkTo({ kind: 'stage', id: 'kfc' })).toMatchObject({ label: 'KFC', arrived: false });
  });

  it('has nothing to say about unknown places', () => {
    expect(walkTo({ kind: 'stage', id: 'nope' })).toBeNull();
  });
});
