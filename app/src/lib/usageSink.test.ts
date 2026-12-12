import { describe, expect, it } from 'vitest';
import { createDeltaCounter, reportUsage, setUsageSink } from './usageSink';

describe('usage sink', () => {
  it('turns cumulative stats into deltas', () => {
    const delta = createDeltaCounter();
    expect(delta(new Map([['a', 100]]))).toBe(100);
    expect(delta(new Map([['a', 150], ['b', 20]]))).toBe(70);
    // reset counter (new transport) counts from zero again
    expect(delta(new Map([['a', 10], ['b', 25]]))).toBe(15);
  });

  it('forwards only positive amounts to the sink', () => {
    const seen: [number, number][] = [];
    setUsageSink((up, down) => seen.push([up, down]));
    reportUsage(0, 0);
    reportUsage(5, -3);
    setUsageSink(null);
    reportUsage(9, 9);
    expect(seen).toEqual([[5, 0]]);
  });
});
