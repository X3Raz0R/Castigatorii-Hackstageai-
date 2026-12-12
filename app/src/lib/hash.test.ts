import { describe, expect, it } from 'vitest';
import { hashPhone, normalisePhone, sha256Hex, sha256HexSync } from './hash';

describe('hash', () => {
  it('matches known SHA-256 vectors', async () => {
    const empty = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';
    const abc = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
    expect(sha256HexSync('')).toBe(empty);
    expect(sha256HexSync('abc')).toBe(abc);
    expect(await sha256Hex('abc')).toBe(abc);
  });

  it('pure and WebCrypto implementations agree across block boundaries', async () => {
    for (const n of [1, 54, 55, 56, 63, 64, 65, 119, 120, 200]) {
      const text = 'ă'.repeat(n);
      expect(sha256HexSync(text)).toBe(await sha256Hex(text));
    }
  });

  it('normalises Romanian numbers to E.164', () => {
    expect(normalisePhone('0722 123 456')).toBe('+40722123456');
    expect(normalisePhone('0722-123-456')).toBe('+40722123456');
    expect(normalisePhone('722123456')).toBe('+40722123456');
    expect(normalisePhone('+40 722 123 456')).toBe('+40722123456');
    expect(normalisePhone('+40 (0)722 123 456')).toBe('+40722123456');
    expect(normalisePhone('0040722123456')).toBe('+40722123456');
    expect(normalisePhone('(021) 312 34 56')).toBe('+40213123456');
  });

  it('keeps foreign numbers and rejects junk', () => {
    expect(normalisePhone('+44 20 7946 0958')).toBe('+442079460958');
    expect(normalisePhone('+1 (415) 555-0132')).toBe('+14155550132');
    expect(normalisePhone('')).toBeNull();
    expect(normalisePhone('abc')).toBeNull();
    expect(normalisePhone('12')).toBeNull();
    expect(normalisePhone('+12')).toBeNull();
  });

  it('hashes equivalent spellings to the same value', async () => {
    const a = await hashPhone('0722 123 456');
    const b = await hashPhone('+40722123456');
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(await hashPhone('nope')).toBeNull();
  });
});
