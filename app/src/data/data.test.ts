import { describe, expect, it } from 'vitest';
import { rooms } from '@shared/contracts';
import { PORTALS } from '@shared/v2';
import { haversine } from '@/lib/geo';
import {
  NIBIRU_CENTER,
  NIBIRU_ID,
  gateById,
  gates,
  gatesOf,
  places,
  stageById,
  stages,
  stagesOf,
  venues,
} from './index';

describe('venue data', () => {
  it('knows every real stand once, with a name, inside or around the site', () => {
    expect(places.length).toBeGreaterThan(200);
    expect(new Set(places.map((p) => p.id)).size).toBe(places.length);
    for (const p of places) {
      expect(stages.some((s) => s.id === p.id), `${p.id} is a stage id too`).toBe(false);
      expect(p.name.length, p.id).toBeGreaterThan(1);
      expect(Math.hypot(p.east, p.north), p.id).toBeLessThan(1000);
    }
    expect(places.find((p) => p.id === 'kfc')).toMatchObject({ category: 'food' });
  });

  it('is Nibiru only', () => {
    expect(venues.map((v) => v.id)).toEqual([NIBIRU_ID]);
    expect(stagesOf()).toHaveLength(stages.length);
    expect(gatesOf()).toHaveLength(gates.length);
    expect(gatesOf('elsewhere')).toEqual([]);
  });

  it('places the stages where they really are', () => {
    const main = stageById('main');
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
      // Only a real city has a local time.
      if (g.timeZone) expect(g.world).toBe('city');
      if (g.timeZone) expect(() => new Intl.DateTimeFormat('ro-RO', { timeZone: g.timeZone })).not.toThrow();
    }
  });

  it('has every portal of the demo on the map, golf only on its own', () => {
    for (const p of PORTALS) {
      expect(gateById(p.gateId), p.gateId).toMatchObject({ name: p.name });
      expect(gateById(p.gateId)?.game === 'golf', p.gateId).toBe(p.show === 'golf');
    }
  });
});
