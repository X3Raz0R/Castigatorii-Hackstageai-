import { describe, expect, it } from 'vitest';
import { formatBytes, initialsOf } from './format';

describe('formatBytes', () => {
  it('handles zero, negatives and junk', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(-5)).toBe('0 B');
    expect(formatBytes(Number.NaN)).toBe('0 B');
  });
  it('keeps the 16-byte location packet readable', () => {
    expect(formatBytes(16)).toBe('16 B');
    expect(formatBytes(999)).toBe('999 B');
  });
  it('scales through units', () => {
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(14.2 * 1024)).toBe('14 KB');
    expect(formatBytes(3.1 * 1024 * 1024)).toBe('3.1 MB');
    expect(formatBytes(1000)).toBe('1.0 KB');
    expect(formatBytes(1024 * 1024 * 1024 * 2)).toBe('2.0 GB');
  });
});

describe('initialsOf', () => {
  it('takes first and last word', () => {
    expect(initialsOf('Ana Maria Pop')).toBe('AP');
    expect(initialsOf('  vlad ')).toBe('V');
    expect(initialsOf('')).toBe('?');
    expect(initialsOf('Ștefan țuțu')).toBe('ȘȚ');
  });
});
