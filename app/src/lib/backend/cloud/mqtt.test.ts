import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CallSignal, LocationFix } from '@shared/contracts';
import { LOCATION_PACKET_BYTES, encodeLocation } from '@shared/wire';
import { memoryKV } from '@/lib/storage';
import { createLinkWatch } from './link';
import { KEEPALIVE_SEC, createRealtime, packetBytes } from './mqtt';
import type { MqttConnectOptions, MqttLike, PacketLike, Realtime } from './mqtt';
import { encodeSignal, presenceTopic } from './topics';
import type { Qos } from './topics';

type Handler = (...args: never[]) => void;

interface Published {
  topic: string;
  payload: string | Uint8Array;
  qos: Qos;
  retain: boolean;
}

/** In-memory stand-in for one mqtt.js connection. */
class FakeClient implements MqttLike {
  connected = false;
  handlers = new Map<string, Handler[]>();
  published: Published[] = [];
  subscribed: Record<string, Qos>[] = [];
  unsubscribed: string[][] = [];
  pings = 0;
  ended: boolean | null = null;
  url: string;
  options: MqttConnectOptions;

  constructor(url: string, options: MqttConnectOptions) {
    this.url = url;
    this.options = options;
  }

  on(event: string, cb: Handler): void {
    const list = this.handlers.get(event) ?? [];
    list.push(cb);
    this.handlers.set(event, list);
  }

  emit(event: string, ...args: unknown[]): void {
    for (const cb of this.handlers.get(event) ?? []) (cb as (...a: unknown[]) => void)(...args);
  }

  publish(topic: string, payload: string | Uint8Array, opts: { qos: Qos; retain: boolean }, cb?: (err?: Error | null) => void): void {
    this.published.push({ topic, payload, ...opts });
    this.emit('packetsend', { cmd: 'publish', topic, payload, qos: opts.qos } satisfies PacketLike);
    cb?.(null);
  }

  subscribe(subs: Record<string, Qos>, cb?: (err?: Error | null) => void): void {
    this.subscribed.push(subs);
    cb?.(null);
  }

  unsubscribe(topicList: string[]): void {
    this.unsubscribed.push(topicList);
  }

  ping(): void {
    this.pings += 1;
  }

  end(force: boolean): void {
    this.ended = force;
    this.connected = false;
  }

  /** Broker accepted the connection. */
  open(): void {
    this.connected = true;
    this.emit('connect');
  }

  /** Socket dropped. */
  drop(): void {
    this.connected = false;
    this.emit('close');
  }

  deliver(topic: string, payload: string | Uint8Array): void {
    const bytes = typeof payload === 'string' ? new TextEncoder().encode(payload) : payload;
    this.emit('packetreceive', { cmd: 'publish', topic, payload: bytes, qos: 0 } satisfies PacketLike);
    this.emit('message', topic, bytes);
  }

  pong(): void {
    this.emit('packetreceive', { cmd: 'pingresp' } satisfies PacketLike);
  }

  allSubscribed(): string[] {
    return this.subscribed.flatMap((s) => Object.keys(s));
  }
}

const NS = 'test';
const ME = 'NIBI-MMMM';
const FRIEND = 'NIBI-FFFF';
const STRANGER = 'NIBI-SSSS';

function fix(over: Partial<LocationFix> = {}): LocationFix {
  return { userId: ME, lat: 44.0123456, lng: 28.6543219, acc: 6, ts: 1_700_000_000_000, ...over };
}

