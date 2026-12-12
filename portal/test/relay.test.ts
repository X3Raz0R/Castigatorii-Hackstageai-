import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { WebSocket } from 'ws';
import type { ClientMsg, Group, Guest, ServerMsg, Shot } from '../../shared/v2.ts';
import { rankAddresses } from '../server/lan.ts';
import { asShot } from '../server/validate.ts';
import { createRelay } from '../server/relay.ts';
import type { Relay } from '../server/relay.ts';

const GATE = 'gate-tokyo';
let dir: string;
let relay: Relay;
let open: WebSocket[] = [];

beforeEach(async () => {
  dir = mkdtempSync(join(tmpdir(), 'nibi-relay-'));
  relay = await createRelay({ port: 0, dataDir: dir });
});

afterEach(async () => {
  open.forEach((w) => w.terminate());
  open = [];
  await relay.close();
  rmSync(dir, { recursive: true, force: true });
});

class Client {
  readonly inbox: ServerMsg[] = [];
  readonly ws: WebSocket;
  constructor() {
    this.ws = new WebSocket(`ws://127.0.0.1:${relay.port}/ws`);
    open.push(this.ws);
    this.ws.on('message', (d, binary) => {
      if (!binary) this.inbox.push(JSON.parse(d.toString()) as ServerMsg);
    });
  }
  send(msg: ClientMsg): void {
    this.ws.send(JSON.stringify(msg));
  }
  async next<T extends ServerMsg['t']>(t: T): Promise<Extract<ServerMsg, { t: T }>> {
    for (let i = 0; i < 200; i++) {
      const at = this.inbox.findIndex((m) => m.t === t);
      if (at >= 0) return this.inbox.splice(at, 1)[0] as Extract<ServerMsg, { t: T }>;
      await new Promise((r) => setTimeout(r, 5));
    }
    throw new Error(`no ${t}; got ${this.inbox.map((m) => m.t).join()}`);
  }
  /** Everything sent before this has been handled once the pong is back. */
  async settle(): Promise<void> {
    this.send({ t: 'ping', at: 1 });
    await this.next('pong');
  }
}

const guest = (id: string): Guest => ({ id, name: id.toUpperCase(), hue: 10 });

async function connect(hello: ClientMsg): Promise<Client> {
  const c = new Client();
  await new Promise((r) => c.ws.once('open', r));
  c.send(hello);
  return c;
}
const phone = (id: string): Promise<Client> => connect({ t: 'hello', role: 'phone', guest: guest(id) });
const portal = (): Promise<Client> => connect({ t: 'hello', role: 'portal', gateId: GATE });

const shot = (id: string, over: Partial<Shot> = {}): Shot => ({
  id,
  authorId: 'ana',
  authorName: 'Ana',
  takenAt: 1000,
  media: 'photo',
  w: 1080,
  h: 1440,
  double: false,
  target: { kind: 'me' },
  zoneId: null,
  ...over,
});
const group = (over: Partial<Group> = {}): Group => ({
  id: 'g1',
  name: 'Plaja',
  code: 'PLAJA7',
  memberIds: ['ana'],
  createdAt: 1,
  ...over,
});

const url = (path: string): string => `http://127.0.0.1:${relay.port}${path}`;

