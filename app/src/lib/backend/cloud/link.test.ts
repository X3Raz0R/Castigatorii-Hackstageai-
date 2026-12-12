import { describe, expect, it } from 'vitest';
import type { LinkStatus } from '@shared/contracts';
import {
  BLIP_GRACE_MS,
  FLAPPING_RECONNECTS,
  RECOVER_LATENCY_MS,
  WEAK_LATENCY_MS,
  backoffMs,
  createLinkWatch,
  deriveLink,
} from './link';
import type { LinkInputs } from './link';

const healthy: LinkInputs = {
  browserOnline: true,
  mqttExpected: true,
  mqttConnected: true,
  everConnected: true,
  downForMs: 0,
  latencyMs: 120,
  pingLate: false,
  recentReconnects: 0,
  httpOkAgoMs: null,
};

describe('deriveLink', () => {
  it('is offline whenever the OS says so', () => {
    expect(deriveLink({ ...healthy, browserOnline: false })).toBe('offline');
  });

  it('trusts the browser before sign-in', () => {
    expect(deriveLink({ ...healthy, mqttExpected: false, mqttConnected: false })).toBe('online');
  });

  it('is online with a fast connection', () => {
    expect(deriveLink(healthy)).toBe('online');
  });

  it('is weak on high latency, late pings or flapping', () => {
    expect(deriveLink({ ...healthy, latencyMs: WEAK_LATENCY_MS + 1 })).toBe('weak');
    expect(deriveLink({ ...healthy, pingLate: true })).toBe('weak');
    expect(deriveLink({ ...healthy, recentReconnects: FLAPPING_RECONNECTS })).toBe('weak');
  });

  it('uses hysteresis so the chip does not flicker', () => {
    const mid = (WEAK_LATENCY_MS + RECOVER_LATENCY_MS) / 2;
    expect(deriveLink({ ...healthy, latencyMs: mid }, 'online')).toBe('online');
    expect(deriveLink({ ...healthy, latencyMs: mid }, 'weak')).toBe('weak');
    expect(deriveLink({ ...healthy, latencyMs: RECOVER_LATENCY_MS - 1 }, 'weak')).toBe('online');
  });

  it('handles MQTT being down', () => {
    const down = { ...healthy, mqttConnected: false, latencyMs: null };
    // A short blip after a working connection
    expect(deriveLink({ ...down, downForMs: 1_000 })).toBe('weak');
    // Still connecting for the first time
    expect(deriveLink({ ...down, everConnected: false, downForMs: 1_000 })).toBe('online');
    // Down for long, nothing else works
    expect(deriveLink({ ...down, downForMs: BLIP_GRACE_MS + 1 })).toBe('offline');
    // Down for long but HTTP answers: broker blocked, text still goes through
    expect(deriveLink({ ...down, downForMs: 60_000, httpOkAgoMs: 1_000 })).toBe('weak');
  });
});

describe('backoffMs', () => {
  it('doubles up to a cap with jitter', () => {
    const mid = (): number => 0.5;
    expect(backoffMs(0, mid)).toBe(1_000);
    expect(backoffMs(1, mid)).toBe(2_000);
    expect(backoffMs(3, mid)).toBe(8_000);
    expect(backoffMs(50, mid)).toBe(30_000);
    expect(backoffMs(0, () => 0)).toBe(800);
    expect(backoffMs(0, () => 1)).toBe(1_200);
  });
});

describe('createLinkWatch', () => {
  it('follows MQTT state, pongs and reconnects', () => {
    let t = 0;
    let online = true;
    const watch = createLinkWatch({ now: () => t, isOnline: () => online, tickMs: 0 });
    const seen: LinkStatus[] = [];
    watch.onStatus((s) => seen.push(s));
    expect(seen).toEqual(['online']);

    watch.expectMqtt(true);
    watch.mqttUp();
    watch.pong(100);
    expect(watch.status()).toBe('online');

    watch.pong(3_000);
    watch.pong(3_000);
    expect(watch.status()).toBe('weak');

    watch.pong(50);
    watch.pong(50);
    watch.pong(50);
    expect(watch.status()).toBe('online');

    watch.mqttDown();
    expect(watch.status()).toBe('weak'); // blip
    t += BLIP_GRACE_MS + 10;
    watch.refresh();
    expect(watch.status()).toBe('offline');

    watch.http(true);
    expect(watch.status()).toBe('weak');

    online = false;
    watch.refresh();
    expect(watch.status()).toBe('offline');

    online = true;
    t += 1_000;
    watch.mqttUp();
    expect(watch.status()).toBe('online');

    // Flapping: three reconnects inside the window
    for (let i = 0; i < 2; i++) {
      watch.mqttDown();
      watch.mqttUp();
    }
    expect(watch.status()).toBe('weak');
    watch.dispose();
  });
});
