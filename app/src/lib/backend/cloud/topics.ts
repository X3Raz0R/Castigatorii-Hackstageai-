/**
 * MQTT topic layout and the small JSON envelopes that travel on it.
 *
 *   nibi/<ns>/loc/<id>     retained, 16 bytes (shared/wire.ts), QoS 0
 *   nibi/<ns>/sig/<id>     call signalling for <id>, JSON, QoS 1
 *   nibi/<ns>/nudge/<id>   "something changed, refetch" hints for <id>, JSON, QoS 1
 *   nibi/<ns>/pres/<id>    retained "1"/"0"; "0" is also the connection's last will
 *
 * Pure functions only, so the whole layout is unit-tested without a broker.
 */
import { topics } from '@shared/contracts';
import type { CallMedia, CallSignal, UserId } from '@shared/contracts';

export const DEFAULT_MQTT_URL = 'wss://broker.emqx.io:8084/mqtt';
export const DEFAULT_NS = 'nibi-dev';

export type Qos = 0 | 1;
export type TopicKind = 'loc' | 'sig' | 'nudge' | 'pres';

/** A namespace must be a single topic level: no separators, wildcards or spaces. */
export function cleanNs(ns: string | undefined): string {
  const cleaned = (ns ?? '').trim().replace(/[^A-Za-z0-9_-]/g, '_');
  return cleaned === '' ? DEFAULT_NS : cleaned;
}

/** Not in shared/contracts.ts: presence is private to the cloud backend. */
export function presenceTopic(ns: string, id: UserId): string {
  return `nibi/${ns}/pres/${id}`;
}

export function parseTopic(ns: string, topic: string): { kind: TopicKind; id: UserId } | null {
  const prefix = `nibi/${ns}/`;
  if (!topic.startsWith(prefix)) return null;
  const rest = topic.slice(prefix.length);
  const slash = rest.indexOf('/');
  if (slash <= 0) return null;
  const kind = rest.slice(0, slash);
  const id = rest.slice(slash + 1);
  if (id === '' || id.includes('/')) return null;
  if (kind !== 'loc' && kind !== 'sig' && kind !== 'nudge' && kind !== 'pres') return null;
  return { kind, id };
}

/** Everything one user listens to: their own inboxes plus each accepted friend. */
export function desiredSubscriptions(
  ns: string,
  me: UserId,
  friendIds: Iterable<UserId>,
): Record<string, Qos> {
  const out: Record<string, Qos> = {
    [topics.signal(ns, me)]: 1,
    [topics.nudge(ns, me)]: 1,
  };
  for (const id of friendIds) {
    if (id === me) continue;
    out[topics.location(ns, id)] = 0;
    out[presenceTopic(ns, id)] = 0;
  }
  return out;
}

/** What to subscribe and unsubscribe to get from `current` to `desired`. */
export function diffSubscriptions(
  current: Iterable<string>,
  desired: Record<string, Qos>,
): { add: Record<string, Qos>; remove: string[] } {
  const have = new Set(current);
  const add: Record<string, Qos> = {};
  for (const [topic, qos] of Object.entries(desired)) if (!have.has(topic)) add[topic] = qos;
  const remove = [...have].filter((topic) => !(topic in desired));
  return { add, remove };
}

/**
 * Stable per user and per install, so the broker keeps the session (and queues
 * QoS 1 signals) across reconnects, while two phones signed in as the same
 * user do not kick each other off.
 */
export function clientIdFor(ns: string, me: UserId, deviceTag: string): string {
  const tag = deviceTag.replace(/[^A-Za-z0-9]/g, '').slice(0, 8) || 'x';
  return `nibi-${ns}-${me}-${tag}`;
}

// ───────────────────────────── envelopes ────────────────────────────

export interface SignalEnvelope {
  from: UserId;
  signal: CallSignal;
  /** Sender's clock, unix ms. */
  ts: number;
}

export function encodeSignal(from: UserId, signal: CallSignal, now: number): string {
  return JSON.stringify({ from, signal, ts: now } satisfies SignalEnvelope);
}

function isMedia(value: unknown): value is CallMedia {
  return value === 'audio' || value === 'video';
}

function parseSignal(value: unknown): CallSignal | null {
  if (typeof value !== 'object' || value === null) return null;
  const s = value as Record<string, unknown>;
  if (typeof s.callId !== 'string' || s.callId === '') return null;
  switch (s.type) {
    case 'invite':
      if (typeof s.room !== 'string' || !isMedia(s.media)) return null;
      return { type: 'invite', callId: s.callId, room: s.room, media: s.media };
    case 'accept':
    case 'decline':
    case 'hangup':
      return { type: s.type, callId: s.callId };
    default:
      return null;
  }
}

/** Returns null for anything that is not a well-formed envelope (the broker is public). */
export function decodeSignal(text: string): SignalEnvelope | null {
  try {
    const raw = JSON.parse(text) as Record<string, unknown> | null;
    if (typeof raw !== 'object' || raw === null) return null;
    const signal = parseSignal(raw.signal);
    if (!signal || typeof raw.from !== 'string' || raw.from === '') return null;
    return { from: raw.from, signal, ts: typeof raw.ts === 'number' ? raw.ts : 0 };
  } catch {
    return null;
  }
}

const RESUME_WINDOW_MS = 2_500;
const STALE_INVITE_MS = 20_000;

/**
 * An invite the broker queued while this phone was offline arrives in the first
 * moments after the session resumes; ringing for a call that ended a minute ago
 * is worse than missing it. Both conditions are required so that a phone with a
 * wrong clock still receives live invites.
 */
export function isStaleInvite(env: SignalEnvelope, now: number, connectedAt: number): boolean {
  if (env.signal.type !== 'invite') return false;
  return now - connectedAt < RESUME_WINDOW_MS && now - env.ts > STALE_INVITE_MS;
}

/** Hints, never data: the receiver refetches from Supabase. */
export type Nudge =
  /** My friend list or a friend's profile changed. */
  | { k: 'friends' }
  /** A message was stored in conversation `c` with id `i`. */
  | { k: 'msg'; c: string; i: string };

export function encodeNudge(from: UserId, nudge: Nudge): string {
  return JSON.stringify({ ...nudge, f: from });
}

export function decodeNudge(text: string): { from: UserId; nudge: Nudge } | null {
  try {
    const raw = JSON.parse(text) as Record<string, unknown> | null;
    if (typeof raw !== 'object' || raw === null || typeof raw.f !== 'string') return null;
    if (raw.k === 'friends') return { from: raw.f, nudge: { k: 'friends' } };
    if (raw.k === 'msg' && typeof raw.c === 'string' && typeof raw.i === 'string') {
      return { from: raw.f, nudge: { k: 'msg', c: raw.c, i: raw.i } };
    }
    return null;
  } catch {
    return null;
  }
}