test('media: stores, serves, ranges, limits, CORS and hostile ids', async () => {
  const body = Buffer.from('0123456789');
  const put = await fetch(url('/media/s1/main'), { method: 'PUT', body, headers: { 'Content-Type': 'image/jpeg' } });
  expect(put.status).toBe(200);
  expect(put.headers.get('access-control-allow-origin')).toBe('*');
  const got = await fetch(url('/media/s1/main'));
  expect(got.headers.get('content-type')).toBe('image/jpeg');
  expect(await got.text()).toBe('0123456789');
  const part = await fetch(url('/media/s1/main'), { headers: { Range: 'bytes=2-4' } });
  expect([part.status, await part.text()]).toEqual([206, '234']);
  expect((await fetch(url('/media/nope/main'))).status).toBe(404);

  const pre = await fetch(url('/media/s1/main'), { method: 'OPTIONS' });
  expect(pre.status).toBe(204);
  expect(pre.headers.get('access-control-allow-methods')).toContain('PUT');

  for (const id of ['..%2F..%2Fevil', '%2e%2e', 'a%2Fb', '%00']) {
    const r = await fetch(url(`/media/${id}/main`), { method: 'PUT', body });
    expect(r.status).toBeGreaterThanOrEqual(400);
  }
  const odd = await fetch(url('/media/a.b:c_d/main'), { method: 'PUT', body, headers: { 'Content-Type': 'text/html' } });
  expect(odd.status).toBe(200);
  expect((await fetch(url('/media/a.b:c_d/main'))).headers.get('content-type')).toBe('application/octet-stream');
  expect(readdirSync(dir)).toEqual(['media']);

  const big = await fetch(url('/media/big/main'), { method: 'PUT', body: Buffer.alloc(26 * 1024 * 1024) });
  expect(big.status).toBe(413);
  expect(await (await fetch(url('/health'))).json()).toEqual({ ok: true });
});

test('a throw reaches the portal and the confirmation comes back', async () => {
  const screen = await portal();
  await screen.next('welcome');
  const ana = await phone('ana');
  expect((await ana.next('welcome')).portals).toEqual([GATE]);

  ana.send({ t: 'portal.arm', gateId: GATE, shot: shot('s1') });
  expect((await screen.next('portal.arm')).shot.id).toBe('s1');
  ana.send({ t: 'portal.throw', gateId: GATE, shotId: 's1', speed: 7 });
  const thrown = await screen.next('portal.throw');
  expect([thrown.shot.authorName, thrown.speed]).toEqual(['Ana', 1]);
  screen.send({ t: 'portal.landed', gateId: GATE, shotId: 's1' });
  expect((await ana.next('portal.landed')).shotId).toBe('s1');
});

test('a portal that was away gets the arm and the throw it missed, once', async () => {
  const ana = await phone('ana');
  ana.send({ t: 'portal.arm', gateId: GATE, shot: shot('s1') });
  ana.send({ t: 'portal.throw', gateId: GATE, shotId: 's1', speed: 0.5 });
  await ana.settle();

  const first = await portal();
  expect((await first.next('welcome')).wall.map((s) => s.id)).toEqual(['s1']);
  await first.next('portal.arm');
  await first.next('portal.throw');
  first.send({ t: 'portal.landed', gateId: GATE, shotId: 's1' });
  await ana.next('portal.landed');

  const second = await portal();
  await second.settle();
  expect(second.inbox.some((m) => m.t === 'portal.throw')).toBe(false);
});

test('portals are announced, and a removed photo leaves the wall', async () => {
  const ana = await phone('ana');
  expect((await ana.next('welcome')).portals).toEqual([]);
  const screen = await portal();
  expect((await ana.next('portals')).gateIds).toEqual([GATE]);
  ana.send({ t: 'portal.arm', gateId: GATE, shot: shot('s1') });
  ana.send({ t: 'portal.throw', gateId: GATE, shotId: 's1', speed: 0.5 });
  await screen.next('portal.throw');
  // A phone may not clear the wall.
  ana.send({ t: 'portal.remove', gateId: GATE, shotId: 's1' });
  await ana.settle();
  expect((await (await portal()).next('welcome')).wall).toHaveLength(1);
  screen.send({ t: 'portal.remove', gateId: GATE, shotId: 's1' });
  await screen.next('portal.remove');
  expect((await (await portal()).next('welcome')).wall).toHaveLength(0);
});

