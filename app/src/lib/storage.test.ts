import { describe, expect, it } from 'vitest';
import { memoryKV, prefixedKV, simName } from './storage';

describe('simName', () => {
  it('is null without ?as', () => {
    expect(simName('')).toBeNull();
    expect(simName('?cam=x')).toBeNull();
    expect(simName('?as=')).toBeNull();
    expect(simName('?as=!!')).toBeNull();
  });

  it('keeps letters and digits, lower-cased, at most 16', () => {
    expect(simName('?as=Ana')).toBe('ana');
    expect(simName('?as=bo-g%20dan2')).toBe('bogdan2');
    expect(simName('?as=abcdefghijklmnopqrstu')).toBe('abcdefghijklmnop');
  });
});

describe('prefixedKV', () => {
  it('keeps each simulated phone apart', () => {
    const base = memoryKV();
    const ana = prefixedKV(base, 'ana');
    const bogdan = prefixedKV(base, 'bogdan');
    ana.setItem('nibi2:key', 'a');
    bogdan.setItem('nibi2:key', 'b');
    expect(ana.getItem('nibi2:key')).toBe('a');
    expect(bogdan.getItem('nibi2:key')).toBe('b');
    expect(base.getItem('as:ana:nibi2:key')).toBe('a');
    expect(base.getItem('nibi2:key')).toBeNull();
    ana.removeItem('nibi2:key');
    expect(base.getItem('as:ana:nibi2:key')).toBeNull();
    expect(bogdan.getItem('nibi2:key')).toBe('b');
  });
});
