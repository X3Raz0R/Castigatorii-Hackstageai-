/**
 * Link quality: what the UI adapts to ('online' | 'weak' | 'offline').
 *
 * Derived from three signals, cheapest first:
 *  1. `navigator.onLine` — the OS says there is no network at all.
 *  2. The MQTT connection — up or down, and how often it had to reconnect.
 *  3. Round-trip time of a 2-byte MQTT ping sent every 30 s.
 * When MQTT is down but Supabase still answers (a venue Wi-Fi that blocks the
 * broker port), the link is 'weak', not 'offline': text still goes through.
 */
import type { LinkStatus, Unsub } from '@shared/contracts';

/** Smoothed ping latency above which the link is 'weak'… */
export const WEAK_LATENCY_MS = 1_200;
/** …and below which it is 'online' again (hysteresis, so the chip does not flicker). */
export const RECOVER_LATENCY_MS = 800;
/** This many reconnects inside RECONNECT_WINDOW_MS means the link is flapping. */
export const FLAPPING_RECONNECTS = 3;
export const RECONNECT_WINDOW_MS = 120_000;
/** A dropped connection is given this long to come back before the link is 'offline'. */
export const BLIP_GRACE_MS = 6_000;
/** An HTTP answer this recent proves the network works even without MQTT. */
export const HTTP_FRESH_MS = 30_000;

export interface LinkInputs {
  /** `navigator.onLine`. */
  browserOnline: boolean;
  /** False before sign-in, when there is no MQTT connection to judge by. */
  mqttExpected: boolean;
  mqttConnected: boolean;
  everConnected: boolean;
  /** How long MQTT has been down (0 while connected). */
  downForMs: number;
  /** Smoothed ping round trip; null until the first pong on this connection. */
  latencyMs: number | null;
  /** A ping has been waiting for its pong for too long. */
  pingLate: boolean;
  /** Reconnects inside the window. */
  recentReconnects: number;
  /** Age of the last successful HTTP response; null if none (or the last one failed). */
  httpOkAgoMs: number | null;
}

export function deriveLink(i: LinkInputs, prev: LinkStatus = 'online'): LinkStatus {
  if (!i.browserOnline) return 'offline';
  if (!i.mqttExpected) return 'online';

  if (i.mqttConnected) {
    if (i.pingLate) return 'weak';
    if (i.recentReconnects >= FLAPPING_RECONNECTS) return 'weak';
    if (i.latencyMs !== null) {
      const limit = prev === 'weak' ? RECOVER_LATENCY_MS : WEAK_LATENCY_MS;
      if (i.latencyMs >= limit) return 'weak';
    }
    return 'online';
  }

  // MQTT is down.
  if (i.httpOkAgoMs !== null && i.httpOkAgoMs < HTTP_FRESH_MS) return 'weak';
  if (i.downForMs < BLIP_GRACE_MS) {
    // Start-up: trust the browser while the first connection is being made.
    return i.everConnected ? 'weak' : 'online';
  }
  return 'offline';
}

/** 1 s, 2 s, 4 s … capped at 30 s, ±20 % so a crowd does not reconnect in step. */
export function backoffMs(attempt: number, random: () => number = Math.random): number {
  const base = Math.min(30_000, 1_000 * 2 ** Math.min(Math.max(attempt, 0), 5));
  return Math.round(base * (0.8 + 0.4 * random()));
}

export interface LinkWatchOptions {
  now?: () => number;
  isOnline?: () => boolean;
  /** How often time-based transitions are re-evaluated. 0 disables the timer (tests). */
  tickMs?: number;
}

export interface LinkWatch {
  status(): LinkStatus;
  /** Calls back immediately with the current status, then on every change. */
  onStatus(cb: (status: LinkStatus) => void): Unsub;
  /** Whether an MQTT connection should exist (a user is signed in). */
  expectMqtt(expected: boolean): void;
  mqttUp(): void;
  mqttDown(): void;
  pong(rttMs: number): void;
  pingLate(): void;
  /** Outcome of any HTTP request to Supabase. */
  http(ok: boolean): void;
  /** Tiny request used to tell "broker unreachable" from "no network"; result arrives via `http`. */
  setProbe(probe: (() => void) | null): void;
  /** Re-evaluate now (browser online/offline event, timer). */
  refresh(): void;
  dispose(): void;
}