test('a group shot reaches members only, and newcomers get the past', async () => {
  const [ana, bob, eve] = await Promise.all([phone('ana'), phone('bob'), phone('eve')]);
  ana.send({ t: 'group.create', group: group() });
  await ana.next('group');
  ana.send({ t: 'shot', shot: shot('early', { target: { kind: 'group', id: 'g1' } }) });
  await ana.settle();

  bob.send({ t: 'group.join', code: 'plaja7' });
  expect((await bob.next('group')).group.memberIds).toEqual(['ana', 'bob']);
  expect((await bob.next('guest')).guest.name).toBe('ANA');
  expect((await bob.next('shot')).shot.id).toBe('early');
  expect((await ana.next('guest')).guest.id).toBe('bob');

  ana.send({ t: 'shot', shot: shot('late', { target: { kind: 'group', id: 'g1' } }) });
  expect((await bob.next('shot')).shot.id).toBe('late');
  ana.send({ t: 'shot', shot: shot('direct', { target: { kind: 'person', id: 'bob' } }) });
  expect((await bob.next('shot')).shot.id).toBe('direct');
  ana.send({ t: 'shot', shot: shot('private') });
  // Nobody posts in someone else's name.
  eve.send({ t: 'shot', shot: shot('forged', { target: { kind: 'person', id: 'bob' } }) });
  await ana.settle();
  await eve.settle();
  await bob.settle();
  expect(eve.inbox.filter((m) => m.t === 'shot')).toEqual([]);
  expect(bob.inbox.filter((m) => m.t === 'shot')).toEqual([]);

  eve.send({ t: 'group.join', code: 'nope' });
  expect((await eve.next('group.notFound')).code).toBe('NOPE');
});

test('golf goes to the portal and its state to the player', async () => {
  const screen = await portal();
  const [ana, bob] = await Promise.all([phone('ana'), phone('bob')]);
  await bob.next('welcome');
  ana.send({ t: 'golf', gateId: GATE, ev: { e: 'join' } });
  expect((await screen.next('golf')).guest.id).toBe('ana');
  const state = { phase: 'aim', playerName: 'ANA', playerId: 'ana', shot: 1, shots: 3 } as const;
  screen.send({ t: 'golf.state', gateId: GATE, state });
  expect((await ana.next('golf.state')).state).toEqual(state);
  ana.ws.terminate();
  expect((await screen.next('golf')).ev).toEqual({ e: 'leave' });
  expect(bob.inbox.some((m) => m.t === 'golf.state')).toBe(false);
});

test('survives rubbish and a restart', async () => {
  const ana = await phone('ana');
  await ana.next('welcome');
  const bad: unknown[] = ['{', 'null', '[]', '{"t":"hello"}', '{"t":"portal.throw","gateId":{},"shotId":1}', '{"t":"shot","shot":{"id":"../x"}}'];
  bad.forEach((b) => ana.ws.send(String(b)));
  ana.ws.send(Buffer.from([1, 2, 3]));
  ana.send({ t: 'group.create', group: group() });
  await ana.next('group');
  ana.send({ t: 'loc', lng: 28.6, lat: 43.9 });
  ana.send({ t: 'portal.arm', gateId: GATE, shot: shot('s1') });
  ana.send({ t: 'portal.throw', gateId: GATE, shotId: 's1', speed: 0.5 });
  await ana.settle();
  await fetch(url('/media/s1/main'), { method: 'PUT', body: 'x', headers: { 'Content-Type': 'image/png' } });

  await relay.close();
  relay = await createRelay({ port: 0, dataDir: dir });
  expect((await fetch(url('/media/s1/main'))).headers.get('content-type')).toBe('image/png');
  expect((await (await portal()).next('welcome')).wall[0].authorName).toBe('Ana');
  expect((await (await phone('ana')).next('welcome')).groups[0].code).toBe('PLAJA7');
});

test('picks the Wi-Fi address', () => {
  const nics = [
    { name: 'Tailscale', address: '100.114.127.25' },
    { name: 'vEthernet (WSL (Hyper-V firewall))', address: '172.25.240.1' },
    { name: 'Npcap Loopback Adapter', address: '169.254.37.90' },
    { name: 'Ethernet', address: '192.168.1.5' },
    { name: 'Wi-Fi', address: '172.20.10.2' },
  ];
  expect(rankAddresses(nics)).toEqual(['172.20.10.2', '192.168.1.5']);
  expect(rankAddresses([...nics, { name: 'Local Area Connection* 10', address: '192.168.137.1' }])[0]).toBe('192.168.137.1');
});

