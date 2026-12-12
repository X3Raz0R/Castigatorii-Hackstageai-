import { describe, expect, it } from 'vitest';
import { EVENING_SETS, SEASON_2027 } from './evening';
import { clockOf, festivalMinute, liveSets, onStage, setsOf, upcoming } from './programme';
import { stages } from './stages';

const at = (h: number, m: number): Date => new Date(2026, 11, 13, h, m, 0);

describe('festival clock', () => {
  it('has a concert on at every minute of a day, and two or more most of the time', () => {
    let busy = 0;
    for (let i = 0; i < 1440; i++) {
      const on = liveSets(festivalMinute(at(Math.floor(i / 60), i % 60)));
      expect(on.length, `${Math.floor(i / 60)}:${i % 60}`).toBeGreaterThan(0);
      if (on.length > 1) busy++;
    }
    expect(busy / 1440).toBeGreaterThan(0.6);
  });

  it('is the real clock between 23:00 and 02:00', () => {
    for (const [h, m, text] of [[23, 0, '23:00'], [23, 59, '23:59'], [0, 42, '00:42'], [1, 59, '01:59']] as const) expect(clockOf(festivalMinute(at(h, m)))).toBe(text);
  });

  it('runs at normal speed through the busy part the rest of the day', () => {
    expect(clockOf(festivalMinute(at(2, 0)))).toBe('23:55');
    expect(clockOf(festivalMinute(at(2, 10)))).toBe('00:05');
    for (let i = 2 * 60; i < 23 * 60 - 1; i++) {
      const [a, b] = [i, i + 1].map((k) => festivalMinute(at(Math.floor(k / 60), k % 60)));
      expect(a).toBeGreaterThanOrEqual(23 * 60 + 55);
      expect(a).toBeLessThan(26 * 60);
      expect(b === a + 1 || b === 23 * 60 + 55).toBe(true);
    }
  });
});

describe('programme', () => {
  it('plays every set on a stage of the map, one at a time', () => {
    for (const s of EVENING_SETS) expect(stages.some((x) => x.id === s.stageId), s.stageId).toBe(true);
    for (const stage of stages) for (let m = 23 * 60; m < 27 * 60; m++) expect(liveSets(m).filter((s) => s.stageId === stage.id).length).toBeLessThan(2);
  });

  it('says who is on, how far along, and who follows', () => {
    const half = onStage('main', 24 * 60 + 45 + 45);
    expect(half.now).toMatchObject({ artist: 'Steve Aoki', progress: 0.5 });
    expect(half.next?.artist).toBe('Goldcher');
    expect(onStage('fool', 24 * 60)).toEqual({ now: null, next: null });
    expect(setsOf('essence').map((s) => s.artist)).toEqual(['Theo Rose', 'Irina Rimes']);
  });

  it('lists what is announced for 2027, the festivals or one stage', () => {
    expect(SEASON_2027.length).toBeGreaterThan(90);
    expect(upcoming('2026-12-12', 3).map((e) => e.name)).toContain('Beach, Please! 2027');
    expect(upcoming('2027-07-20', 2, 'essence').every((e) => e.stageId === 'essence' && e.date >= '2027-07-20')).toBe(true);
    expect(upcoming('2028-01-01', 5)).toEqual([]);
  });
});
