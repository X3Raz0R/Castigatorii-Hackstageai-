/**
 * The local relay (shared/v2.ts): media over HTTP, everything else over one
 * WebSocket, plus the built portal page. Needs no internet.
 */
import { createReadStream, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, resolve, sep } from 'node:path';
import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';
import { DEMO_GATE_ID } from '../../shared/v2.ts';
import type { ClientMsg, Guest, MediaPart, ServerMsg, Shot } from '../../shared/v2.ts';
import { lanAddresses } from './lan.ts';
import { MediaStore } from './media.ts';
import { Store } from './store.ts';
import { isId, parseClientMsg } from './validate.ts';

export interface RelayOptions {
  port: number;
  dataDir: string;
  /** Built portal page. */
  pageDir?: string;
  samplesDir?: string;
}

export interface Relay {
  port: number;
  close(): Promise<void>;
}

const MAX_UPLOAD = 25 * 1024 * 1024;
/** A throw nobody confirmed is delivered again to a portal that (re)connects within this time. */
const REDELIVER_MS = 45_000;
const ARM_FRESH_MS = 5 * 60_000;
/** A page reload must not make the portal look gone on every phone. */
const PORTAL_GONE_MS = 1500;

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

interface Conn {
  ws: WebSocket;
  alive: boolean;
  guestId: string | null;
  gateId: string | null;
  /** Gate this phone plays golf at. */
  golfGate: string | null;
}

interface PendingThrow {
  gateId: string;
  shotId: string;
  speed: number;
  at: number;
  by: string;
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<Buffer | null> {
  return new Promise((done, fail) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size <= MAX_UPLOAD) chunks.push(c);
      else chunks.length = 0; // keep draining so the client can read the 413
    });
    req.on('end', () => done(size > MAX_UPLOAD ? null : Buffer.concat(chunks)));
    req.on('error', fail);
  });
}

function serveFile(req: IncomingMessage, res: ServerResponse, dir: string, name: string, cache: string): boolean {
  const root = resolve(dir);
  const file = resolve(root, `.${sep}${name}`);
  if (!file.startsWith(root + sep)) return false;
  const stat = statSync(file, { throwIfNoEntry: false });
  if (!stat?.isFile()) return false;
  res.writeHead(200, {
    'Content-Type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': cache,
  });
  if (req.method === 'HEAD') res.end();
  else
    createReadStream(file)
      .on('error', () => res.destroy())
      .pipe(res);
  return true;
}