test('the live picture reaches watchers only, newest first, and never piles up', async () => {
  const screen = await portal();
  const [ana, bob] = await Promise.all([phone('ana'), phone('bob')]);
  const frames: number[] = [];
  let strangers = 0;
  ana.ws.on('message', (d, binary) => {
    if (binary) frames.push((d as Buffer)[0]);
  });
  bob.ws.on('message', (_, binary) => {
    if (binary) strangers++;
  });
  screen.ws.send(Buffer.alloc(1000, 99)); // nobody watches yet
  await screen.settle();
  ana.send({ t: 'portal.watch', gateId: GATE, on: true });
  expect(await ana.next('portal.watchers')).toMatchObject({ count: 1 });
  await screen.next('portal.watchers'); // 0, with the welcome
  expect(await screen.next('portal.watchers')).toMatchObject({ count: 1 });

  screen.send({ t: 'portal.now', gateId: GATE, now: { mode: 'throw', author: 'Ana', showing: true } });
  expect(await ana.next('portal.now')).toMatchObject({ now: { author: 'Ana', showing: true } });

  // Ana confirms nothing: three arrive, the rest are dropped, not queued.
  for (let i = 1; i <= 10; i++) screen.ws.send(Buffer.alloc(60_000, i));
  await new Promise((r) => setTimeout(r, 150));
  expect(frames).toEqual([1, 2, 3]);
  for (let i = 0; i < 3; i++) ana.send({ t: 'portal.seen' });
  await new Promise((r) => setTimeout(r, 50));
  screen.ws.send(Buffer.alloc(60_000, 11));
  await new Promise((r) => setTimeout(r, 80));
  expect(frames).toEqual([1, 2, 3, 11]);

  ana.ws.terminate();
  expect(await screen.next('portal.watchers')).toMatchObject({ count: 0 });
  expect(strangers).toBe(0);
});

test('a portal measured by one phone is known to all, also after a restart', async () => {
  const [ana, bob] = await Promise.all([phone('ana'), phone('bob')]);
  await bob.settle();
  ana.send({ t: 'portal.anchor', gateId: GATE, lng: 26.1, lat: 44.4, accuracy: 120 }); // too vague
  ana.send({ t: 'portal.anchor', gateId: GATE, lng: 26.2, lat: 44.5, accuracy: 12 });
  expect(await bob.next('portal.anchor')).toMatchObject({ anchor: { gateId: GATE, lng: 26.2, lat: 44.5 } });
  await relay.close();
  relay = await createRelay({ port: 0, dataDir: dir });
  const eve = await phone('eve');
  expect(await eve.next('welcome')).toMatchObject({ anchors: [{ gateId: GATE, lng: 26.2, lat: 44.5 }] });
});

test('X holds against a late repeat of the same gesture, but a new gesture works', async () => {
  const screen = await portal();
  const ana = await phone('ana');
  ana.send({ t: 'portal.arm', gateId: GATE, shot: shot('s1') });
  ana.send({ t: 'portal.throw', gateId: GATE, shotId: 's1', speed: 0.41 });
  await screen.next('portal.throw');
  screen.send({ t: 'portal.landed', gateId: GATE, shotId: 's1' });
  await ana.next('portal.landed');
  screen.send({ t: 'portal.remove', gateId: GATE, shotId: 's1' });
  await screen.settle();
  ana.send({ t: 'portal.throw', gateId: GATE, shotId: 's1', speed: 0.41 });
  await ana.next('portal.landed'); // so the phone stops repeating
  expect(screen.inbox.some((m) => m.t === 'portal.throw')).toBe(false);
  ana.send({ t: 'portal.throw', gateId: GATE, shotId: 's1', speed: 0.7 });
  expect(await screen.next('portal.throw')).toMatchObject({ speed: 0.7 });
});

