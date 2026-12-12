/**
 * The realtime side of the cloud backend: one MQTT-over-WebSocket connection.
 *
 *  - my location goes out as a RETAINED 16-byte packet at QoS 0 (shared/wire.ts);
 *    while disconnected only the newest fix is kept and sent on reconnect
 *  - accepted friends' locations come in from their retained topics
 *  - call signals and "refetch" nudges are small JSON messages at QoS 1
 *  - the session is persistent (clean = false), so the broker queues QoS 1
 *    messages for a phone that is briefly out of signal
 *  - every packet up and down is counted, and ping round trips feed the link status
 *
 * The MQTT client is injected (`MqttFactory`), so this file has no dependency
 * on the `mqtt` package and is unit-tested against a fake broker.
 */
import { NibiError, topics } from '@shared/contracts';
import type { CallSignal, LocationFix, Unsub, UserId } from '@shared/contracts';
import { LOCATION_PACKET_BYTES, decodeLocation, encodeLocation } from '@shared/wire';
import type { KV } from '@/lib/storage';
import { backoffMs } from './link';
import type { LinkWatch } from './link';
import {
  clientIdFor,
  decodeNudge,
  decodeSignal,
  desiredSubscriptions,
  encodeNudge,
  encodeSignal,
  isStaleInvite,
  parseTopic,
  presenceTopic,
} from './topics';
import type { Nudge, Qos } from './topics';

// ─────────────────────────── client contract ─────────────────────────

/** The fields of an MQTT control packet that decide its size on the wire. */
export interface PacketLike {
  cmd: string;
  topic?: string;
  payload?: string | Uint8Array | null;
  qos?: number;
  subscriptions?: { topic: string }[];
  unsubscriptions?: string[];
  granted?: unknown[];
  clientId?: string;
  username?: string;
  password?: string | Uint8Array | null;
  will?: { topic?: string; payload?: string | Uint8Array | null } | null;
}

export interface MqttConnectOptions {
  clientId: string;
  /** false = persistent session. */
  clean: boolean;
  /** Seconds. */
  keepalive: number;
  connectTimeout: number;
  username?: string;
  password?: string;
  will?: { topic: string; payload: string; qos: Qos; retain: boolean };
}

/** The slice of an MQTT client this module needs. One instance = one connection attempt. */
export interface MqttLike {
  readonly connected: boolean;
  on(event: 'connect' | 'close', cb: () => void): void;
  on(event: 'error', cb: (err: Error) => void): void;
  on(event: 'message', cb: (topic: string, payload: Uint8Array) => void): void;
  on(event: 'packetsend' | 'packetreceive', cb: (packet: PacketLike) => void): void;
  publish(
    topic: string,
    payload: string | Uint8Array,
    opts: { qos: Qos; retain: boolean },
    cb?: (err?: Error | null) => void,
  ): void;
  subscribe(subs: Record<string, Qos>, cb?: (err?: Error | null) => void): void;
  unsubscribe(topicList: string[], cb?: (err?: Error | null) => void): void;
  /** Sends PINGREQ; the PINGRESP shows up as a 'packetreceive'. */
  ping(): void;
  /** `force` drops the socket without a DISCONNECT (which makes the broker publish the will). */
  end(force: boolean): void;
}

export type MqttFactory = (url: string, options: MqttConnectOptions) => MqttLike;

// ───────────────────────────── byte counting ─────────────────────────

const utf8 = new TextEncoder();

function size(value: string | Uint8Array | null | undefined): number {
  if (value === null || value === undefined) return 0;
  return typeof value === 'string' ? utf8.encode(value).length : value.byteLength;
}

/** MQTT strings carry a 2-byte length prefix. */
const str = (value: string | undefined): number => 2 + size(value);

/**
 * Size of an MQTT 3.1.1 packet on the wire (fixed header + remaining length +
 * body). TLS and WebSocket framing are not included.
 */
