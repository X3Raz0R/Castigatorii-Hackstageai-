import { describe, expect, it } from 'vitest';
import type { Slot } from '@shared/contracts';
import { formatClock, formatCountdown, isOnNow, upcoming } from './schedule';

const T0 = Date.UTC(2027, 6, 9, 18, 0, 0);
const slot = (i: number): Slot => ({
  id: `s-${i}`,
  stageId: 's',
  artistId: 'a',
  start: new Date(T0 + i * 3_600_000).toISOString(),
  end: new Date(T0 + (i + 1) * 3_600_000).toISOString(),
});

describe('formatCountdown', () => {
  it('formats minutes and seconds', () => {
    expect(formatCountdown(0)).toBe('0:00');
    expect(formatCountdown(-5000)).toBe('0:00');
    expect(formatCountdown(999)).toBe('0:01');
    expect(formatCountdown(247_000)).toBe('4:07');
    expect(formatCountdown(59 * 60_000 + 59_000)).toBe('59:59');
  });

  it('adds hours when needed', () => {
    expect(formatCountdown(3_600_000)).toBe('1:00:00');
    expect(formatCountdown(3_600_000 + 4 * 60_000 + 7000)).toBe('1:04:07');
  });
});

describe('formatClock', () => {
  it('is 24-hour HH:mm in both languages', () => {
    const local = new Date(2027, 6, 9, 21, 5, 0).getTime();
    expect(formatClock(local, 'en')).toBe('21:05');
    expect(formatClock(local, 'ro')).toBe('21:05');
    expect(formatClock(new Date(local).toISOString())).toBe('21:05');
  });

  it('survives a bad date', () => {
    expect(formatClock('nope')).toBe('--:--');
  });
});

describe('upcoming', () => {
  const schedule = [0, 1, 2, 3, 4].map(slot);

  it('drops finished sets and keeps the current one first', () => {
    const now = T0 + 1.5 * 3_600_000;
    const list = upcoming(schedule, now);
    expect(list.map((s) => s.id)).toEqual(['s-1', 's-2', 's-3', 's-4']);
    expect(isOnNow(list[0], now)).toBe(true);
    expect(isOnNow(list[1], now)).toBe(false);
  });

  it('treats the end as exclusive and honours the limit', () => {
    expect(upcoming(schedule, T0 + 3_600_000, 2).map((s) => s.id)).toEqual(['s-1', 's-2']);
    expect(upcoming(schedule, T0 + 99 * 3_600_000)).toEqual([]);
  });
});