test('knowing a guest id is not enough to be that guest', async () => {
  const hello = (key?: string): ClientMsg => ({ t: 'hello', role: 'phone', guest: guest('ana'), key });
  const ana = await connect(hello('secret-1'));
  await ana.next('welcome');
  ana.send({ t: 'shot', shot: shot('private', { target: { kind: 'me' } }) });
  await ana.settle();
  for (const key of [undefined, 'secret-2']) {
    const eve = await connect(hello(key));
    expect((await eve.next('welcome')).shots).toEqual([]);
  }
  expect((await (await connect(hello('secret-1'))).next('welcome')).shots).toHaveLength(1);
  // A stranger can still throw, and hears that it landed.
  const screen = await portal();
  const eve = await connect(hello('secret-2'));
  eve.send({ t: 'portal.arm', gateId: GATE, shot: shot('s2') });
  eve.send({ t: 'portal.throw', gateId: GATE, shotId: 's2', speed: 0.5 });
  await screen.next('portal.throw');
  screen.send({ t: 'portal.landed', gateId: GATE, shotId: 's2' });
  expect(await eve.next('portal.landed')).toMatchObject({ shotId: 's2' });
});

test('nobody is put into a group by somebody else', async () => {
  const [ana, eve] = await Promise.all([phone('ana'), phone('eve')]);
  await ana.settle();
  ana.send({ t: 'loc', lng: 26, lat: 44 });
  await ana.settle();
  eve.send({ t: 'group.create', group: group({ id: 'trap', code: 'TRAP1', memberIds: ['eve', 'ana'] }) });
  expect((await eve.next('group')).group.memberIds).toEqual(['eve']);
  await eve.settle();
  expect(eve.inbox.some((m) => m.t === 'loc')).toBe(false);
});

test('scanning a friend makes two friends at once, both ways, and a retry tells the other side nothing', async () => {
  const [ana, bob] = await Promise.all([phone('ana'), phone('bob')]);
  await bob.next('welcome');
  bob.send({ t: 'loc', lng: 26, lat: 44 });
  await bob.settle();
  ana.send({ t: 'friend.add', id: 'bob' });
  expect(await ana.next('friend')).toMatchObject({ guest: { id: 'bob' }, online: true, by: 'me' });
  expect((await ana.next('loc')).loc.guestId).toBe('bob');
  expect(await bob.next('friend')).toMatchObject({ guest: { id: 'ana' }, by: 'them' });

  ana.send({ t: 'friend.add', id: 'bob' });
  expect((await ana.next('friend')).by).toBe('me');
  await bob.settle();
  expect(bob.inbox.some((m) => m.t === 'friend')).toBe(false);

  // From now on they know each other: names, locations, and both survive a restart.
  ana.send({ t: 'loc', lng: 27, lat: 45 });
  expect((await bob.next('loc')).loc.guestId).toBe('ana');
  await relay.close();
  relay = await createRelay({ port: 0, dataDir: dir });
  expect((await (await phone('ana')).next('welcome')).guests.map((g) => g.id)).toEqual(['bob']);

  const again = await phone('ana');
  await again.next('welcome');
  for (const id of ['nobody', 'ana']) {
    again.send({ t: 'friend.add', id });
    expect((await again.next('friend.notFound')).id).toBe(id);
  }
});

test('a member adds friends to a group, but never strangers, and nobody adds to a group they are not in', async () => {
  const [ana, bob, eve] = await Promise.all([phone('ana'), phone('bob'), phone('eve')]);
  await Promise.all([ana.settle(), bob.settle(), eve.settle()]);
  ana.send({ t: 'friend.add', id: 'bob' });
  await ana.next('friend');
  ana.send({ t: 'group.create', group: group() });
  await ana.next('group');
  ana.send({ t: 'group.add', groupId: 'g1', ids: ['bob', 'eve'] });
  expect((await bob.next('group')).group.memberIds).toEqual(['ana', 'bob']);
  await eve.settle();
  expect(eve.inbox.some((m) => m.t === 'group')).toBe(false);

  eve.send({ t: 'group.add', groupId: 'g1', ids: ['eve'] });
  await eve.settle();
  ana.send({ t: 'group.create', group: group() });
  expect((await ana.next('group')).group.memberIds).toEqual(['ana', 'bob']);
});