describe('realtime engine over a fake broker', () => {
  let clients: FakeClient[];
  let bytes: { up: number; down: number };
  let rt: Realtime;
  let link: ReturnType<typeof createLinkWatch>;
  let t: number;

  beforeEach(() => {
    vi.useFakeTimers();
    t = 1_000_000;
    clients = [];
    bytes = { up: 0, down: 0 };
    link = createLinkWatch({ now: () => t, isOnline: () => true, tickMs: 0 });
    rt = createRealtime({
      url: 'wss://broker.test/mqtt',
      ns: NS,
      factory: (url, options) => {
        const c = new FakeClient(url, options);
        clients.push(c);
        return c;
      },
      link,
      count: (up, down) => {
        bytes.up += up;
        bytes.down += down;
      },
      deviceTag: 'dev1',
      storage: memoryKV(),
      now: () => t,
      isOnline: () => true,
    });
  });

  afterEach(() => {
    rt.stop();
    link.dispose();
    vi.useRealTimers();
  });

  function connect(): FakeClient {
    rt.start(ME);
    const c = clients.at(-1)!;
    c.open();
    return c;
  }

  it('opens a persistent session tuned for mobile, with a last will', () => {
    rt.start(ME);
    const o = clients[0]!.options;
    expect(o.clean).toBe(false);
    expect(o.keepalive).toBe(KEEPALIVE_SEC);
    expect(o.clientId).toBe(`nibi-${NS}-${ME}-dev1`);
    expect(o.will).toEqual({ topic: presenceTopic(NS, ME), payload: '0', qos: 1, retain: true });
  });

  it('subscribes to my inboxes and to accepted friends, and follows friend-list changes', () => {
    const c = connect();
    expect(c.allSubscribed().sort()).toEqual([`nibi/${NS}/nudge/${ME}`, `nibi/${NS}/sig/${ME}`]);

    rt.setFriends([FRIEND]);
    expect(c.subscribed.at(-1)).toEqual({ [`nibi/${NS}/loc/${FRIEND}`]: 0, [`nibi/${NS}/pres/${FRIEND}`]: 0 });

    rt.setFriends([STRANGER]);
    expect(c.unsubscribed.at(-1)?.sort()).toEqual([`nibi/${NS}/loc/${FRIEND}`, `nibi/${NS}/pres/${FRIEND}`]);
    expect(Object.keys(c.subscribed.at(-1)!)).toContain(`nibi/${NS}/loc/${STRANGER}`);
  });

  it('publishes my location as a retained 16-byte QoS 0 packet', () => {
    const c = connect();
    rt.publishLocation(fix({ heading: 270 }));
    const sent = c.published.find((p) => p.topic === `nibi/${NS}/loc/${ME}`)!;
    expect(sent.qos).toBe(0);
    expect(sent.retain).toBe(true);
    expect(sent.payload).toBeInstanceOf(Uint8Array);
    expect((sent.payload as Uint8Array).byteLength).toBe(LOCATION_PACKET_BYTES);
    expect([...(sent.payload as Uint8Array)]).toEqual([...encodeLocation(fix({ heading: 270 }))]);
  });

  it('keeps only the newest fix while disconnected and sends it on reconnect', () => {
    rt.start(ME);
    rt.publishLocation(fix({ ts: 1_700_000_001_000 }));
    rt.publishLocation(fix({ ts: 1_700_000_002_000, lat: 44.5 }));
    const c = clients[0]!;
    expect(c.published).toEqual([]);
    c.open();
    const locs = c.published.filter((p) => p.topic.includes('/loc/'));
    expect(locs).toHaveLength(1);
    expect([...(locs[0]!.payload as Uint8Array)]).toEqual([...encodeLocation(fix({ ts: 1_700_000_002_000, lat: 44.5 }))]);
  });

  it('decodes friends’ location packets and ignores strangers and junk', () => {
    const c = connect();
    rt.setFriends([FRIEND]);
    const got: LocationFix[] = [];
    rt.onLocation((f) => got.push(f));
    c.deliver(`nibi/${NS}/loc/${FRIEND}`, encodeLocation(fix({ userId: FRIEND, background: true })));
    c.deliver(`nibi/${NS}/loc/${STRANGER}`, encodeLocation(fix({ userId: STRANGER })));
    c.deliver(`nibi/${NS}/loc/${FRIEND}`, new Uint8Array(3));
    c.deliver(`nibi/${NS}/loc/${FRIEND}`, ''); // retained message deleted
    expect(got).toHaveLength(1);
    expect(got[0]).toMatchObject({ userId: FRIEND, background: true, acc: 6 });
    expect(got[0]!.lat).toBeCloseTo(44.0123456, 6);
  });

  it('reconnects with backoff and resubscribes so retained locations are resent', () => {
    const c1 = connect();
    rt.setFriends([FRIEND]);
    c1.drop();
    expect(clients).toHaveLength(1);
    vi.advanceTimersByTime(1_300);
    expect(clients).toHaveLength(2);
    const c2 = clients[1]!;
    c2.open();
    expect(c2.allSubscribed()).toContain(`nibi/${NS}/loc/${FRIEND}`);
  });

  it('sends call signals at QoS 1 and receives them once', async () => {
    const c = connect();
    const signal: CallSignal = { type: 'invite', callId: 'c1', room: 'call-x', media: 'audio' };
    await rt.sendSignal(FRIEND, signal);
    const sent = c.published.find((p) => p.topic === `nibi/${NS}/sig/${FRIEND}`)!;
    expect(sent.qos).toBe(1);
    expect(sent.retain).toBe(false);

    const got: [string, CallSignal][] = [];
    rt.onSignal((from, s) => got.push([from, s]));
    t += 10_000;
    const text = encodeSignal(FRIEND, { type: 'accept', callId: 'c1' }, t);
    c.deliver(`nibi/${NS}/sig/${ME}`, text);
    c.deliver(`nibi/${NS}/sig/${ME}`, text); // QoS 1 duplicate
    expect(got).toEqual([[FRIEND, { type: 'accept', callId: 'c1' }]]);
  });

  it('rejects signals while offline', async () => {
    rt.start(ME);
    await expect(rt.sendSignal(FRIEND, { type: 'hangup', callId: 'c' })).rejects.toMatchObject({ code: 'offline' });
  });

  it('measures ping round trips into the link status', () => {
    const c = connect();
    expect(c.pings).toBe(1);
    t += 2_000;
    c.pong();
    expect(link.status()).toBe('weak'); // 2 s round trip
    vi.advanceTimersByTime(30_000);
    expect(c.pings).toBe(2);
    t += 40;
    c.pong();
    vi.advanceTimersByTime(30_000);
    t += 40;
    c.pong();
    vi.advanceTimersByTime(30_000);
    t += 40;
    c.pong();
    expect(link.status()).toBe('online');
  });

  it('counts every byte up and down', () => {
    const c = connect();
    const before = { ...bytes };
    rt.publishLocation(fix());
    // fixed header 2 + topic (2 + len) + 16-byte payload
    const topicLen = `nibi/${NS}/loc/${ME}`.length;
    expect(bytes.up - before.up).toBe(2 + 2 + topicLen + 16);
    rt.setFriends([FRIEND]);
    c.deliver(`nibi/${NS}/loc/${FRIEND}`, encodeLocation(fix({ userId: FRIEND })));
    expect(bytes.down - before.down).toBe(packetBytes({ cmd: 'publish', topic: `nibi/${NS}/loc/${FRIEND}`, payload: new Uint8Array(16) }));
  });

  it('says goodbye and can forget my retained location on sign-out', () => {
    const c = connect();
    rt.stop({ forget: true });
    expect(c.published.some((p) => p.topic === presenceTopic(NS, ME) && p.payload === '0')).toBe(true);
    expect(c.published.some((p) => p.topic === `nibi/${NS}/loc/${ME}` && p.payload === '' && p.retain)).toBe(true);
    expect(c.ended).toBe(false);
  });
});
