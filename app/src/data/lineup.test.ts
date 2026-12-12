import { describe, expect, it } from 'vitest';
import {
  SNIPPET_SECONDS,
  artistById,
  artistHue,
  artists,
  buildSlots,
  nowPlaying,
  programmeBase,
  programmeFor,
  scheduleFor,
  slotAt,
  slotIndexAt,
  slots,
  upNext,
} from './lineup';
import type { StageProgramme } from './lineup';
import { stages } from './stages';

const HOUR = 3_600_000;
const MINUTE = 60_000;

const demo: StageProgramme = { stageId: 'demo', setMinutes: 45, offsetMinutes: 15, artistIds: ['a', 'b', 'c'] };

describe('artists', () => {
  it('has about fourteen acts with unique ids and bundled snippets', () => {
    expect(artists.length).toBeGreaterThanOrEqual(13);
    expect(new Set(artists.map((a) => a.id)).size).toBe(artists.length);
    for (const a of artists) {
      expect(a.snippet.file).toBe(`snippets/${a.id}.ogg`);
      expect(a.snippet.durationSec).toBe(SNIPPET_SECONDS);
      expect(a.snippet.title.length).toBeGreaterThan(0);
      // Monogram tiles only: no photos of real people.
      expect(a.image).toBe('');
      expect(artistHue(a.id)).toBeGreaterThanOrEqual(0);
      expect(artistHue(a.id)).toBeLessThan(360);
    }
    for (const id of ['lil-uzi-vert', 'yeat', 'swae-lee', 'trippie-redd', 'ken-carson']) {
      expect(artistById(id)).toBeDefined();
    }
  });
});

describe('re-basing', () => {
  it('anchors set 0 to the hour, three hours back, plus the stage offset', () => {
    const now = Date.UTC(2027, 6, 9, 20, 37, 12);
    const base = programmeBase(now, demo);
    expect(base).toBe(Date.UTC(2027, 6, 9, 17, 15, 0));
    expect(base).toBeLessThanOrEqual(now - 2 * HOUR);
  });

  it('always has a set on now and one up next, whenever the app starts', () => {
    for (const now of [0, 1, 59 * MINUTE, Date.UTC(2026, 11, 12, 10, 0, 0), Date.UTC(2027, 6, 11, 23, 59, 59, 999)]) {
      const base = programmeBase(now, demo);
      const index = slotIndexAt(demo, base, now);
      const current = slotAt(demo, base, index);
      const next = slotAt(demo, base, index + 1);
      expect(Date.parse(current.start)).toBeLessThanOrEqual(now);
      expect(Date.parse(current.end)).toBeGreaterThan(now);
      expect(next.start).toBe(current.end);
      expect(next.artistId).not.toBe(current.artistId);
    }
  });

  it('loops the running order in both directions', () => {
    const base = programmeBase(Date.UTC(2027, 6, 9, 20, 0, 0), demo);
    expect([0, 1, 2, 3, 4].map((i) => slotAt(demo, base, i).artistId)).toEqual(['a', 'b', 'c', 'a', 'b']);
    expect(slotAt(demo, base, -1).artistId).toBe('c');
    expect(slotAt(demo, base, 3000).artistId).toBe('a');
    expect(slotAt(demo, base, 7).id).toBe('demo-7');
  });

  it('builds a contiguous timetable covering the past three hours and a day ahead', () => {
    const now = Date.UTC(2027, 6, 9, 20, 37, 0);
    const built = buildSlots(now, [demo]);
    expect(Date.parse(built[0].start)).toBeLessThanOrEqual(now - 2 * HOUR);
    expect(Date.parse(built[built.length - 1].end)).toBeGreaterThanOrEqual(now + 23 * HOUR);
    for (let i = 1; i < built.length; i++) expect(built[i].start).toBe(built[i - 1].end);
    expect(new Set(built.map((s) => s.id)).size).toBe(built.length);
  });
});

describe('programme', () => {
  it('gives every stage on the map someone on now and someone up next', () => {
    const now = Date.now();
    for (const stage of stages) {
      const current = nowPlaying(stage.id, now);
      const next = upNext(stage.id, now);
      expect(current).not.toBeNull();
      expect(next).not.toBeNull();
      expect(Date.parse(current!.slot.start)).toBeLessThanOrEqual(now);
      expect(Date.parse(current!.slot.end)).toBeGreaterThan(now);
      expect(next!.slot.start).toBe(current!.slot.end);
      // The materialised timetable and the computed "now" agree.
      expect(scheduleFor(stage.id).some((s) => s.id === current!.slot.id)).toBe(true);
    }
  });

  it('keeps going long after the generated window, and before it', () => {
    for (const stage of stages) {
      for (const offset of [400 * HOUR, -30 * HOUR]) {
        const at = Date.now() + offset;
        const current = nowPlaying(stage.id, at);
        expect(current?.slot.stageId).toBe(stage.id);
        expect(upNext(stage.id, at)?.slot.start).toBe(current?.slot.end);
      }
    }
  });

  it('never books one artist on two stages of a venue at the same moment', () => {
    const now = Date.now();
    for (const venueId of new Set(stages.map((s) => s.venueId))) {
      for (const at of [now, now + 37 * MINUTE, now + 5 * HOUR]) {
        const on = stages.filter((s) => s.venueId === venueId).map((s) => nowPlaying(s.id, at)?.artist.id);
        expect(new Set(on).size).toBe(on.length);
      }
    }
  });

  it('only uses known artists and unique slot ids', () => {
    for (const slot of slots) expect(artistById(slot.artistId)).toBeDefined();
    expect(new Set(slots.map((s) => s.id)).size).toBe(slots.length);
  });

  it('tolerates stage ids it has never heard of', () => {
    expect(nowPlaying('nope')).toBeNull();
    expect(upNext('nope')).toBeNull();
    expect(scheduleFor('nope')).toEqual([]);
    expect(programmeFor('nope', ['main'])).toBeNull();
    // A stage the map adds later gets a rotation through the whole line-up.
    const auto = programmeFor('brand-new', ['brand-new']);
    expect(auto?.artistIds.length).toBe(artists.length);
    expect(new Set(auto?.artistIds).size).toBe(artists.length);
    expect(programmeFor('brand-new', ['brand-new'])).toEqual(auto);
  });
});
