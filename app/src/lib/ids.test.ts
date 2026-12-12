import { describe, expect, it } from 'vitest';
import { USER_ID_ALPHABET, USER_ID_LENGTH, USER_ID_PREFIX } from '@shared/contracts';
import { isUserId, makeUserId, normaliseUserId, parseNibiQr, uuid } from './ids';

describe('ids', () => {
  it('makes ids from the readable alphabet', () => {
    for (let i = 0; i < 200; i++) {
      const id = makeUserId();
      expect(id.startsWith(USER_ID_PREFIX)).toBe(true);
      const code = id.slice(USER_ID_PREFIX.length);
      expect(code).toHaveLength(USER_ID_LENGTH);
      for (const ch of code) expect(USER_ID_ALPHABET).toContain(ch);
      expect(isUserId(id)).toBe(true);
    }
  });

  it('normalises what people type or scan', () => {
    expect(normaliseUserId('nibi-7k3f')).toBe('NIBI-7K3F');
    expect(normaliseUserId('7K3F')).toBe('NIBI-7K3F');
    expect(normaliseUserId('  NIBI 7k3f ')).toBe('NIBI-7K3F');
    expect(normaliseUserId('nibi7k3f')).toBe('NIBI-7K3F');
    expect(normaliseUserId('nibi://u/NIBI-7K3F')).toBe('NIBI-7K3F');
    expect(normaliseUserId('NIBI://U/nibi-7k3f')).toBe('NIBI-7K3F');
  });

  it('rejects malformed ids', () => {
    expect(normaliseUserId('')).toBeNull();
    expect(normaliseUserId('NIBI-7K3')).toBeNull();
    expect(normaliseUserId('NIBI-7K3FF')).toBeNull();
    // 0, O, 1, I and L are not in the alphabet.
    expect(normaliseUserId('NIBI-7K0F')).toBeNull();
    expect(normaliseUserId('NIBI-ILOO')).toBeNull();
    expect(normaliseUserId('nibi://t/BP26-GA-8F3K2M')).toBeNull();
  });

  it('classifies QR payloads', () => {
    expect(parseNibiQr('nibi://u/NIBI-7K3F')).toEqual({ kind: 'user', id: 'NIBI-7K3F' });
    expect(parseNibiQr('nibi://t/bp26-ga-8f3k2m')).toEqual({ kind: 'ticket', code: 'BP26-GA-8F3K2M' });
    expect(parseNibiQr('nibi://g/gate-custom')).toEqual({ kind: 'gate', id: 'gate-custom' });
    expect(parseNibiQr('https://example.com')).toBeNull();
    expect(parseNibiQr('nibi://u/nope')).toBeNull();
  });

  it('makes unique uuids', () => {
    const seen = new Set(Array.from({ length: 500 }, uuid));
    expect(seen.size).toBe(500);
    expect(uuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