test('a friend link gets a page with their name', async () => {
  const ana = await phone('ana');
  await ana.next('welcome');
  const html = await (await fetch(url('/u/ana'))).text();
  expect(html).toContain('Adaugă-l pe ANA ca prieten în Nibi');
  expect(html).toContain('intent://u/ana?r=');
  expect(await (await fetch(url('/u/nobody'))).text()).toContain('Adaugă un prieten în Nibi');
});

test('a copy of a shot keeps what it copies', () => {
  expect(asShot({ ...shot('s2'), copyOf: 's1' })?.copyOf).toBe('s1');
  expect(asShot({ ...shot('s2'), copyOf: '../x' })?.copyOf).toBeUndefined();
});

test('a scanned code gets a page, and the app file only when it is there', async () => {
  const page = await fetch(url(`/p/${GATE}`));
  expect(page.headers.get('content-type')).toContain('text/html');
  expect(await page.text()).toContain(encodeURIComponent(url('')));
  expect((await fetch(url('/j/%3Cb%3E'))).status).toBe(200);
  expect((await fetch(url('/nibi.apk'))).status).toBe(404);
});

test('the way to the video models is open only to this laptop, and only to the calls the mirror makes', async () => {
  const token = 'https://rest.fal.ai/tokens/realtime';
  const ask = (target: string, origin = url('')) =>
    fetch(url('/fal'), { method: 'POST', headers: { origin, 'x-fal-target-url': target }, body: '{}' }).then((r) => r.status);
  const before = process.env.FAL_KEY;
  try {
    delete process.env.FAL_KEY;
    expect(await ask(token)).toBe(412);
    process.env.FAL_KEY = 'a:b';
    expect(await ask(token, 'http://evil.example')).toBe(403);
    expect(await ask('https://evil.example/')).toBe(400);
    expect(await ask(`${token}@evil.example`)).toBe(400);
    expect(await ask('https://queue.fal.run/fal-ai/veo3')).toBe(400);
  } finally {
    if (before === undefined) delete process.env.FAL_KEY;
    else process.env.FAL_KEY = before;
  }
});

// ── several portals, one relay ──

const GOLF = 'gate-golf';
async function twoPortals(): Promise<{ tokyo: Client; other: Client; ana: Client }> {
  await relay.close();
  relay = await createRelay({ port: 0, dataDir: dir, also: [{ gateId: GOLF, port: 0 }] });
  const other = await connect({ t: 'hello', role: 'portal', gateId: GOLF });
  const tokyo = await portal();
  const ana = await phone('ana');
  await Promise.all([other, tokyo].map((c) => c.next('welcome')));
  expect((await ana.next('welcome')).portals).toEqual([GOLF, GATE]);
  return { tokyo, other, ana };
}

test('every address says which portal it is, and leads phones to itself', async () => {
  await twoPortals();
  expect([...relay.gates.keys()]).toEqual([GATE, GOLF]);
  for (const [gateId, port] of relay.gates) {
    const info = (await (await fetch(`http://127.0.0.1:${port}/info`)).json()) as { gateId: string; urls: string[] };
    expect(info.gateId).toBe(gateId);
    expect(info.urls.every((u) => u.endsWith(`:${port}`))).toBe(true);
  }
});

test('a port that is taken costs one portal, not the relay', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const second = await createRelay({ port: 0, dataDir: join(dir, 'b'), also: [{ gateId: GOLF, port: relay.port }, { gateId: 'gate-mirror', port: 0 }] });
  expect([...second.gates.keys()]).toEqual([GATE, 'gate-mirror']);
  expect(warn).toHaveBeenCalledOnce();
  warn.mockRestore();
  await second.close();
});

