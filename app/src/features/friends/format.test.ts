import { describe, expect, it } from 'vitest';
import { LOCATION_STALE_MS } from '@shared/contracts';
import type { LocationFix } from '@shared/contracts';
import { ageOf, byDistance, cardinal, formatIdInput, idCode, idFromInput, isMoving, isStale, reachOf, relativeBearing } from './format';

describe('formatIdInput', () => {
  it('upper-cases what is typed', () => {
    expect(formatIdInput('7k3f')).toBe('7K3F');
    expect(formatIdInput('7k')).toBe('7K');
    expect(formatIdInput('')).toBe('');
  });

  it('understands a pasted id in any spelling', () => {
    expect(formatIdInput('NIBI-7K3F')).toBe('7K3F');
    expect(formatIdInput('nibi 7k3f')).toBe('7K3F');
    expect(formatIdInput('nibi7k3f')).toBe('7K3F');
    expect(formatIdInput(' nibi://u/NIBI-7K3F ')).toBe('7K3F');
  });

  it('drops characters that are not in the id alphabet', () => {
    expect(formatIdInput('7O31')).toBe('73'); // O and 1 look like 0 and I
    expect(formatIdInput('a-b_c.d')).toBe('ABCD');
    expect(formatIdInput('ILO0')).toBe('');
  });

  it('never returns more than four characters', () => {
    expect(formatIdInput('7K3F9ZZZ')).toBe('7K3F');
    expect(formatIdInput('NIBI-7K3F-EXTRA')).toBe('7K3F');
  });

  it('is stable when applied twice', () => {
    for (const raw of ['nibi-7k3f', '7k', 'xy z', 'NIBI', 'N']) {
      const once = formatIdInput(raw);
      expect(formatIdInput(once)).toBe(once);
    }
  });
});

describe('idFromInput / idCode', () => {
  it('builds the canonical id only when complete', () => {
    expect(idFromInput('7K3F')).toBe('NIBI-7K3F');
    expect(idFromInput('7K3')).toBeNull();
    expect(idFromInput('')).toBeNull();
    expect(idFromInput('7k3f')).toBeNull(); // must already be formatted
    expect(idFromInput('7O3F')).toBeNull();
  });

  it('splits the code off an id', () => {
    expect(idCode('NIBI-7K3F')).toBe('7K3F');
    expect(idCode('whatever')).toBe('whatever');
  });
});

describe('ageOf', () => {
  const now = 1_800_000_000_000;
  it('buckets into now / minutes / hours / days', () => {
    expect(ageOf(now - 20_000, now)).toEqual({ unit: 'now', n: 0 });
    expect(ageOf(now - 60_000, now)).toEqual({ unit: 'min', n: 1 });
    expect(ageOf(now - 2.9 * 60_000, now)).toEqual({ unit: 'min', n: 2 });
    expect(ageOf(now - 59 * 60_000, now)).toEqual({ unit: 'min', n: 59 });
    expect(ageOf(now - 60 * 60_000, now)).toEqual({ unit: 'hour', n: 1 });
    expect(ageOf(now - 23.5 * 3_600_000, now)).toEqual({ unit: 'hour', n: 23 });
    expect(ageOf(now - 49 * 3_600_000, now)).toEqual({ unit: 'day', n: 2 });
  });

  it('treats a clock that runs ahead as now', () => {
    expect(ageOf(now + 5000, now)).toEqual({ unit: 'now', n: 0 });
  });
});

describe('isStale', () => {
  const now = 1_800_000_000_000;
  it('follows the contract threshold', () => {
    expect(isStale({ ts: now - LOCATION_STALE_MS + 1000 }, now)).toBe(false);
    expect(isStale({ ts: now - LOCATION_STALE_MS - 1000 }, now)).toBe(true);
    expect(isStale(null, now)).toBe(true);
  });
});

describe('relativeBearing', () => {
  it('subtracts the heading and wraps', () => {
    expect(relativeBearing(90, 0)).toBe(90);
    expect(relativeBearing(90, 90)).toBe(0);
    expect(relativeBearing(10, 350)).toBe(20);
    expect(relativeBearing(350, 10)).toBe(340);
  });

  it('is north-up without a heading', () => {
    expect(relativeBearing(123, null)).toBe(123);
    expect(relativeBearing(123, undefined)).toBe(123);
  });
});

describe('cardinal', () => {
  it('names the eight directions', () => {
    expect(cardinal(0)).toBe('N');
    expect(cardinal(44)).toBe('NE');
    expect(cardinal(90)).toBe('E');
    expect(cardinal(180)).toBe('S');
    expect(cardinal(270)).toBe('W');
    expect(cardinal(338)).toBe('N');
    expect(cardinal(-45)).toBe('NW');
    expect(cardinal(720)).toBe('N');
  });
});

function fix(lat: number, lng: number, ts: number): LocationFix {
  return { userId: 'NIBI-TEST', lat, lng, acc: 5, ts };
}

describe('reachOf', () => {
  it('needs both positions', () => {
    expect(reachOf(null, fix(44, 28, 0))).toBeNull();
    expect(reachOf(fix(44, 28, 0), undefined)).toBeNull();
  });

  it('measures metres and compass bearing', () => {
    // 0.001° of latitude is about 111 m due north.
    const reach = reachOf(fix(44, 28, 0), fix(44.001, 28, 0))!;
    expect(reach.distance).toBeGreaterThan(105);
    expect(reach.distance).toBeLessThan(115);
    expect(Math.round(reach.bearing) % 360).toBe(0);
    const east = reachOf(fix(44, 28, 0), fix(44, 28.001, 0))!;
    expect(Math.round(east.bearing)).toBe(90);
  });
});

describe('byDistance', () => {
  it('sorts nearest first, unknown last, ties by name', () => {
    const rows = [
      { name: 'Zoe', distance: null },
      { name: 'Ana', distance: 300 },
      { name: 'Bo', distance: 40 },
      { name: 'Al', distance: null },
      { name: 'Cy', distance: 40 },
    ];
    expect(rows.sort(byDistance).map((r) => r.name)).toEqual(['Bo', 'Cy', 'Ana', 'Al', 'Zoe']);
  });
});

describe('isMoving', () => {
  const now = 1_800_000_000_000;
  it('needs two different, recent fixes a few metres apart', () => {
    const a = fix(44, 28, now - 6000);
    const near = fix(44.00001, 28, now - 1000); // ~1 m: GPS jitter
    const far = fix(44.0001, 28, now - 1000); // ~11 m
    expect(isMoving(a, far, now)).toBe(true);
    expect(isMoving(a, near, now)).toBe(false);
    expect(isMoving(null, far, now)).toBe(false);
    expect(isMoving(far, far, now)).toBe(false);
  });

  it('says nothing about an old fix', () => {
    const a = fix(44, 28, now - 200_000);
    const b = fix(44.0001, 28, now - 120_000);
    expect(isMoving(a, b, now)).toBe(false);
  });
});
