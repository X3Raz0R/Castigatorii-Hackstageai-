import { describe, expect, it } from 'vitest';
import { CUSTOM_GATE_ID, rooms } from '@shared/contracts';
import { haversine } from '@/lib/geo';
import {
  HACKSTAGE_ID,
  NIBIRU_CENTER,
  NIBIRU_ID,
  artistById,
  customGate,
  gateById,
  gates,
  gatesOf,
  getHackstageAnchor,
  maybeAnchorHackstage,
  nowPlaying,
  onVenuesChanged,
  poisOf,
  resolvePoi,
  scheduleFor,
  setFriendResolver,
  slots,
  stageById,
  stages,
  stagesOf,
  venueById,
  venues,
  venuesRevision,
} from './index';

describe('venue data', () => {
  it('has both venues with content', () => {
    expect(venues.map((v) => v.id)).toEqual([NIBIRU_ID, HACKSTAGE_ID]);
    expect(venueById(NIBIRU_ID)?.center).toEqual(NIBIRU_CENTER);
    for (const venue of venues) {
      expect(stagesOf(venue.id).length).toBeGreaterThan(0);
      expect(gatesOf(venue.id).length).toBeGreaterThan(0);
      expect(poisOf(venue.id).length).toBe(stagesOf(venue.id).length + gatesOf(venue.id).length);
    }
  });

  it('places the Nibiru stages where the research file says', () => {
    const main = stageById('main');
    // Arena main stage: 70 m west, 166 m south of the centre.
    expect(haversine(NIBIRU_CENTER, main?.position ?? [0, 0])).toBeCloseTo(Math.hypot(70, 166), 0);
    expect(main?.footprint).toHaveLength(5);
    for (const stage of stages) {
      expect(stage.povs.some((p) => p.kind === 'live' && p.room === rooms.stagePov(stage.id, p.id))).toBe(true);
    }
  });

  it('has one callable custom gate per venue on the Portal room', () => {
    for (const venue of venues) {
      const gate = customGate(venue.id);
      expect(gate).toMatchObject({ id: CUSTOM_GATE_ID, callable: true, kind: 'custom', venueId: venue.id });
      expect(gate?.povs[0]).toMatchObject({ kind: 'live', room: rooms.portal(CUSTOM_GATE_ID) });
      expect(gateById(CUSTOM_GATE_ID, venue.id)).toBe(gate);
    }
    expect(gates.filter((g) => g.callable)).toHaveLength(2);
    // Ids are unique within a venue.
    for (const venue of venues) {
      const ids = gatesOf(venue.id).map((g) => g.id);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('moves hackstage to the first GPS fix and tells listeners', () => {
    let calls = 0;
    const off = onVenuesChanged(() => (calls += 1));
    const before = venuesRevision();
    const hall: [number, number] = [23.5899, 46.7693];
    expect(maybeAnchorHackstage(hall)).toBe(true);
    expect(getHackstageAnchor()).toEqual(hall);
    expect(venueById(HACKSTAGE_ID)?.center).toEqual(hall);
    expect(venuesRevision()).toBe(before + 1);
    expect(calls).toBe(1);
    for (const poi of poisOf(HACKSTAGE_ID)) expect(haversine(hall, poi.position)).toBeLessThan(150);
    // Nibiru does not move, and a fix a few metres away does not re-anchor.
    expect(haversine(NIBIRU_CENTER, stageById('essence')?.position ?? [0, 0])).toBeLessThan(200);
    expect(maybeAnchorHackstage([23.59, 46.7694])).toBe(false);
    expect(calls).toBe(1);
    off();
  });

  it('resolves every kind of destination', () => {
    expect(resolvePoi({ kind: 'stage', id: 'main' })?.label).toBe('Main Stage');
    expect(resolvePoi({ kind: 'gate', id: 'gate-tokyo' })?.label).toBe('Tokyo');
    expect(resolvePoi({ kind: 'pin', lat: 1, lng: 2, label: 'Here' })).toEqual({ position: [2, 1], label: 'Here' });
    expect(resolvePoi({ kind: 'stage', id: 'nope' })).toBeNull();
    expect(resolvePoi({ kind: 'friend', id: 'NIBI-AAAA' })).toBeNull();
    setFriendResolver((id) => ({ position: [5, 6], label: id }));
    expect(resolvePoi({ kind: 'friend', id: 'NIBI-AAAA' })).toEqual({ position: [5, 6], label: 'NIBI-AAAA' });
    setFriendResolver(() => null);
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