test('the same photo can fly to two portals; each has its own wall and its own X', async () => {
  const { tokyo, other, ana } = await twoPortals();
  const s = shot('s1');
  for (const gateId of [GATE, GOLF]) {
    ana.send({ t: 'portal.arm', gateId, shot: s });
    ana.send({ t: 'portal.throw', gateId, shotId: 's1', speed: 0.5 });
  }
  expect((await tokyo.next('portal.throw')).gateId).toBe(GATE);
  expect((await other.next('portal.throw')).gateId).toBe(GOLF);
  tokyo.send({ t: 'portal.remove', gateId: GATE, shotId: 's1' });
  await tokyo.next('portal.remove');
  await other.settle();
  expect(other.inbox.some((m) => m.t === 'portal.remove')).toBe(false);
  // The late repeat of the gesture is dead at Tokyo and alive at the other.
  ana.send({ t: 'portal.throw', gateId: GATE, shotId: 's1', speed: 0.5 });
  expect((await ana.next('portal.landed')).gateId).toBe(GATE);
  ana.send({ t: 'portal.throw', gateId: GOLF, shotId: 's1', speed: 0.5 });
  await other.next('portal.throw');
  await tokyo.settle();
  expect(tokyo.inbox.some((m) => m.t === 'portal.throw')).toBe(false);
  // Not confirmed there yet, so a reload gets it again, armed as well.
  other.ws.close();
  const back = await connect({ t: 'hello', role: 'portal', gateId: GOLF });
  expect((await back.next('welcome')).wall).toHaveLength(1);
  await back.next('portal.arm');
  await back.next('portal.throw');
  expect((await (await portal()).next('welcome')).wall).toHaveLength(0);
});

test('watchers and live pictures stay with their own portal', async () => {
  const { tokyo, other } = await twoPortals();
  const eye = await connect({ t: 'portal.watch', gateId: GOLF, on: true });
  await vi.waitFor(() => expect(other.inbox.findLast((m) => m.t === 'portal.watchers')).toMatchObject({ count: 1 }));
  expect(tokyo.inbox.some((m) => m.t === 'portal.watchers' && m.count > 0)).toBe(false);
  const frames: string[] = [];
  eye.ws.on('message', (d, binary) => {
    if (binary) frames.push(d.toString());
  });
  tokyo.ws.send(Buffer.from('tokyo'), { binary: true });
  other.ws.send(Buffer.from('golf'), { binary: true });
  await vi.waitFor(() => expect(frames).toEqual(['golf']));
  // Moving on to the next portal leaves the first one alone.
  eye.send({ t: 'portal.watch', gateId: GATE, on: true });
  await vi.waitFor(() => expect(tokyo.inbox.findLast((m) => m.t === 'portal.watchers')).toMatchObject({ count: 1 }));
  expect(other.inbox.findLast((m) => m.t === 'portal.watchers')).toMatchObject({ count: 0 });
});

test('who starts golf at another portal leaves the first', async () => {
  const { tokyo, other, ana } = await twoPortals();
  ana.send({ t: 'golf', gateId: GATE, ev: { e: 'join' } });
  expect((await tokyo.next('golf')).ev.e).toBe('join');
  ana.send({ t: 'golf', gateId: GOLF, ev: { e: 'join' } });
  expect((await other.next('golf')).ev.e).toBe('join');
  expect((await tokyo.next('golf')).ev.e).toBe('leave');
});

test('the place of a Double square is kept, bounded, and optional', () => {
  const at = (insetAt: unknown, double = true) => asShot({ ...shot('s1', { double }), insetAt })?.insetAt;
  expect(at({ x: 0.25, y: 0.75 })).toEqual({ x: 0.25, y: 0.75 });
  expect(at({ x: -3, y: 9 })).toEqual({ x: 0, y: 1 });
  for (const bad of [undefined, null, 'x', { x: 1 }, { x: 'a', y: 0 }]) expect(at(bad)).toBeUndefined();
  expect(at({ x: 0.5, y: 0.5 }, false)).toBeUndefined();
});