export async function createRelay(opts: RelayOptions): Promise<Relay> {
  const store = new Store(opts.dataDir);
  const media = new MediaStore(opts.dataDir);
  const conns = new Set<Conn>();
  const armedAt = new Map<string, { gateId: string; at: number }>();
  let pending: PendingThrow[] = [];
  let port = opts.port;

  // ── HTTP ──

  async function serveMedia(req: IncomingMessage, res: ServerResponse, id: string, part: MediaPart): Promise<void> {
    if (req.method === 'PUT') {
      const body = await readBody(req);
      if (!body) return json(res, 413, { error: 'too large' });
      if (!body.length) return json(res, 400, { error: 'empty' });
      await media.put(id, part, String(req.headers['content-type'] ?? ''), body);
      return json(res, 200, { ok: true });
    }
    const found = await media.get(id, part);
    if (!found) return json(res, 404, { error: 'not found' });
    const total = found.bytes.length;
    const headers: Record<string, string | number> = {
      'Content-Type': found.type,
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
      'Accept-Ranges': 'bytes',
    };
    let from = 0;
    let to = total - 1;
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
    if (range && (range[1] || range[2])) {
      if (range[1]) {
        from = Number(range[1]);
        if (range[2]) to = Math.min(to, Number(range[2]));
      } else from = Math.max(0, total - Number(range[2]));
      if (from > to) {
        res.writeHead(416, { 'Content-Range': `bytes */${total}` });
        res.end();
        return;
      }
      headers['Content-Range'] = `bytes ${from}-${to}/${total}`;
    }
    headers['Content-Length'] = to - from + 1;
    res.writeHead(headers['Content-Range'] ? 206 : 200, headers);
    res.end(req.method === 'HEAD' ? undefined : found.bytes.subarray(from, to + 1));
  }

  function sampleNames(): string[] {
    try {
      return readdirSync(opts.samplesDir ?? '')
        .filter((n) => /\.(jpe?g|webp)$/i.test(n))
        .sort();
    } catch {
      return [];
    }
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET, HEAD, PUT, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Range',
        'Access-Control-Allow-Private-Network': 'true',
        'Access-Control-Max-Age': '86400',
      });
      res.end();
      return;
    }
    const path = decodeURIComponent((req.url ?? '/').split('?')[0]);
    const m = /^\/media\/(.+)\/(main|inset)$/.exec(path);
    if (m && !isId(m[1])) return json(res, 400, { error: 'bad id' });
    const read = req.method === 'GET' || req.method === 'HEAD';
    if (m && (read || req.method === 'PUT')) return serveMedia(req, res, m[1], m[2] as MediaPart);
    if (!read) return json(res, 405, { error: 'method' });
    if (path === '/health') return json(res, 200, { ok: true });
    // What the portal page prints in its QR. Asked again now and then: the laptop may change Wi-Fi.
    if (path === '/info') {
      const urls = lanAddresses().map((a) => `http://${a}:${port}`);
      return json(res, 200, { gateId: process.env.PORTAL_GATE || DEMO_GATE_ID, urls });
    }
    if (path === '/samples.json') return json(res, 200, sampleNames());
    if (path.startsWith('/samples/')) {
      if (opts.samplesDir && serveFile(req, res, opts.samplesDir, path.slice('/samples/'.length), 'no-cache')) return;
    } else if (opts.pageDir) {
      const cache = path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
      if (serveFile(req, res, opts.pageDir, path === '/' ? 'index.html' : path.slice(1), cache)) return;
    }
    json(res, 404, { error: 'not found' });
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((err: unknown) => {
      const bad = err instanceof URIError;
      if (!bad && !req.destroyed) console.error('[relay]', req.method, req.url, err);
      if (res.headersSent) res.destroy();
      else json(res, bad ? 400 : 500, { error: 'failed' });
    });
  });
  server.on('clientError', (_err, socket) => socket.destroy());

  // ── sending ──

  function send(conn: Conn, msg: ServerMsg): void {
    if (conn.ws.readyState === conn.ws.OPEN) conn.ws.send(JSON.stringify(msg));
  }

  function toGuests(ids: Iterable<string>, msg: ServerMsg, except?: Conn): void {
    const set = new Set(ids);
    for (const c of conns) if (c !== except && c.guestId && set.has(c.guestId)) send(c, msg);
  }

  function toPortals(gateId: string, msg: ServerMsg): void {
    for (const c of conns) if (c.gateId === gateId) send(c, msg);
  }

  const isOnline = (id: string): boolean => [...conns].some((c) => c.guestId === id);
  const livePortals = (): string[] => [...new Set([...conns].flatMap((c) => c.gateId ?? []))].sort();

  let announced = '';
  function announcePortals(): void {
    const gateIds = livePortals();
    if (gateIds.join() === announced) return;
    announced = gateIds.join();
    for (const c of conns) if (c.guestId) send(c, { t: 'portals', gateIds });
  }

  // ── groups ──

  /** A member was added: they get the group's past, the others get to know them. */
  function introduce(groupId: string, newcomer: string): void {
    const group = store.groups.get(groupId);
    if (!group) return;
    const others = group.memberIds.filter((id) => id !== newcomer);
    toGuests(group.memberIds, { t: 'group', group });
    const them = store.guests.get(newcomer);
    if (them) toGuests(others, { t: 'guest', guest: them, online: isOnline(newcomer) });
    const theirLoc = store.locations.get(newcomer);
    if (theirLoc) toGuests(others, { t: 'loc', loc: theirLoc });
    for (const id of others) {
      const guest = store.guests.get(id);
      if (guest) toGuests([newcomer], { t: 'guest', guest, online: isOnline(id) });
      const loc = store.locations.get(id);
      if (loc) toGuests([newcomer], { t: 'loc', loc });
    }
    for (const shot of store.shots.values()) {
      if (shot.target.kind === 'group' && shot.target.id === groupId && shot.authorId !== newcomer) {
        toGuests([newcomer], { t: 'shot', shot });
      }
    }
  }

  // ── messages ──

  function saveGuest(conn: Conn, guest: Guest): void {
    conn.guestId = guest.id;
    store.guests.set(guest.id, guest);
    store.save();
    toGuests(store.coMembers(guest.id), { t: 'guest', guest, online: true });
  }

  function welcome(conn: Conn): void {
    const id = conn.guestId;
    const friends = id ? [...store.coMembers(id)] : [];
    const shots: Shot[] = id ? [...store.shots.values()].filter((s) => store.audience(s).has(id)) : [];
    send(conn, {
      t: 'welcome',
      guests: friends.flatMap((f) => store.guests.get(f) ?? []),
      online: friends.filter(isOnline),
      groups: id ? [...store.groups.values()].filter((g) => g.memberIds.includes(id)) : [],
      shots,
      locations: friends.flatMap((f) => store.locations.get(f) ?? []),
      wall: conn.gateId ? store.wall(conn.gateId) : [],
      portals: livePortals(),
    });
  }

  function helloPortal(conn: Conn, gateId: string): void {
    conn.guestId = null;
    conn.gateId = gateId;
    welcome(conn);
    announcePortals();
    // Whatever it missed while it was away.
    const now = Date.now();
    for (const [shotId, a] of armedAt) {
      const shot = store.armed.get(shotId);
      if (shot && a.gateId === gateId && now - a.at < ARM_FRESH_MS) send(conn, { t: 'portal.arm', gateId, shot });
    }
    pending = pending.filter((p) => now - p.at < REDELIVER_MS);
    for (const p of pending) {
      const shot = store.findShot(p.shotId);
      if (shot && p.gateId === gateId) send(conn, { t: 'portal.throw', gateId, shot, speed: p.speed });
    }
  }

  function fromPortal(gateId: string, msg: ClientMsg): void {
    if (msg.t === 'portal.landed') {
      const mine = (p: PendingThrow): boolean => p.gateId === gateId && p.shotId === msg.shotId;
      const told = pending.filter(mine).map((p) => p.by);
      pending = pending.filter((p) => !mine(p));
      const author = store.findShot(msg.shotId)?.authorId;
      toGuests(author ? [...told, author] : told, { t: 'portal.landed', gateId, shotId: msg.shotId });
    } else if (msg.t === 'portal.remove') {
      pending = pending.filter((p) => p.shotId !== msg.shotId);
      store.takeOffWall(gateId, msg.shotId);
      toPortals(gateId, { t: 'portal.remove', gateId, shotId: msg.shotId });
    } else if (msg.t === 'golf.state') {
      for (const c of conns) if (c.golfGate === gateId) send(c, { t: 'golf.state', gateId, state: msg.state });
    }
  }

  function fromPhone(conn: Conn, me: string, msg: ClientMsg): void {
    switch (msg.t) {
      case 'guest':
        if (msg.guest.id === me) saveGuest(conn, msg.guest);
        break;
      case 'shot':
        if (msg.shot.authorId !== me) break;
        store.shots.set(msg.shot.id, msg.shot);
        store.save();
        toGuests(store.audience(msg.shot), { t: 'shot', shot: msg.shot }, conn);
        break;
      case 'group.create':
        // Also how a phone restores its group after the relay lost its disk.
        if (!msg.group.memberIds.includes(me)) break;
        if (!store.groups.has(msg.group.id)) store.groups.set(msg.group.id, msg.group);
        else if (!store.groups.get(msg.group.id)?.memberIds.includes(me)) break;
        store.save();
        introduce(msg.group.id, me);
        break;
      case 'group.join': {
        const group = [...store.groups.values()].findLast((g) => g.code === msg.code);
        if (!group) {
          send(conn, { t: 'group.notFound', code: msg.code });
          break;
        }
        if (!group.memberIds.includes(me)) {
          store.groups.set(group.id, { ...group, memberIds: [...group.memberIds, me] });
          store.save();
        }
        introduce(group.id, me);
        break;
      }
      case 'loc': {
        const loc = { guestId: me, lng: msg.lng, lat: msg.lat, at: Date.now() };
        store.locations.set(me, loc);
        store.save();
        toGuests(store.coMembers(me), { t: 'loc', loc });
        break;
      }
      case 'portal.arm':
        store.armed.delete(msg.shot.id);
        store.armed.set(msg.shot.id, msg.shot);
        armedAt.set(msg.shot.id, { gateId: msg.gateId, at: Date.now() });
        store.save();
        toPortals(msg.gateId, { t: 'portal.arm', gateId: msg.gateId, shot: msg.shot });
        break;
      case 'portal.throw': {
        const shot = store.findShot(msg.shotId);
        if (!shot) break;
        // Phones repeat a throw until it is confirmed; one entry per shot is enough.
        pending = pending.filter((p) => !(p.gateId === msg.gateId && p.shotId === msg.shotId && p.by === me));
        pending.push({ gateId: msg.gateId, shotId: msg.shotId, speed: msg.speed, at: Date.now(), by: me });
        toPortals(msg.gateId, { t: 'portal.throw', gateId: msg.gateId, shot, speed: msg.speed });
        store.putOnWall(msg.gateId, shot.id);
        break;
      }
      case 'golf': {
        const guest = store.guests.get(me);
        if (!guest) break;
        conn.golfGate = msg.ev.e === 'leave' ? null : msg.gateId;
        toPortals(msg.gateId, { t: 'golf', gateId: msg.gateId, guest, ev: msg.ev });
        break;
      }
    }
  }

  function onMessage(conn: Conn, msg: ClientMsg): void {
    if (msg.t === 'ping') send(conn, { t: 'pong', at: msg.at });
    else if (msg.t === 'hello' && msg.role === 'portal') helloPortal(conn, msg.gateId);
    else if (msg.t === 'hello') {
      conn.gateId = null;
      saveGuest(conn, msg.guest);
      welcome(conn);
    } else if (conn.gateId) fromPortal(conn.gateId, msg);
    else if (conn.guestId) fromPhone(conn, conn.guestId, msg);
  }

  function onGone(conn: Conn): void {
    if (!conns.delete(conn)) return;
    const guest = conn.guestId ? store.guests.get(conn.guestId) : undefined;
    if (guest) {
      if (!isOnline(guest.id)) toGuests(store.coMembers(guest.id), { t: 'guest', guest, online: false });
      // The same phone may be back already; only its club counts here.
      const stillPlays = [...conns].some((c) => c.guestId === guest.id && c.golfGate === conn.golfGate);
      if (conn.golfGate && !stillPlays) toPortals(conn.golfGate, { t: 'golf', gateId: conn.golfGate, guest, ev: { e: 'leave' } });
    }
    if (conn.gateId) setTimeout(announcePortals, PORTAL_GONE_MS).unref();
  }

  const wss = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024, perMessageDeflate: false });
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    if ((req.url ?? '').split('?')[0] !== '/ws') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      const conn: Conn = { ws, alive: true, guestId: null, gateId: null, golfGate: null };
      conns.add(conn);
      ws.on('pong', () => {
        conn.alive = true;
      });
      ws.on('message', (data, isBinary) => {
        conn.alive = true;
        if (isBinary) return;
        try {
          const msg = parseClientMsg(data.toString());
          if (msg) onMessage(conn, msg);
        } catch (err) {
          console.error('[relay] message failed', err);
        }
      });
      ws.on('error', () => ws.terminate());
      ws.on('close', () => onGone(conn));
    });
  });

  const beat = setInterval(() => {
    for (const c of conns) {
      if (!c.alive) {
        c.ws.terminate();
        continue;
      }
      c.alive = false;
      c.ws.ping();
    }
  }, 5000);

  await new Promise<void>((done, fail) => {
    server.once('error', fail);
    server.listen(opts.port, '0.0.0.0', done);
  });
  port = (server.address() as AddressInfo).port;

  return {
    port,
    close: async () => {
      clearInterval(beat);
      store.flush();
      for (const c of conns) c.ws.terminate();
      server.closeAllConnections();
      await new Promise<void>((done) => server.close(() => done()));
    },
  };
}

/** Paths used by both `npm run demo` and `npm run dev`. */
export function portalPaths(root: string): Pick<RelayOptions, 'dataDir' | 'pageDir' | 'samplesDir'> {
  return { dataDir: join(root, '.data'), pageDir: join(root, 'dist'), samplesDir: join(root, 'public', 'samples') };
}
