import { describe, expect, it } from 'vitest';
import type { Message } from '@shared/contracts';
import { buildTimeline, clockTime, dayKey, dayLabel, daysAgo, firstName, formatDuration, listTime } from './timeline';
import type { GroupItem, TimelineItem } from './timeline';

const ME = 'NIBI-ME22';
const ANA = 'NIBI-ANA2';
const BOB = 'NIBI-B2B2';

/** Local wall-clock time, so the tests pass in any time zone. */
function at(day: number, hour: number, minute: number, second = 0): number {
  return new Date(2026, 6, day, hour, minute, second).getTime();
}

let seq = 0;
function msg(senderId: string, sentAt: number, text = 'hi'): Message {
  seq += 1;
  return { id: `m${seq}`, convId: 'c1', senderId, body: { kind: 'text', text }, sentAt, status: 'sent' };
}

function groups(items: TimelineItem[]): GroupItem[] {
  return items.filter((i): i is GroupItem => i.type === 'group');
}

function shape(items: TimelineItem[]): string[] {
  return items.map((i) => (i.type === 'day' ? 'day' : `${i.senderId === ME ? 'me' : i.senderId}x${i.messages.length}`));
}

describe('buildTimeline', () => {
  it('returns nothing for an empty conversation', () => {
    expect(buildTimeline([], ME)).toEqual([]);
  });

  it('starts with a day separator', () => {
    const items = buildTimeline([msg(ANA, at(10, 21, 4))], ME);
    expect(shape(items)).toEqual(['day', `${ANA}x1`]);
    expect(items[0]).toMatchObject({ type: 'day', ts: at(10, 21, 4) });
  });

  it('groups consecutive messages from one sender in the same minute', () => {
    const items = buildTimeline(
      [msg(ANA, at(10, 21, 4, 2)), msg(ANA, at(10, 21, 4, 30)), msg(ANA, at(10, 21, 4, 59))],
      ME,
    );
    expect(shape(items)).toEqual(['day', `${ANA}x3`]);
    expect(groups(items)[0].ts).toBe(at(10, 21, 4, 59));
  });

  it('starts a new group when the minute changes, even one second later', () => {
    const items = buildTimeline([msg(ANA, at(10, 21, 4, 59)), msg(ANA, at(10, 21, 5, 0))], ME);
    expect(shape(items)).toEqual(['day', `${ANA}x1`, `${ANA}x1`]);
  });

  it('starts a new group when the sender changes', () => {
    const items = buildTimeline(
      [msg(ANA, at(10, 21, 4, 1)), msg(ME, at(10, 21, 4, 2)), msg(ME, at(10, 21, 4, 3)), msg(ANA, at(10, 21, 4, 4))],
      ME,
    );
    expect(shape(items)).toEqual(['day', `${ANA}x1`, 'mex2', `${ANA}x1`]);
  });

  it('marks my own groups', () => {
    const items = groups(buildTimeline([msg(ANA, at(10, 9, 0)), msg(ME, at(10, 9, 1))], ME));
    expect(items.map((g) => g.mine)).toEqual([false, true]);
    // Signed out: nothing is "mine".
    expect(groups(buildTimeline([msg(ME, at(10, 9, 1))], null))[0].mine).toBe(false);
  });

  it('inserts a separator for every new day and never groups across midnight', () => {
    const items = buildTimeline(
      [msg(ANA, at(10, 23, 59, 50)), msg(ANA, at(11, 0, 0, 5)), msg(BOB, at(11, 0, 0, 20)), msg(ANA, at(13, 12, 0))],
      ME,
    );
    expect(shape(items)).toEqual(['day', `${ANA}x1`, 'day', `${ANA}x1`, `${BOB}x1`, 'day', `${ANA}x1`]);
  });

  it('keeps messages in order inside a group', () => {
    const a = msg(ME, at(10, 10, 0, 1), 'one');
    const b = msg(ME, at(10, 10, 0, 2), 'two');
    const [group] = groups(buildTimeline([a, b], ME));
    expect(group.messages.map((m) => m.id)).toEqual([a.id, b.id]);
  });

  it('keeps a group key stable while the group grows', () => {
    const first = msg(ME, at(10, 10, 0, 1));
    const before = groups(buildTimeline([first], ME))[0].key;
    const after = groups(buildTimeline([first, msg(ME, at(10, 10, 0, 9))], ME))[0].key;
    expect(after).toBe(before);
  });

  it('gives every item a unique key', () => {
    const items = buildTimeline(
      [msg(ANA, at(10, 8, 0)), msg(ME, at(10, 8, 0)), msg(ANA, at(10, 8, 0)), msg(ANA, at(11, 8, 0))],
      ME,
    );
    expect(new Set(items.map((i) => i.key)).size).toBe(items.length);
  });

  it('does not mutate its input', () => {
    const list = [msg(ANA, at(10, 8, 0)), msg(ANA, at(10, 8, 0, 5))];
    const copy = [...list];
    buildTimeline(list, ME);
    expect(list).toEqual(copy);
  });
});

