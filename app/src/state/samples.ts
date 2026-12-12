/**
 * Demo photos bundled with the app (`public/samples/manifest.json`), so albums
 * and map zones look lived in. Everything made here is marked `sample: true`
 * and never leaves the phone by itself. No manifest: nothing happens.
 */
import type { Group, Guest, Shot } from '@shared/v2';
import { useCrew } from './crew';
import { useGuest } from './guest';
import { useShots } from './shots';

export interface SampleEntry {
  src: string;
  w: number;
  h: number;
  author: string;
  zoneId: string | null;
  /** 0..23 (fractions allowed): the latest such hour that has already passed. */
  hour: number;
  /** Group name, or null for a photo that is in no group. */
  group?: string | null;
}

const slug = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');

/** `author: "me"` stands for whoever holds the phone. */
const isMe = (author: string): boolean => /^(me|eu)$/i.test(author.trim());

export function lastTimeAt(hour: number, now: number): number {
  const d = new Date(now);
  d.setHours(Math.floor(hour), Math.round((hour % 1) * 60), 0, 0);
  if (d.getTime() > now) d.setDate(d.getDate() - 1);
  return d.getTime();
}

export function buildSamples(entries: readonly SampleEntry[], me: Guest, now: number): { shots: Shot[]; people: Guest[]; groups: Group[] } {
  const people = new Map<string, Guest>();
  const groups = new Map<string, Group>();
  const shots = entries.map((e, i): Shot => {
    const mine = isMe(e.author);
    const authorId = mine ? me.id : `sample:${slug(e.author)}`;
    if (!mine && !people.has(authorId)) people.set(authorId, { id: authorId, name: e.author, hue: Math.round((people.size * 137.5 + 330) % 360) });
    let group: Group | undefined;
    if (e.group) {
      const id = `sample:${slug(e.group)}`;
      group = groups.get(id) ?? { id, name: e.group, code: slug(e.group).replace(/-/g, '').slice(0, 6).toUpperCase(), memberIds: [me.id], createdAt: 0, sample: true };
      if (!group.memberIds.includes(authorId)) group.memberIds.push(authorId);
      groups.set(id, group);
    }
    return {
      id: `sample:${slug(e.src)}`,
      authorId,
      authorName: mine ? me.name : e.author,
      // A few minutes apart inside the hour, and stable between launches.
      takenAt: lastTimeAt(Math.floor(e.hour) + (e.hour % 1 || ((i * 23) % 60) / 60), now),
      media: 'photo',
      w: e.w,
      h: e.h,
      double: false,
      target: group ? { kind: 'group', id: group.id } : { kind: 'me' },
      zoneId: e.zoneId,
      sample: true,
      sampleSrc: e.src,
    };
  });
  return { shots, people: [...people.values()], groups: [...groups.values()] };
}

let loaded = false;

/** Safe to call more than once. */
export async function loadSamples(): Promise<void> {
  if (loaded) return;
  loaded = true;
  let entries: SampleEntry[];
  try {
    const res = await fetch('/samples/manifest.json');
    // The dev server answers a missing file with index.html.
    if (!res.ok || !res.headers.get('content-type')?.includes('json')) return;
    entries = (await res.json()) as SampleEntry[];
  } catch {
    return;
  }
  const { shots, people, groups } = buildSamples(entries, useGuest.getState().me, Date.now());
  useCrew.setState((s) => ({
    people: { ...Object.fromEntries(people.map((p) => [p.id, p])), ...s.people },
    groups: [...s.groups.filter((g) => !groups.some((x) => x.id === g.id)), ...groups],
  }));
  useShots.setState((s) => ({
    shots: [...s.shots.filter((x) => !x.sample), ...shots].sort((a, b) => b.takenAt - a.takenAt),
  }));
}