export function packetBytes(p: PacketLike): number {
  let body: number;
  switch (p.cmd) {
    case 'publish':
      body = str(p.topic) + ((p.qos ?? 0) > 0 ? 2 : 0) + size(p.payload);
      break;
    case 'subscribe':
      body = 2 + (p.subscriptions ?? []).reduce((sum, s) => sum + str(s.topic) + 1, 0);
      break;
    case 'unsubscribe':
      body = 2 + (p.unsubscriptions ?? []).reduce((sum, t) => sum + str(t), 0);
      break;
    case 'suback':
      body = 2 + (p.granted?.length ?? 1);
      break;
    case 'connect':
      body =
        10 +
        str(p.clientId) +
        (p.will ? str(p.will.topic) + 2 + size(p.will.payload) : 0) +
        (p.username !== undefined ? str(p.username) : 0) +
        (p.password ? 2 + size(p.password) : 0);
      break;
    case 'pingreq':
    case 'pingresp':
    case 'disconnect':
      body = 0;
      break;
    default:
      // connack, puback, pubrec, pubrel, pubcomp, unsuback
      body = 2;
  }
  const lengthBytes = body < 128 ? 1 : body < 16_384 ? 2 : body < 2_097_152 ? 3 : 4;
  return 1 + lengthBytes + body;
}

// ─────────────────────────────── engine ──────────────────────────────

export const KEEPALIVE_SEC = 45;
const CONNECT_TIMEOUT_MS = 12_000;
const PING_EVERY_MS = 30_000;
/** No pong after this long: the link is slow. */
const PONG_LATE_MS = 2_500;
/** No pong after this long: the socket is dead, whatever the browser thinks. */
const PONG_DEAD_MS = 12_000;
const SIGNAL_ACK_MS = 8_000;
/** A connection must stay up this long before the reconnect backoff starts over. */
const STABLE_MS = 60_000;
const SUBS_KEY = 'nibi:cloud:subs:';

export interface RealtimeOptions {
  url: string;
  /** Already cleaned with `cleanNs`. */
  ns: string;
  username?: string;
  password?: string;
  factory: MqttFactory;
  link: LinkWatch;
  count(up: number, down: number): void;
  /** Stable per install; part of the MQTT client id. */
  deviceTag: string;
  /** Remembers what the broker session is subscribed to, so stale topics get removed. */
  storage?: KV;
  now?: () => number;
  isOnline?: () => boolean;
}

export interface Realtime {
  /** Connects as this user (replacing any previous user). */
  start(me: UserId): void;
  /** `forget` also deletes my retained location from the broker (sign-out). */
  stop(opts?: { forget?: boolean }): void;
  user(): UserId | null;
  connected(): boolean;
  /** Accepted friends: whose location and presence topics to follow. */
  setFriends(ids: UserId[]): void;
  /** Fire-and-forget. While disconnected only the newest fix is kept. */
  publishLocation(fix: LocationFix): void;
  /** Resolves on the broker's acknowledgement. Throws NibiError('offline') when not connected. */
  sendSignal(to: UserId, signal: CallSignal): Promise<void>;
  /** Best effort; dropped when not connected (the receiver also catches up on its own). */
  nudge(to: UserId[], nudge: Nudge): void;
  onLocation(cb: (fix: LocationFix) => void): Unsub;
  onSignal(cb: (from: UserId, signal: CallSignal) => void): Unsub;
  onNudge(cb: (from: UserId, nudge: Nudge) => void): Unsub;
  /** Fires on every (re)connection. */
  onConnect(cb: () => void): Unsub;
  /** Friends currently connected to the broker, from their presence topics. */
  presence(): Record<UserId, boolean>;
  /** The app came back to the foreground or the network returned: check the socket now. */
  wake(): void;
}

function browserOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

