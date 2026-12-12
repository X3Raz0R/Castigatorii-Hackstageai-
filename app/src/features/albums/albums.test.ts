import { describe, expect, it, vi } from 'vitest';
import type { Guest, Shot } from '@shared/v2';
import { buildSamples, lastTimeAt } from '@/state/samples';
import { inAlbum } from '@/state/shots';
import { countRo, dayLabel, gridBlocks, groupByHour } from './layout';
import { cornerPoint, snapCorner } from './snap';

// lib/relay reads the page address when it loads; Node has none.
vi.hoisted(() => vi.stubGlobal('location', { hostname: 'localhost' }));

const shot = (id: string, over: Partial<Shot> = {}): Shot => ({
  id,
  authorId: 'me',
  authorName: 'Ana',
  takenAt: 0,
  media: 'photo',
  w: 3,
  h: 4,
  double: false,
  target: { kind: 'me' },
  zoneId: null,
  ...over,
});

describe('gridBlocks', () => {
  it('places every photo once, in order, for any count and rhythm', () => {
    for (let n = 0; n <= 60; n++) {
      for (let seed = 0; seed < 5; seed++) {
        let next = 0;
        for (const b of gridBlocks(n, seed)) {
          expect(b.from).toBe(next);
          next += b.count;
        }
        expect(next).toBe(n);
      }
    }
  });

  it('leaves a lonely photo only when there is one', () => {
    for (const n of [4, 7, 10]) {
      const blocks = gridBlocks(n, 1);
      expect(blocks.filter((b) => b.kind === 'one').length, `${n}`).toBe(0);
    }
  });
});

describe('groupByHour', () => {
  it('goes newest first and names a day once', () => {
    const at = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m).getTime();
    const groups = groupByHour([
      shot('a', { takenAt: at(11, 23, 5) }),
      shot('b', { takenAt: at(12, 21, 40) }),
      shot('c', { takenAt: at(12, 21, 10) }),
      shot('d', { takenAt: at(12, 20, 59) }),
    ]);
    expect(groups.map((g) => g.shots.map((s) => s.id).join(''))).toEqual(['bc', 'd', 'a']);
    expect(groups.map((g) => g.newDay)).toEqual([true, false, true]);
  });
});

describe('wording', () => {
  it('counts the Romanian way', () => {
    expect([0, 1, 2, 19, 20, 101, 119, 120].map((n) => countRo(n, 'poză', 'poze'))).toEqual([
      '0 poze',
      '1 poză',
      '2 poze',
      '19 poze',
      '20 de poze',
      '101 poze',
      '119 poze',
      '120 de poze',
    ]);
  });

  it('names today and yesterday', () => {
    const now = new Date(2026, 11, 12, 0, 30).getTime();
    expect(dayLabel(now, now)).toBe('Azi');
    expect(dayLabel(now - 3_600_000, now)).toBe('Ieri');
  });
});

describe('inAlbum', () => {
  it('keeps my shots in mine and in their target, and only there', () => {
    const toGroup = shot('g', { target: { kind: 'group', id: 'x' } });
    expect(inAlbum(toGroup, 'me', 'me')).toBe(true);
    expect(inAlbum(toGroup, 'group:x', 'me')).toBe(true);
    expect(inAlbum(toGroup, 'group:y', 'me')).toBe(false);
    const fromDan = shot('p', { authorId: 'dan', target: { kind: 'person', id: 'me' } });
    expect(inAlbum(fromDan, 'person:dan', 'me')).toBe(true);
    expect(inAlbum(fromDan, 'me', 'me')).toBe(false);
  });
});

describe('snapCorner', () => {
  const box = { minX: 20, maxX: 220, minY: 80, maxY: 480 };
  it('takes the nearest corner, or the one a flick points at', () => {
    expect(snapCorner(40, 100, 0, 0, box)).toBe('tl');
    expect(snapCorner(200, 400, 0, 0, box)).toBe('br');
    expect(snapCorner(40, 100, 1200, 0, box)).toBe('tr');
    expect(cornerPoint('bl', box)).toEqual({ x: 20, y: 480 });
  });
});

describe('samples', () => {
  const me: Guest = { id: 'me', name: 'Ana', hue: 0 };
  const now = new Date(2026, 11, 12, 21, 0).getTime();

  it('never dates a photo in the future', () => {
    for (let h = 0; h < 24; h++) expect(lastTimeAt(h, now)).toBeLessThanOrEqual(now);
  });

  it('marks everything as sample and gathers authors into groups', () => {
    const { shots, groups, people } = buildSamples(
      [
        { src: '/samples/1.jpg', w: 3, h: 4, author: 'Vlad', zoneId: 'plaja', hour: 20, group: 'Gașca de plajă' },
        { src: '/samples/2.jpg', w: 3, h: 4, author: 'me', zoneId: null, hour: 2, group: null },
      ],
      me,
      now,
    );
    expect(shots.every((s) => s.sample && s.sampleSrc)).toBe(true);
    expect(shots[1].authorId).toBe('me');
    expect(people.map((p) => p.name)).toEqual(['Vlad']);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ sample: true, memberIds: ['me', 'sample:vlad'] });
    expect(inAlbum(shots[0], `group:${groups[0].id}`, 'me')).toBe(true);
  });
});
