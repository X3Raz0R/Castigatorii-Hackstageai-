/** How a flat message list becomes what the conversation shows. Pure: no DOM, no stores. */
import type { Message, UserId } from '@shared/contracts';

export interface DayItem {
  type: 'day';
  key: string;
  /** Timestamp of the first message of that day. */
  ts: number;
}

export interface GroupItem {
  type: 'group';
  key: string;
  senderId: UserId;
  mine: boolean;
  /** Timestamp of the last message; the group shows one time for all its bubbles. */
  ts: number;
  messages: Message[];
}

export type TimelineItem = DayItem | GroupItem;

/** Local calendar day, e.g. "2026-7-10". */
export function dayKey(ts: number): string {
  const d = new Date(ts);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

/** Whole minutes since the epoch. Time-zone offsets are whole minutes, so this is also the local clock minute. */
function minuteOf(ts: number): number {
  return Math.floor(ts / 60_000);
}

/**
 * Day separators plus runs of bubbles. A run is consecutive messages from one
 * sender within the same clock minute (and therefore the same day): they share
 * an avatar, a name and a time stamp.
 */
export function buildTimeline(messages: readonly Message[], me: UserId | null): TimelineItem[] {
  const items: TimelineItem[] = [];
  let day = '';
  let group: GroupItem | null = null;

  for (const message of messages) {
    const key = dayKey(message.sentAt);
    if (key !== day) {
      day = key;
      group = null;
      items.push({ type: 'day', key: `day:${key}`, ts: message.sentAt });
    }
    const last: Message | undefined = group?.messages[group.messages.length - 1];
    if (group && last && group.senderId === message.senderId && minuteOf(last.sentAt) === minuteOf(message.sentAt)) {
      group.messages.push(message);
      group.ts = message.sentAt;
      continue;
    }
    group = {
      type: 'group',
      // The first message never leaves its group, so the key is stable while the run grows.
      key: `group:${message.id}`,
      senderId: message.senderId,
      mine: me !== null && message.senderId === me,
      ts: message.sentAt,
      messages: [message],
    };
    items.push(group);
  }
  return items;
}

/** Whole local days from `ts` back to `now`: 0 today, 1 yesterday. Negative if `ts` is in the future. */
export function daysAgo(ts: number, now: number): number {
  const a = new Date(ts);
  const b = new Date(now);
  const startA = new Date(a.getFullYear(), a.getMonth(), a.getDate()).getTime();
  const startB = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime();
  // Rounding absorbs the 23- and 25-hour days around a clock change.
  return Math.round((startB - startA) / 86_400_000);
}

/** "0:07", "1:00", "12:34" for voice notes and the recording timer. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round((Number.isFinite(ms) ? ms : 0) / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(lang: string, name: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${lang}:${name}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(lang === 'ro' ? 'ro-RO' : 'en-GB', options);
    formatters.set(key, f);
  }
  return f;
}

/** "21:04" — 24-hour in both languages, as festival timetables are. */
export function clockTime(ts: number, lang: string): string {
  return formatter(lang, 'clock', { hour: '2-digit', minute: '2-digit', hour12: false }).format(ts);
}

export interface DayWords {
  today: string;
  yesterday: string;
}

/** Label of a day separator: "Today", "Yesterday", "Thursday", "Thu 9 Jul". */
export function dayLabel(ts: number, now: number, lang: string, words: DayWords): string {
  const ago = daysAgo(ts, now);
  if (ago === 0) return words.today;
  if (ago === 1) return words.yesterday;
  if (ago > 1 && ago < 7) return capitalise(formatter(lang, 'weekday', { weekday: 'long' }).format(ts));
  return capitalise(formatter(lang, 'date', { weekday: 'short', day: 'numeric', month: 'short' }).format(ts));
}

/** Time column of the conversation list: "21:04", "Yesterday", "Thu", "9 Jul". */
export function listTime(ts: number, now: number, lang: string, words: DayWords): string {
  const ago = daysAgo(ts, now);
  if (ago <= 0) return clockTime(ts, lang);
  if (ago === 1) return words.yesterday;
  if (ago < 7) return capitalise(formatter(lang, 'weekdayShort', { weekday: 'short' }).format(ts));
  return formatter(lang, 'dateShort', { day: 'numeric', month: 'short' }).format(ts);
}

function capitalise(text: string): string {
  return text.length > 0 ? text[0].toLocaleUpperCase() + text.slice(1) : text;
}

/** First word of a name, for "Ana: on my way" previews and group bubbles. */
export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? '';
}