describe('day helpers', () => {
  it('dayKey separates local days', () => {
    expect(dayKey(at(10, 23, 59))).toBe(dayKey(at(10, 0, 0)));
    expect(dayKey(at(10, 23, 59))).not.toBe(dayKey(at(11, 0, 0)));
  });

  it('daysAgo counts calendar days, not 24-hour spans', () => {
    expect(daysAgo(at(10, 0, 1), at(10, 23, 59))).toBe(0);
    expect(daysAgo(at(10, 23, 59), at(11, 0, 1))).toBe(1);
    expect(daysAgo(at(4, 12, 0), at(11, 12, 0))).toBe(7);
    expect(daysAgo(at(12, 12, 0), at(11, 12, 0))).toBe(-1);
  });

  const words = { today: 'Today', yesterday: 'Yesterday' };

  it('dayLabel uses words for today and yesterday, the weekday within a week, a date after', () => {
    const now = at(11, 12, 0); // Saturday 11 July 2026
    expect(dayLabel(at(11, 1, 0), now, 'en', words)).toBe('Today');
    expect(dayLabel(at(10, 23, 0), now, 'en', words)).toBe('Yesterday');
    expect(dayLabel(at(8, 9, 0), now, 'en', words)).toBe('Wednesday');
    expect(dayLabel(at(8, 9, 0), now, 'ro', words)).toBe('Miercuri');
    expect(dayLabel(at(1, 9, 0), now, 'en', words)).toMatch(/1/);
  });

  it('listTime shows the clock today and gets coarser with age', () => {
    const now = at(11, 12, 0);
    expect(listTime(at(11, 9, 5), now, 'en', words)).toBe('09:05');
    expect(listTime(at(10, 9, 5), now, 'en', words)).toBe('Yesterday');
    expect(listTime(at(8, 9, 5), now, 'en', words)).toBe('Wed');
    expect(listTime(at(1, 9, 5), now, 'en', words)).toMatch(/1/);
  });

  it('clockTime is 24-hour', () => {
    expect(clockTime(at(10, 21, 4), 'en')).toBe('21:04');
    expect(clockTime(at(10, 21, 4), 'ro')).toBe('21:04');
  });
});

describe('formatDuration', () => {
  it('formats m:ss', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(7_400)).toBe('0:07');
    expect(formatDuration(59_600)).toBe('1:00');
    expect(formatDuration(60_000)).toBe('1:00');
    expect(formatDuration(754_000)).toBe('12:34');
  });

  it('never goes negative or NaN', () => {
    expect(formatDuration(-5)).toBe('0:00');
    expect(formatDuration(Number.NaN)).toBe('0:00');
  });
});

describe('firstName', () => {
  it('takes the first word', () => {
    expect(firstName('  Ana Maria Pop ')).toBe('Ana');
    expect(firstName('')).toBe('');
  });
});
