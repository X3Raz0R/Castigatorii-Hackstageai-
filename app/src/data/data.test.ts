import { describe, expect, it } from 'vitest';
import { rooms } from '@shared/contracts';
import { DEMO_GATE_ID } from '@shared/v2';
import { haversine } from '@/lib/geo';
import {
  NIBIRU_CENTER,
  NIBIRU_ID,
  artistById,
  gateById,
  gates,
  gatesOf,
  nowPlaying,
  scheduleFor,
  slots,
  stageById,
  stages,
  stagesOf,
  venues,
} from './index';

describe('venue data', () => {
  it('is Nibiru only', () => {
    expect(venues.map((v) => v.id)).toEqual([NIBIRU_ID]);
    expect(stagesOf()).toHaveLength(stages.length);
    expect(gatesOf()).toHaveLength(gates.length);
    expect(gatesOf('elsewhere')).toEqual([]);
  });

  it('places the stages where the research file says', () => {
    const main = stageById('main');
    // Arena main stage: 70 m west, 166 m south of the centre.
    expect(haversine(NIBIRU_CENTER, main?.position ?? [0, 0])).toBeCloseTo(Math.hypot(70, 166), 0);
    expect(main?.footprint).toHaveLength(5);
    for (const stage of stages) {
      expect(stage.povs.some((p) => p.kind === 'live' && p.room === rooms.stagePov(stage.id, p.id))).toBe(true);
    }
  });

  it('has unique portals, each with a world to tell about', () => {
    expect(new Set(gates.map((g) => g.id)).size).toBe(gates.length);
    for (const g of gates) {
      expect(g.story.length).toBeGreaterThan(10);
      // Real cities show their local time; imagined planets have none.
      expect(Boolean(g.timeZone)).toBe(g.world === 'city');
      if (g.timeZone) expect(() => new Intl.DateTimeFormat('ro-RO', { timeZone: g.timeZone })).not.toThrow();
    }
    expect(gateById(DEMO_GATE_ID)).toMatchObject({ name: 'Tokyo', game: 'golf' });
  });
});

describe('programme', () => {
  it('always has someone on every stage', () => {
    const now = Date.now();
    for (const stage of stages) {
      for (const at of [now, now + 3 * 3_600_000, now + 20 * 3_600_000, now + 400 * 3_600_000, now - 30 * 3_600_000]) {
        const playing = nowPlaying(stage.id, at);
        expect(playing).not.toBeNull();
        expect(playing?.slot.stageId).toBe(stage.id);
      }
      const current = nowPlaying(stage.id, now);
      expect(Date.parse(current?.slot.start ?? '')).toBeLessThanOrEqual(now);
      expect(Date.parse(current?.slot.end ?? '')).toBeGreaterThan(now);
    }
    expect(nowPlaying('nope')).toBeNull();
  });

  it('has contiguous slots with known artists', () => {
    for (const stage of stages) {
      const schedule = scheduleFor(stage.id);
      expect(schedule.length).toBeGreaterThan(10);
      for (let i = 1; i < schedule.length; i++) expect(schedule[i].start).toBe(schedule[i - 1].end);
    }
    for (const slot of slots) expect(artistById(slot.artistId)).toBeDefined();
    expect(new Set(slots.map((s) => s.id)).size).toBe(slots.length);
  });
});
