/**
 * The local relay (shared/v2.ts): media over HTTP, everything else over one
 * WebSocket, plus the built portal page. Needs no internet.
 */
import { randomUUID } from 'node:crypto';
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Duplex } from 'node:stream';
import { basename, dirname, extname, join, resolve, sep } from 'node:path';
import { WebSocketServer } from 'ws';
import type { WebSocket } from 'ws';
import { DEMO_GATE_ID } from '../../shared/v2.ts';
import type { ClientMsg, Guest, MediaPart, PortalNow, ServerMsg, Shot } from '../../shared/v2.ts';
import { lanAddresses } from './lan.ts';
import { landingPage, photoPage } from './landing.ts';
import { MediaStore } from './media.ts';
import { Store } from './store.ts';
import { isId, parseClientMsg } from './validate.ts';

export interface RelayOptions {
  port: number;
  /** The portal that lives at `port`. */
  gateId?: string;
  /** More portals of this same relay, each at its own address. */
  also?: readonly { gateId: string; port: number }[];
  dataDir: string;
  /** Built portal page. */
  pageDir?: string;
  samplesDir?: string;
  /** The Android app, offered to phones that scan a code without having it. */
  apk?: string;
}

export interface Relay {
  port: number;
  /** Gate id → the port it answers at. A portal whose port was taken is missing. */
  gates: Map<string, number>;
  close(): Promise<void>;
}

const MAX_UPLOAD = 25 * 1024 * 1024;
/** A throw nobody confirmed is delivered again to a portal that (re)connects within this time. */
const REDELIVER_MS = 45_000;
const ARM_FRESH_MS = 5 * 60_000;
/** A page reload must not make the portal look gone on every phone. */
const PORTAL_GONE_MS = 1500;
/** Nor may a blink of the Wi-Fi cost a golfer the turn. */
const GOLFER_GONE_MS = 3000;
/** Live frames a phone may have unread. More would only be old pictures, and they would delay a throw's answer. */
const MAX_ON_THE_WAY = 3;
/** A confirmation can get lost with a Wi-Fi drop; try again after this long. */
const FRAME_RETRY_MS = 1500;
const MAX_FRAME = 400 * 1024;
/** A worse fix would move the portal, not find it. */
const ANCHOR_ACCURACY_M = 50;

/** A pass for a model, and the calls that open and keep a session (src/mirror/model.ts). Nothing else is paid from here. */
const FAL_CALLS = /^https:\/\/(rest\.fal\.ai\/tokens\/realtime|wma\.fal\.run\/(ice|session|session\/heartbeat)|fal\.run\/vast\/eden-live-5b-video\/ice)$/;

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
  '.wasm': 'application/wasm',
  '.mp4': 'video/mp4',
  '.apk': 'application/vnd.android.package-archive',
};

interface Conn {
  ws: WebSocket;
  alive: boolean;
  /** Opened on this laptop: only such a page may be the portal. */
  local: boolean;
  guestId: string | null;
  gateId: string | null;
  /** Gate this phone plays golf at. */
  golfGate: string | null;
  /** Gate whose live picture this phone watches. */
  watching: string | null;
  /** Live frames sent and not yet confirmed. */
  onTheWay: number;
  frameAt: number;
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
  /** Everything below that is about a photo at a portal: the same photo may fly to two of them. */
  const at = (gateId: string, shotId: string): string => `${gateId}|${shotId}`;
  const armedAt = new Map<string, { gateId: string; shotId: string; at: number }>();
  let pending: PendingThrow[] = [];
  const nowAt = new Map<string, PortalNow>();
  /** Photo at a portal → speed of its last throw. Repeats of one gesture carry the same number. */
  const lastSpeed = new Map<string, number>();
  /** Taken off with X: that same gesture must not bring it back. */
  const removed = new Map<string, number>();
  let port = opts.port;
  const gateAt = new Map<number, string>();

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

