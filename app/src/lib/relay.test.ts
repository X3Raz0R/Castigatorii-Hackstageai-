import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ClientMsg, ServerMsg } from '@shared/v2';

const HOME = 'http://localhost:5180';
const LAN = 'http://192.168.137.1:5180';
const WELCOME: ServerMsg = { t: 'welcome', guests: [], online: [], groups: [], shots: [], locations: [], wall: [], portals: [] };

/** Addresses that answer. Everything else hangs, like a network that swallows packets. */
let alive: Set<string>;
let silent: boolean;
let sockets: FakeSocket[];
let puts: { aborted: boolean }[];

class FakeSocket {
  static OPEN = 1;
  readyState = 0;
  sent: ClientMsg[] = [];
  onopen?: () => void;
  onclose?: () => void;
  onmessage?: (e: { data: string }) => void;
  url: string;
  constructor(url: string) {
    this.url = url;
    sockets.push(this);
    setTimeout(() => {
      if (!alive.has(url.replace(/^ws/, 'http').replace(/\/ws$/, ''))) return;
      this.readyState = 1;
      this.onopen?.();
    }, 5);
  }
  say(msg: ServerMsg): void {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
  send(data: string): void {
    const msg = JSON.parse(data) as ClientMsg;
    this.sent.push(msg);
    if (silent) return;
    if (msg.t === 'hello') this.say(WELCOME);
    if (msg.t === 'ping') this.say({ t: 'pong', at: msg.at });
  }
  close(): void {
    this.readyState = 3;
  }
  drop(): void {
    this.readyState = 3;
    this.onclose?.();
  }
}

const fakeFetch = (input: string, init: RequestInit = {}): Promise<Response> =>
  new Promise((resolve, reject) => {
    const put = { aborted: false };
    if (init.method === 'PUT') puts.push(put);
    init.signal?.addEventListener('abort', () => {
      put.aborted = true;
      reject(new Error('aborted'));
    });
    const { origin, pathname } = new URL(input);
    if (!alive.has(origin) || init.method === 'PUT') return;
    resolve(Response.json(pathname === '/info' ? { urls: [LAN] } : { ok: true }));
  });

const load = () => import('./relay');
const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  alive = new Set([HOME]);
  silent = false;
  sockets = [];
  puts = [];
  const kept = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  });
  vi.stubGlobal('location', new URL('http://localhost:5173/'));
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('fetch', fakeFetch);
  // The real one does not follow the fake clock.
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    const c = new AbortController();
    setTimeout(() => c.abort(), ms);
    return c.signal;
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('which address', () => {
  it('learns the Wi-Fi address over the cable and moves to it when the cable is pulled out', async () => {
    const r = await load();
    r.connectRelay();
    await tick(50);
    expect(r.useRelay.getState()).toMatchObject({ status: 'online', url: HOME, lan: [LAN] });
    alive = new Set([LAN]);
    sockets.at(-1)!.drop();
    await tick(1500);
    expect(r.useRelay.getState()).toMatchObject({ status: 'online', url: LAN });
  });

  it('a scanned address nobody can reach does not cost the one that works', async () => {
    const r = await load();
    r.connectRelay();
    await tick(50);
    r.useRelay.getState().setUrl('http://10.0.0.9:5180');
    await tick(1500);
    expect(r.useRelay.getState()).toMatchObject({ status: 'online', url: HOME });
  });

  it('scanning the laptop it already talks to changes nothing', async () => {
    const r = await load();
    r.connectRelay();
    await tick(50);
    r.useRelay.getState().setUrl(LAN);
    // An old printed portal code, from when each portal had its own port.
    r.useRelay.getState().setUrl(LAN.replace(':5180', ':5184'));
    await tick(500);
    expect(sockets).toHaveLength(1);
    expect(r.useRelay.getState().status).toBe('online');
  });

  it('keeps trying while nothing answers', async () => {
    alive = new Set();
    const r = await load();
    r.connectRelay();
    await tick(20_000);
    alive = new Set([HOME]);
    await tick(6000);
    expect(r.useRelay.getState().status).toBe('online');
  });

  it('reads the single address older versions stored', async () => {
    localStorage.setItem('nibi2:relay', JSON.stringify(LAN));
    alive = new Set([LAN]);
    const r = await load();
    r.connectRelay();
    await tick(50);
    expect(r.useRelay.getState().url).toBe(LAN);
  });
});

describe('dead connections', () => {
  it('a new connection ends the uploads of the old one', async () => {
    const r = await load();
    r.connectRelay();
    await tick(50);
    const upload = r.uploadMedia('a', 'main', new Blob(['x'])).catch(() => 'stopped');
    r.connectRelay();
    expect(await upload).toBe('stopped');
    expect(puts[0].aborted).toBe(true);
  });

  it('a message counts only when the relay answered after it', async () => {
    const r = await load();
    r.connectRelay();
    await tick(50);
    await expect(r.sendConfirmed({ t: 'loc', lng: 1, lat: 1 })).resolves.toBeUndefined();
    silent = true;
    const lost = r.sendConfirmed({ t: 'loc', lng: 1, lat: 1 }).catch((e: Error) => e.message);
    await tick(4100);
    expect(await lost).toBe('relay did not confirm');
  });

  it('asks to join a group again after the socket it went into turns out dead', async () => {
    const { openLink } = await import('./deepLinks');
    const r = await load();
    r.connectRelay();
    await tick(50);
    openLink('nibi://j/PLAJA7');
    const joins = () => sockets.flatMap((s) => s.sent).filter((m) => m.t === 'group.join').length;
    expect(joins()).toBe(1);
    sockets.at(-1)!.drop();
    await tick(1000);
    expect(joins()).toBe(2);
    sockets.at(-1)!.say({ t: 'group.notFound', code: 'PLAJA7' });
    sockets.at(-1)!.drop();
    await tick(1500);
    expect(joins()).toBe(2);
  });
});
