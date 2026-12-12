import { describe, expect, it } from 'vitest';
import type { LocationFix } from '@shared/contracts';
import { LOCATION_PACKET_BYTES, decodeLocation, encodeLocation } from '@shared/wire';

describe('location wire format', () => {
  it('is 16 bytes', () => {
    const fix: LocationFix = { userId: 'NIBI-7K3F', lat: 43.964672, lng: 28.643956, acc: 8, ts: Date.now() };
    expect(LOCATION_PACKET_BYTES).toBe(16);
    expect(encodeLocation(fix).byteLength).toBe(16);
  });

  it('round-trips a full fix', () => {
    const fix: LocationFix = {
      userId: 'NIBI-7K3F',
      lat: 43.964672,
      lng: 28.643956,
      acc: 12,
      heading: 270,
      ts: 1_800_000_000_000,
      background: true,
      battery: 64,
    };
    const out = decodeLocation('NIBI-7K3F', encodeLocation(fix));
    expect(out).not.toBeNull();
    expect(out?.userId).toBe('NIBI-7K3F');
    // 1e-7 degrees is about a centimetre.
    expect(out?.lat).toBeCloseTo(fix.lat, 6);
    expect(out?.lng).toBeCloseTo(fix.lng, 6);
    expect(out?.acc).toBe(12);
    expect(out?.ts).toBe(fix.ts);
    expect(out?.heading).toBeCloseTo(270, 0);
    expect(out?.background).toBe(true);
    expect(out?.battery).toBe(64);
  });

  it('omits optional fields that were not sent', () => {
    const out = decodeLocation('NIBI-AAAA', encodeLocation({ userId: 'NIBI-AAAA', lat: -33.5, lng: -70.6, acc: 900, ts: 5_500 }));
    expect(out).toEqual({ userId: 'NIBI-AAAA', lat: -33.5, lng: -70.6, acc: 255, ts: 5000 });
  });

  it('rejects malformed packets', () => {
    expect(decodeLocation('NIBI-AAAA', new Uint8Array(15))).toBeNull();
    expect(decodeLocation('NIBI-AAAA', new Uint8Array(17))).toBeNull();
    const bad = encodeLocation({ userId: 'x', lat: 0, lng: 0, acc: 1, ts: 0 });
    new DataView(bad.buffer).setInt32(0, 95 * 1e7);
    expect(decodeLocation('NIBI-AAAA', bad)).toBeNull();
  });

  it('decodes from a view into a larger buffer', () => {
    const packet = encodeLocation({ userId: 'x', lat: 44.4268, lng: 26.1025, acc: 5, ts: 1_700_000_000_000 });
    const big = new Uint8Array(40);
    big.set(packet, 7);
    const out = decodeLocation('NIBI-AAAA', big.subarray(7, 23));
    expect(out?.lat).toBeCloseTo(44.4268, 6);
    expect(out?.lng).toBeCloseTo(26.1025, 6);
  });
});