  /** Where a phone's camera lands after scanning a portal, a group or a person. */
  function serveLanding(req: IncomingMessage, res: ServerResponse, kind: 'p' | 'j' | 'u', id: string): void {
    const host = req.headers.host ?? '';
    let fonts: string[] = [];
    try {
      fonts = readdirSync(join(opts.pageDir ?? '', 'assets')).filter((f) => /^(inter|unbounded)-latin.*\.woff2$/.test(f));
    } catch {
      // not built: the phone's own font
    }
    const page = landingPage({
      kind,
      id: kind === 'j' ? id.toUpperCase() : id,
      origin: /^[\w.-]+(:\d+)?$/.test(host) ? `http://${host}` : `http://${lanAddresses()[0]}:${port}`,
      group: kind === 'j' ? [...store.groups.values()].findLast((g) => g.code === id.toUpperCase())?.name : undefined,
      person: kind === 'u' ? store.guests.get(id)?.name || undefined : undefined,
      ios: /iPhone|iPad|iPod/.test(req.headers['user-agent'] ?? ''),
      apk: !!opts.apk && existsSync(opts.apk),
      missing: /[?&]app=0/.test(req.url ?? ''),
      fonts,
    });
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : page);
  }

  /** The portal page's calls to the live video models. The key is added here and never leaves this laptop. */
  async function askFal(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const key = process.env.FAL_KEY?.trim();
    const host = req.headers.host ?? '';
    const here =
      /^(::ffff:)?127\.|^::1$/.test(req.socket.remoteAddress ?? '') &&
      /^(localhost|127\.0\.0\.1):\d+$/.test(host) &&
      req.headers.origin === `http://${host}`;
    if (!here) return json(res, 403, { error: 'only here' });
    if (!key) return json(res, 412, { error: 'no key' });
    const target = String(req.headers['x-fal-target-url'] ?? '');
    if (!FAL_CALLS.test(target)) return json(res, 400, { error: 'bad target' });
    const parts: Buffer[] = [];
    let size = 0;
    for await (const part of req as AsyncIterable<Buffer>) {
      if ((size += part.length) > 1024 * 1024) return json(res, 413, { error: 'too big' });
      parts.push(part);
    }
    // The page gave up on it: so do we, or a machine starts that nobody uses.
    const left = new AbortController();
    res.on('close', () => left.abort());
    const asked = await fetch(target, {
      method: 'POST',
      headers: { Authorization: `Key ${key}`, 'Content-Type': 'application/json' },
      body: Buffer.concat(parts),
      redirect: 'error',
      signal: AbortSignal.any([left.signal, AbortSignal.timeout(60_000)]),
    }).catch((err: unknown) => {
      if (!left.signal.aborted) console.warn('[fal]', target, err);
      return null;
    });
    if (!asked) return json(res, 502, { error: 'no answer from fal.ai' });
    const body = await asked.text();
    if (!asked.ok) console.warn('[fal]', target, asked.status, body.slice(0, 300));
    res.writeHead(asked.status, { 'Content-Type': asked.headers.get('content-type') ?? 'application/json' });
    res.end(body);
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
    if (path === '/fal' && req.method === 'POST') return askFal(req, res);
    if (!read) return json(res, 405, { error: 'method' });
    if (path === '/health') return json(res, 200, { ok: true });
    // What the portal page prints in its QR. Asked again now and then: the laptop may change Wi-Fi.
    if (path === '/info') {
      const here = req.socket.localPort ?? port;
      const urls = lanAddresses().map((a) => `http://${a}:${here}`);
      return json(res, 200, { gateId: gateAt.get(here) ?? DEMO_GATE_ID, urls });
    }
    const code = /^\/([pju])\/([^/]{1,96})\/?$/.exec(path);
    if (code) return serveLanding(req, res, code[1] as 'p' | 'j' | 'u', code[2]);
    const photo = /^\/f\/([^/]{1,64})\/?$/.exec(path);
    if (photo && isId(photo[1])) {
      const there = !!(await media.get(photo[1], 'main'));
      res.writeHead(there ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : photoPage(there ? photo[1] : null));
      return;
    }
    if (path === '/nibi.apk' && opts.apk) {
      res.setHeader('Content-Disposition', 'attachment; filename="nibi.apk"');
      if (serveFile(req, res, dirname(opts.apk), basename(opts.apk), 'no-cache')) return;
      res.removeHeader('Content-Disposition');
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

  const newServer = (): Server => createServer((req, res) => {
    handle(req, res).catch((err: unknown) => {
      const bad = err instanceof URIError;
      if (!bad && !req.destroyed) console.error('[relay]', req.method, req.url, err);
      if (res.headersSent) res.destroy();
      else json(res, bad ? 400 : 500, { error: 'failed' });
    });
  });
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

  /** With the portal open in two windows the newest one speaks for the gate. */
  const speaks = (conn: Conn): boolean => [...conns].findLast((c) => c.gateId === conn.gateId) === conn;

  const isOnline = (id: string): boolean => [...conns].some((c) => c.guestId === id);
  const livePortals = (): string[] => [...new Set([...conns].flatMap((c) => c.gateId ?? []))].sort();

  let announced = '';
  function announcePortals(): void {
    const gateIds = livePortals();
    if (gateIds.join() === announced) return;
    announced = gateIds.join();
    for (const c of conns) if (c.guestId) send(c, { t: 'portals', gateIds });
  }

  // ── live picture ──

  const watchersOf = (gateId: string): Conn[] => [...conns].filter((c) => c.watching === gateId);

  function countWatchers(gateId: string): void {
    const watchers = watchersOf(gateId);
    const msg: ServerMsg = { t: 'portal.watchers', gateId, count: watchers.length };
    for (const c of conns) if (c.gateId === gateId) send(c, speaks(c) ? msg : { ...msg, count: 0 });
    for (const c of watchers) send(c, msg);
  }

  function watch(conn: Conn, gateId: string | null): void {
    const before = conn.watching;
    conn.watching = gateId;
    conn.onTheWay = 0;
    if (before && before !== gateId) countWatchers(before);
    if (!gateId) return;
    countWatchers(gateId);
    const now = nowAt.get(gateId);
    if (now) send(conn, { t: 'portal.now', gateId, now });
  }

  /** The newest picture or nothing: a phone that is behind simply skips this one. */
  function frame(gateId: string, jpeg: Buffer): void {
    const now = Date.now();
    for (const c of conns) {
      if (c.watching !== gateId || c.ws.readyState !== c.ws.OPEN) continue;
      if (c.onTheWay >= MAX_ON_THE_WAY) {
        if (now - c.frameAt < FRAME_RETRY_MS) continue;
        c.onTheWay = 0;
      }
      if (c.ws.bufferedAmount > jpeg.length) continue;
      c.onTheWay++;
      c.frameAt = now;
      c.ws.send(jpeg, { binary: true });
    }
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

  /**
   * Guest ids are known to friends, so an id alone must not open its albums. Someone
   * without its key is let in as a stranger: throwing and watching still work.
   */
  function owned(guest: Guest, key: string | undefined): Guest {
    const known = store.keys.get(guest.id);
    if (!known && key) store.keys.set(guest.id, key);
    return !known || known === key ? guest : { ...guest, id: `stranger-${randomUUID()}` };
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
      ...(id ? { anchors: [...store.anchors.values()] } : {}),
    });
  }

  function helloPortal(conn: Conn, gateId: string): void {
    conn.guestId = null;
    conn.gateId = gateId;
    welcome(conn);
    countWatchers(gateId);
    // Phones that came during a quick reload were told there is none.
    announced = '';
    announcePortals();
    // Whatever it missed while it was away.
    const now = Date.now();
    for (const a of armedAt.values()) {
      const shot = store.armed.get(a.shotId);
      if (shot && a.gateId === gateId && now - a.at < ARM_FRESH_MS) send(conn, { t: 'portal.arm', gateId, shot });
    }
    pending = pending.filter((p) => now - p.at < REDELIVER_MS);
    for (const p of pending) {
      const shot = store.findShot(p.shotId);
      if (shot && p.gateId === gateId) send(conn, { t: 'portal.throw', gateId, shot, speed: p.speed });
    }
  }

  function fromPortal(conn: Conn, gateId: string, msg: ClientMsg): void {
    if ((msg.t === 'portal.now' || msg.t === 'golf.state') && !speaks(conn)) return;
    if (msg.t === 'portal.landed') {
      const mine = (p: PendingThrow): boolean => p.gateId === gateId && p.shotId === msg.shotId;
      const told = pending.filter(mine).map((p) => p.by);
      pending = pending.filter((p) => !mine(p));
      const author = store.findShot(msg.shotId)?.authorId;
      toGuests(author ? [...told, author] : told, { t: 'portal.landed', gateId, shotId: msg.shotId });
    } else if (msg.t === 'portal.remove') {
      pending = pending.filter((p) => p.gateId !== gateId || p.shotId !== msg.shotId);
      store.takeOffWall(gateId, msg.shotId);
      const speed = lastSpeed.get(at(gateId, msg.shotId));
      if (speed !== undefined) removed.set(at(gateId, msg.shotId), speed);
      toPortals(gateId, { t: 'portal.remove', gateId, shotId: msg.shotId });
    } else if (msg.t === 'portal.now') {
      nowAt.set(gateId, msg.now);
      for (const c of watchersOf(gateId)) send(c, { t: 'portal.now', gateId, now: msg.now });
    } else if (msg.t === 'golf.state') {
      // A guest id is nobody else's business: only the player learns that it is their turn.
      for (const c of conns) {
        if (c.golfGate !== gateId) continue;
        const playerId = msg.state.playerId === c.guestId ? c.guestId : null;
        send(c, { t: 'golf.state', gateId, state: { ...msg.state, playerId } });
      }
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
        // Each member speaks only for themselves: the others join, or restore it the same way.
        if (!msg.group.memberIds.includes(me)) break;
        {
          const known = store.groups.get(msg.group.id);
          if (known && known.code !== msg.group.code) break;
          const memberIds = [...new Set([...(known?.memberIds ?? []), me])];
          store.groups.set(msg.group.id, { ...(known ?? msg.group), memberIds });
        }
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
      case 'group.add': {
        const group = store.groups.get(msg.groupId);
        if (!group?.memberIds.includes(me)) break;
        // Only people I already know: nobody is put in a stranger's group.
        const known = store.coMembers(me);
        const added = msg.ids.filter((id) => known.has(id) && !group.memberIds.includes(id));
        if (!added.length) break;
        store.groups.set(group.id, { ...group, memberIds: [...group.memberIds, ...added] });
        store.save();
        for (const id of added) introduce(group.id, id);
        break;
      }
      case 'friend.add': {
        const them = store.guests.get(msg.id);
        if (!them || msg.id === me) {
          send(conn, { t: 'friend.notFound', id: msg.id });
          break;
        }
        const fresh = store.befriend(me, msg.id);
        if (fresh) store.save();
        // The scanner may repeat this until it hears back; the other side hears it once.
        send(conn, { t: 'friend', guest: them, online: isOnline(msg.id), by: 'me' });
        const theirLoc = store.locations.get(msg.id);
        if (theirLoc) send(conn, { t: 'loc', loc: theirLoc });
        if (fresh) {
          const mine = store.guests.get(me);
          if (mine) toGuests([msg.id], { t: 'friend', guest: mine, online: true, by: 'them' });
          const myLoc = store.locations.get(me);
          if (myLoc) toGuests([msg.id], { t: 'loc', loc: myLoc });
        }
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
        armedAt.set(at(msg.gateId, msg.shot.id), { gateId: msg.gateId, shotId: msg.shot.id, at: Date.now() });
        store.save();
        toPortals(msg.gateId, { t: 'portal.arm', gateId: msg.gateId, shot: msg.shot });
        break;
      case 'portal.throw': {
        const shot = store.findShot(msg.shotId);
        if (!shot) break;
        const here = at(msg.gateId, shot.id);
        lastSpeed.set(here, msg.speed);
        if (removed.get(here) === msg.speed) {
          send(conn, { t: 'portal.landed', gateId: msg.gateId, shotId: shot.id }); // it did land, before X
          break;
        }
        removed.delete(here);
        // Phones repeat a throw until it is confirmed; one entry per shot is enough.
        pending = pending.filter((p) => !(p.gateId === msg.gateId && p.shotId === msg.shotId && p.by === me));
        pending.push({ gateId: msg.gateId, shotId: msg.shotId, speed: msg.speed, at: Date.now(), by: me });
        toPortals(msg.gateId, { t: 'portal.throw', gateId: msg.gateId, shot, speed: msg.speed });
        store.putOnWall(msg.gateId, shot.id);
        break;
      }
      case 'portal.anchor': {
        if (msg.accuracy > ANCHOR_ACCURACY_M) break;
        const anchor = { gateId: msg.gateId, lng: msg.lng, lat: msg.lat, at: Date.now() };
        store.anchors.set(msg.gateId, anchor);
        store.save();
        for (const c of conns) if (c.guestId) send(c, { t: 'portal.anchor', anchor });
        break;
      }
      case 'golf': {
        const guest = store.guests.get(me);
        if (!guest) break;
        // Nobody plays at two portals: the first one must not wait for them.
        if (conn.golfGate && conn.golfGate !== msg.gateId) toPortals(conn.golfGate, { t: 'golf', gateId: conn.golfGate, guest, ev: { e: 'leave' } });
        conn.golfGate = msg.ev.e === 'leave' ? null : msg.gateId;
        toPortals(msg.gateId, { t: 'golf', gateId: msg.gateId, guest, ev: msg.ev });
        break;
      }
    }
  }

  function onMessage(conn: Conn, msg: ClientMsg): void {
    if (msg.t === 'ping') send(conn, { t: 'pong', at: msg.at });
    // The portal's screen is public: watching needs no hello, and comes on a socket of its own.
    else if (msg.t === 'portal.watch') watch(conn, msg.on ? msg.gateId : null);
    else if (msg.t === 'portal.seen') conn.onTheWay = Math.max(0, conn.onTheWay - 1);
    else if (msg.t === 'hello' && msg.role === 'portal') {
      if (conn.local) helloPortal(conn, msg.gateId);
    } else if (msg.t === 'hello') {
      conn.gateId = null;
      saveGuest(conn, owned(msg.guest, msg.key));
      welcome(conn);
    } else if (conn.gateId) fromPortal(conn, conn.gateId, msg);
    else if (conn.guestId) fromPhone(conn, conn.guestId, msg);
  }

  function onGone(conn: Conn): void {
    if (!conns.delete(conn)) return;
    const guest = conn.guestId ? store.guests.get(conn.guestId) : undefined;
    if (guest) {
      if (!isOnline(guest.id)) toGuests(store.coMembers(guest.id), { t: 'guest', guest, online: false });
      const gateId = conn.golfGate;
      if (gateId) {
        setTimeout(() => {
          const back = [...conns].some((c) => c.guestId === guest.id && c.golfGate === gateId);
          if (!back) toPortals(gateId, { t: 'golf', gateId, guest, ev: { e: 'leave' } });
        }, GOLFER_GONE_MS).unref();
      }
    }
    if (conn.watching) countWatchers(conn.watching);
    if (conn.gateId) {
      countWatchers(conn.gateId);
      setTimeout(announcePortals, PORTAL_GONE_MS).unref();
    }
  }

  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_FRAME, perMessageDeflate: false });
  const onUpgrade = (req: IncomingMessage, socket: Duplex, head: Buffer): void => {
    socket.on('error', () => socket.destroy());
    if ((req.url ?? '').split('?')[0] !== '/ws') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      const conn: Conn = { ws, alive: true, local: req.socket.remoteAddress === req.socket.localAddress, guestId: null, gateId: null, golfGate: null, watching: null, onTheWay: 0, frameAt: 0 };
      conns.add(conn);
      ws.on('pong', () => {
        conn.alive = true;
      });
      ws.on('message', (data, isBinary) => {
        conn.alive = true;
        try {
          if (isBinary) {
            if (conn.gateId && speaks(conn)) frame(conn.gateId, data as Buffer);
            return;
          }
          const msg = parseClientMsg(data.toString());
          if (msg) onMessage(conn, msg);
        } catch (err) {
          console.error('[relay] message failed', err);
        }
      });
      ws.on('error', () => ws.terminate());
      ws.on('close', () => onGone(conn));
    });
  };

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

  const servers: Server[] = [];
  async function listen(wanted: number, gateId: string): Promise<number> {
    const server = newServer();
    server.on('clientError', (_err, socket) => socket.destroy());
    server.on('upgrade', onUpgrade);
    await new Promise<void>((done, fail) => {
      server.once('error', fail);
      server.listen(wanted, '0.0.0.0', done);
    });
    servers.push(server);
    const got = (server.address() as AddressInfo).port;
    gateAt.set(got, gateId);
    return got;
  }

  try {
    port = await listen(opts.port, opts.gateId ?? DEMO_GATE_ID);
  } catch (err) {
    clearInterval(beat);
    throw err;
  }
  for (const p of opts.also ?? []) {
    await listen(p.port, p.gateId).catch((err: NodeJS.ErrnoException) =>
      console.warn(`[relay] ${p.gateId}: port ${p.port} is not free (${err.code}). It can be opened at http://localhost:${port}/?gate=${p.gateId}`),
    );
  }

  return {
    port,
    gates: new Map([...gateAt].map(([p, gateId]) => [gateId, p])),
    close: async () => {
      clearInterval(beat);
      store.flush();
      for (const c of conns) c.ws.terminate();
      for (const server of servers) server.closeAllConnections();
      await Promise.all(servers.map((server) => new Promise<void>((done) => server.close(() => done()))));
    },
  };
}

/** Paths used by both `npm run demo` and `npm run dev`. */
export function portalPaths(root: string): Pick<RelayOptions, 'dataDir' | 'pageDir' | 'samplesDir' | 'apk'> {
  return {
    dataDir: join(root, '.data'),
    pageDir: join(root, 'dist'),
    samplesDir: join(root, 'public', 'samples'),
    apk: join(root, '..', 'app/android/app/build/outputs/apk/debug/app-debug.apk'),
  };
}