export function createRealtime(o: RealtimeOptions): Realtime {
  const now = o.now ?? Date.now;
  const isOnline = o.isOnline ?? browserOnline;
  const decoder = new TextDecoder();

  let me: UserId | null = null;
  let client: MqttLike | null = null;
  /** Bumped whenever a client is abandoned, so its late events are ignored. */
  let generation = 0;
  let friends = new Set<UserId>();
  /** False until the first `setFriends`: the friend list is fetched over HTTP after connecting. */
  let friendsKnown = false;
  /** Topics subscribed on the current connection. */
  let active = new Set<string>();
  /** The broker session may hold topics from an earlier run that are no longer wanted. */
  let pruneDue = false;
  let pendingFix: LocationFix | null = null;
  let attempt = 0;
  let connectedAt = 0;
  let pingAt = 0;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let lateTimer: ReturnType<typeof setTimeout> | null = null;
  let deadTimer: ReturnType<typeof setTimeout> | null = null;

  const online = new Map<UserId, boolean>();
  const recentSignals: string[] = [];

  const locationCbs = new Set<(fix: LocationFix) => void>();
  const signalCbs = new Set<(from: UserId, signal: CallSignal) => void>();
  const nudgeCbs = new Set<(from: UserId, nudge: Nudge) => void>();
  const connectCbs = new Set<() => void>();

  // ── remembered subscriptions ──

  function rememberedTopics(id: UserId): string[] {
    try {
      const text = o.storage?.getItem(SUBS_KEY + id);
      const list = text ? (JSON.parse(text) as unknown) : [];
      return Array.isArray(list) ? list.filter((t): t is string => typeof t === 'string') : [];
    } catch {
      return [];
    }
  }

  function rememberTopics(id: UserId, list: string[]): void {
    try {
      o.storage?.setItem(SUBS_KEY + id, JSON.stringify(list));
    } catch {
      // only costs a few stray packets after the next cold start
    }
  }

  /**
   * `fresh` (a new connection) subscribes to everything again even though the
   * persistent session still has the subscriptions: a SUBSCRIBE is what makes
   * the broker resend the retained locations.
   */
  function syncSubscriptions(fresh: boolean): void {
    const c = client;
    if (!c?.connected || !me) return;
    const desired = desiredSubscriptions(o.ns, me, friends);
    if (fresh) pruneDue = true;
    const prior = new Set(active);
    // Pruning waits for the real friend list, or a cold start would drop and re-add every friend.
    if (pruneDue && friendsKnown) {
      for (const topic of rememberedTopics(me)) prior.add(topic);
      pruneDue = false;
    }
    const remove = [...prior].filter((topic) => !(topic in desired));
    const add: Record<string, Qos> = {};
    for (const [topic, qos] of Object.entries(desired)) {
      if (fresh || !active.has(topic)) add[topic] = qos;
    }
    if (remove.length > 0) c.unsubscribe(remove);
    if (Object.keys(add).length > 0) {
      c.subscribe(add, (err) => {
        if (err) console.warn('[nibi/mqtt] subscribe failed', err.message);
      });
    }
    active = new Set(Object.keys(desired));
    if (friendsKnown) rememberTopics(me, [...active]);
    for (const id of [...online.keys()]) if (!friends.has(id)) online.delete(id);
  }

  // ── ping ──

  function clearPongTimers(): void {
    if (lateTimer) clearTimeout(lateTimer);
    if (deadTimer) clearTimeout(deadTimer);
    lateTimer = null;
    deadTimer = null;
  }

  function stopPing(): void {
    if (pingTimer) clearInterval(pingTimer);
    pingTimer = null;
    clearPongTimers();
    pingAt = 0;
  }

  function ping(): void {
    const c = client;
    // One outstanding ping at a time, or the round trip cannot be attributed.
    if (!c?.connected || pingAt !== 0) return;
    pingAt = now();
    try {
      c.ping();
    } catch {
      pingAt = 0;
      return;
    }
    lateTimer = setTimeout(() => o.link.pingLate(), PONG_LATE_MS);
    deadTimer = setTimeout(() => {
      console.warn('[nibi/mqtt] ping timed out; reconnecting');
      dropped();
    }, PONG_DEAD_MS);
  }

  function onPong(): void {
    if (pingAt === 0) return;
    const rtt = Math.max(0, now() - pingAt);
    pingAt = 0;
    clearPongTimers();
    o.link.pong(rtt);
    // Only a connection that has held for a while proves the link is good again.
    if (attempt > 0 && now() - connectedAt >= STABLE_MS) attempt = 0;
  }

  function hidden(): boolean {
    return typeof document !== 'undefined' && document.visibilityState === 'hidden';
  }

  /**
   * Our RTT ping runs only while the app is on screen. In the background the
   * MQTT keepalive (and the location publishes themselves) keep the session
   * alive, so the radio is not woken every 30 s just to measure latency.
   */
  function syncPingTimer(): void {
    if (pingTimer) clearInterval(pingTimer);
    pingTimer = null;
    if (client?.connected && !hidden()) pingTimer = setInterval(ping, PING_EVERY_MS);
  }

  // ── connection lifecycle ──

  function sendFix(c: MqttLike, id: UserId, fix: LocationFix): void {
    c.publish(topics.location(o.ns, id), encodeLocation(fix), { qos: 0, retain: true });
  }

  function onConnect(c: MqttLike): void {
    if (!me) return;
    // `attempt` is not reset here: a link that connects and drops again at
    // once must keep backing off (see onPong / STABLE_MS).
    connectedAt = now();
    o.link.mqttUp();
    syncSubscriptions(true);
    c.publish(presenceTopic(o.ns, me), '1', { qos: 1, retain: true });
    if (pendingFix) {
      const fix = pendingFix;
      pendingFix = null;
      sendFix(c, me, fix);
    }
    stopPing();
    syncPingTimer();
    ping();
    for (const cb of connectCbs) cb();
  }

  /** The connection (or the attempt) is gone: clean up and schedule the next try. */
  function dropped(): void {
    const dead = client;
    client = null;
    generation += 1;
    stopPing();
    active = new Set();
    o.link.mqttDown();
    if (dead) {
      try {
        dead.end(true);
      } catch {
        // already closed
      }
    }
    scheduleRetry();
  }

  function scheduleRetry(): void {
    if (!me || retryTimer) return;
    // Without a network there is nothing to retry against; `wake()` restarts on 'online'.
    if (!isOnline()) return;
    const delay = backoffMs(attempt);
    attempt += 1;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      open();
    }, delay);
  }

  function open(): void {
    const id = me;
    if (!id || client) return;
    const gen = generation;
    const live = (): boolean => gen === generation;
    let c: MqttLike;
    try {
      c = o.factory(o.url, {
        clientId: clientIdFor(o.ns, id, o.deviceTag),
        clean: false,
        keepalive: KEEPALIVE_SEC,
        connectTimeout: CONNECT_TIMEOUT_MS,
        ...(o.username ? { username: o.username } : {}),
        ...(o.password ? { password: o.password } : {}),
        // Published by the broker if this phone vanishes without saying goodbye.
        will: { topic: presenceTopic(o.ns, id), payload: '0', qos: 1, retain: true },
      });
    } catch (err) {
      console.warn('[nibi/mqtt] could not create a client', err);
      scheduleRetry();
      return;
    }
    client = c;
    c.on('connect', () => {
      if (live()) onConnect(c);
    });
    c.on('close', () => {
      if (live()) dropped();
    });
    c.on('error', (err) => {
      if (live()) console.warn('[nibi/mqtt]', err.message);
    });
    c.on('message', (topic, payload) => {
      if (live()) onMessage(topic, payload);
    });
    c.on('packetsend', (packet) => o.count(packetBytes(packet), 0));
    c.on('packetreceive', (packet) => {
      o.count(0, packetBytes(packet));
      if (live() && packet.cmd === 'pingresp') onPong();
    });
  }

  // ── incoming ──

  function onMessage(topic: string, payload: Uint8Array): void {
    const parsed = parseTopic(o.ns, topic);
    if (!parsed || !me) return;
    switch (parsed.kind) {
      case 'loc': {
        // The broker session can still hold a subscription to someone who was unfriended.
        if (!friends.has(parsed.id) || payload.byteLength !== LOCATION_PACKET_BYTES) return;
        const fix = decodeLocation(parsed.id, payload);
        if (fix) for (const cb of locationCbs) cb(fix);
        return;
      }
      case 'pres':
        if (friends.has(parsed.id)) online.set(parsed.id, decoder.decode(payload) === '1');
        return;
      case 'sig': {
        if (parsed.id !== me) return;
        const env = decodeSignal(decoder.decode(payload));
        if (!env || env.from === me) return;
        if (isStaleInvite(env, now(), connectedAt)) return;
        // QoS 1 is at-least-once: the same signal can be delivered twice.
        const key = `${env.from}|${env.signal.type}|${env.signal.callId}|${env.ts}`;
        if (recentSignals.includes(key)) return;
        recentSignals.push(key);
        if (recentSignals.length > 40) recentSignals.shift();
        for (const cb of signalCbs) cb(env.from, env.signal);
        return;
      }
      case 'nudge': {
        if (parsed.id !== me) return;
        const hint = decodeNudge(decoder.decode(payload));
        if (hint && hint.from !== me) for (const cb of nudgeCbs) cb(hint.from, hint.nudge);
        return;
      }
    }
  }

  // ── browser events ──

  function wake(): void {
    if (!me) return;
    if (client?.connected) {
      // The socket may have died while the app was asleep; a ping finds out quickly.
      ping();
      return;
    }
    if (client) return; // an attempt is already in flight
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    attempt = 0;
    open();
  }

  const onVisibility = (): void => {
    syncPingTimer();
    if (!hidden()) wake();
  };

  function listen(on: boolean): void {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    if (on) {
      window.addEventListener('online', wake);
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
    } else {
      window.removeEventListener('online', wake);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
    }
  }

  function subscribe<T>(set: Set<T>, cb: T): Unsub {
    set.add(cb);
    return () => {
      set.delete(cb);
    };
  }

  function stop(opts?: { forget?: boolean }): void {
    const c = client;
    const id = me;
    me = null;
    client = null;
    generation += 1;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    stopPing();
    listen(false);
    pendingFix = null;
    friends = new Set();
    friendsKnown = false;
    pruneDue = false;
    active = new Set();
    online.clear();
    if (c) {
      try {
        if (c.connected && id) {
          // A clean goodbye: the will is not published after a DISCONNECT.
          c.publish(presenceTopic(o.ns, id), '0', { qos: 0, retain: true });
          // An empty retained payload deletes the retained location.
          if (opts?.forget) c.publish(topics.location(o.ns, id), '', { qos: 0, retain: true });
        }
        c.end(false);
      } catch {
        // already closed
      }
    }
    o.link.mqttDown();
    o.link.expectMqtt(false);
  }

  return {
    start(id) {
      if (me === id && client) return;
      if (me) stop();
      me = id;
      attempt = 0;
      o.link.expectMqtt(true);
      listen(true);
      open();
    },

    stop,

    user: () => me,
    connected: () => client?.connected === true,

    setFriends(ids) {
      friends = new Set(ids);
      friendsKnown = true;
      syncSubscriptions(false);
    },

    publishLocation(fix) {
      if (!me) return;
      const c = client;
      if (!c?.connected) {
        pendingFix = fix;
        return;
      }
      sendFix(c, me, fix);
    },

    sendSignal(to, signal) {
      const c = client;
      const from = me;
      if (!c?.connected || !from) return Promise.reject(new NibiError('offline'));
      return new Promise<void>((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new NibiError('offline', 'The call signal was not acknowledged')),
          SIGNAL_ACK_MS,
        );
        c.publish(
          topics.signal(o.ns, to),
          encodeSignal(from, signal, now()),
          { qos: 1, retain: false },
          (err) => {
            clearTimeout(timer);
            if (err) reject(new NibiError('offline', err.message));
            else resolve();
          },
        );
      });
    },

    nudge(to, hint) {
      const c = client;
      if (!c?.connected || !me) return;
      const text = encodeNudge(me, hint);
      for (const id of new Set(to)) {
        if (id !== me) c.publish(topics.nudge(o.ns, id), text, { qos: 1, retain: false });
      }
    },

    onLocation: (cb) => subscribe(locationCbs, cb),
    onSignal: (cb) => subscribe(signalCbs, cb),
    onNudge: (cb) => subscribe(nudgeCbs, cb),
    onConnect: (cb) => subscribe(connectCbs, cb),

    presence: () => Object.fromEntries(online),

    wake,
  };
}