const PROBE_AFTER_DOWN_MS = 8_000;
const PROBE_EVERY_MS = 20_000;

function browserOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

export function createLinkWatch(options: LinkWatchOptions = {}): LinkWatch {
  const now = options.now ?? Date.now;
  const isOnline = options.isOnline ?? browserOnline;
  const tickMs = options.tickMs ?? 2_000;

  const cbs = new Set<(status: LinkStatus) => void>();
  let expected = false;
  let connected = false;
  let everConnected = false;
  let downSince = now();
  let latency: number | null = null;
  let late = false;
  let reconnects: number[] = [];
  let httpOkAt: number | null = null;
  let probe: (() => void) | null = null;
  let lastProbeAt = 0;
  let timer: ReturnType<typeof setInterval> | null = null;

  function inputs(): LinkInputs {
    const t = now();
    reconnects = reconnects.filter((at) => t - at < RECONNECT_WINDOW_MS);
    return {
      browserOnline: isOnline(),
      mqttExpected: expected,
      mqttConnected: connected,
      everConnected,
      downForMs: connected ? 0 : t - downSince,
      latencyMs: latency,
      pingLate: late,
      recentReconnects: reconnects.length,
      httpOkAgoMs: httpOkAt === null ? null : t - httpOkAt,
    };
  }

  let status: LinkStatus = deriveLink(inputs());

  function evaluate(): void {
    const next = deriveLink(inputs(), status);
    if (next === status) return;
    status = next;
    for (const cb of cbs) cb(status);
  }

  function maybeProbe(): void {
    if (!probe || !expected || connected || !isOnline()) return;
    const t = now();
    if (t - downSince < PROBE_AFTER_DOWN_MS || t - lastProbeAt < PROBE_EVERY_MS) return;
    if (httpOkAt !== null && t - httpOkAt < PROBE_EVERY_MS) return;
    lastProbeAt = t;
    try {
      probe();
    } catch {
      // the probe reports through http(); a throw just means "no evidence"
    }
  }

  function tick(): void {
    evaluate();
    maybeProbe();
  }

  const onNet = (): void => evaluate();
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('online', onNet);
    window.addEventListener('offline', onNet);
  }

  function ensureTimer(): void {
    if (timer || tickMs <= 0) return;
    timer = setInterval(tick, tickMs);
    // Node (tests, scripts) must not be kept alive by this timer; browsers have no unref.
    (timer as unknown as { unref?: () => void }).unref?.();
  }

  return {
    status: () => status,

    onStatus(cb) {
      cbs.add(cb);
      ensureTimer();
      cb(status);
      return () => {
        cbs.delete(cb);
      };
    },

    expectMqtt(next) {
      if (next === expected) return;
      expected = next;
      if (next) {
        // A fresh sign-in gets the start-up grace period again.
        everConnected = false;
        downSince = now();
        reconnects = [];
        ensureTimer();
      }
      evaluate();
    },

    mqttUp() {
      if (connected) return;
      connected = true;
      if (everConnected) reconnects.push(now());
      everConnected = true;
      late = false;
      latency = null;
      evaluate();
    },

    mqttDown() {
      if (!connected) return;
      connected = false;
      downSince = now();
      late = false;
      evaluate();
    },

    pong(rttMs) {
      late = false;
      latency = latency === null ? rttMs : latency * 0.6 + rttMs * 0.4;
      evaluate();
    },

    pingLate() {
      late = true;
      evaluate();
    },

    http(ok) {
      httpOkAt = ok ? now() : null;
      evaluate();
    },

    setProbe(next) {
      probe = next;
    },

    refresh: tick,

    dispose() {
      if (timer) clearInterval(timer);
      timer = null;
      cbs.clear();
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('online', onNet);
        window.removeEventListener('offline', onNet);
      }
    },
  };
}
