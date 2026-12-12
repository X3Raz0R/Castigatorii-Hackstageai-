import { describe, expect, it } from 'vitest';
import { SCAN_MS, pickPortal } from './nearby';

const NOW = 1_800_000_000_000;
const TOKYO = { gateId: 'gate-tokyo', lng: 26.1, lat: 44.4 };
/** About 200 m north of Tokyo. */
const RIO = { gateId: 'gate-rio', lng: 26.1, lat: 44.4018 };
const places = [TOKYO, RIO];
const M = 1 / 111_320;
const at = (p: typeof TOKYO, north: number, accuracy = 10, age = 0) => ({ lng: p.lng, lat: p.lat + north * M, accuracy, at: NOW - age });

describe('the portal I am at', () => {
  it('is none when I am far from all and scanned nothing', () => {
    expect(pickPortal(null, null, places, NOW)).toBeNull();
    expect(pickPortal(null, at(TOKYO, -150), places, NOW)).toBeNull();
  });

  it('is within 60 m, with at most 40 m of doubt about the fix', () => {
    expect(pickPortal(null, at(TOKYO, 65, 10), places, NOW)).toEqual({ gateId: 'gate-tokyo', via: 'gps' });
    expect(pickPortal(null, at(TOKYO, 75, 10), places, NOW)).toBeNull();
    expect(pickPortal(null, at(TOKYO, -95, 900), places, NOW)).not.toBeNull();
    expect(pickPortal(null, at(TOKYO, -110, 900), places, NOW)).toBeNull();
  });

  it('is the nearest of two', () => {
    expect(pickPortal(null, at(TOKYO, 110, 500), places, NOW)?.gateId).toBe('gate-rio');
    expect(pickPortal(null, at(TOKYO, 90, 500), places, NOW)?.gateId).toBe('gate-tokyo');
  });

  it('is the scanned one for thirty minutes, wherever the map thinks it is', () => {
    const scan = { gateId: 'gate-tokyo', at: NOW - SCAN_MS + 1000 };
    expect(pickPortal(scan, null, places, NOW)).toEqual({ gateId: 'gate-tokyo', via: 'qr' });
    expect(pickPortal(scan, at(TOKYO, 90_000), places, NOW)?.via).toBe('qr');
    expect(pickPortal({ ...scan, at: NOW - SCAN_MS - 1 }, null, places, NOW)).toBeNull();
  });

  it('changes when I walk to another one after the scan', () => {
    const scan = { gateId: 'gate-tokyo', at: NOW - 10 * 60_000 };
    expect(pickPortal(scan, at(RIO, 5), places, NOW)).toEqual({ gateId: 'gate-rio', via: 'gps' });
    // A code scanned just now beats a GPS that is wrong about where I am.
    expect(pickPortal({ ...scan, at: NOW - 5000 }, at(RIO, 5), places, NOW)?.gateId).toBe('gate-tokyo');
  });

  it('does not trust an old fix', () => {
    expect(pickPortal(null, at(TOKYO, 0, 10, 6 * 60_000), places, NOW)).toBeNull();
  });
});
