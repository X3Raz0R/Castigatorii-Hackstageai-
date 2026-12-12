/**
 * Mock backend: the whole `Backend` contract with no server.
 *
 * The "server" is one JSON document in localStorage, shared by every tab of
 * the same origin, and realtime is a BroadcastChannel — so two browser tabs
 * behave like two phones: friend requests, messages, call signals and
 * locations all cross between them.
 */
import {
  NibiError,
  QR_TICKET_PREFIX,
  TICKET_CODE_PATTERN,
  USER_ID_PREFIX,
  identities,
} from '@shared/contracts';
import type {
  Backend,
  CallSignal,
  Conversation,
  DataUsage,
  Friend,
  FriendVia,
  LinkStatus,
  LocationFix,
  Message,
  MessageBody,
  MessageDraft,
  NewProfile,
  NibiEnv,
  Profile,
  RtcGrant,
  Ticket,
  TicketTier,
  Unsub,
  UserId,
} from '@shared/contracts';
import { mintRtcToken, rtcConfigured } from '@shared/rtc';
import { LOCATION_PACKET_BYTES, decodeLocation, encodeLocation } from '@shared/wire';
import { makeUserId, normaliseUserId, uuid } from '@/lib/ids';
import { safeLocalStorage } from '@/lib/storage';
import type { KV } from '@/lib/storage';

// ─────────────────────────────── bus ────────────────────────────────

export type BusMsg =
  | { t: 'friends'; ids: UserId[] }
  | { t: 'msg'; to: UserId[]; message: Message }
  | { t: 'sig'; to: UserId; from: UserId; signal: CallSignal }
  | { t: 'loc'; from: UserId; packet: number[] };

/** Realtime fan-out between mock backends. Never delivers a message to its sender. */
export interface MockBus {
  post(msg: BusMsg): void;
  listen(cb: (msg: BusMsg) => void): Unsub;
  close(): void;
}

function broadcastBus(name: string): MockBus {
  if (typeof BroadcastChannel === 'undefined') {
    return { post: () => {}, listen: () => () => {}, close: () => {} };
  }
  const channel = new BroadcastChannel(name);
  // Node keeps the process alive for an open channel; browsers have no unref.
  (channel as unknown as { unref?: () => void }).unref?.();
  const cbs = new Set<(msg: BusMsg) => void>();
  channel.onmessage = (event: MessageEvent) => {
    for (const cb of cbs) cb(event.data as BusMsg);
  };
  return {
    post: (msg) => {
      try {
        channel.postMessage(msg);
      } catch (err) {
        console.warn('[nibi/mock] broadcast failed', err);
      }
    },
    listen: (cb) => {
      cbs.add(cb);
      return () => {
        cbs.delete(cb);
      };
    },
    close: () => channel.close(),
  };
}

/** In-process bus with synchronous delivery, for tests: one endpoint per simulated phone. */
export function createMemoryHub(): { endpoint(): MockBus } {
  const endpoints = new Set<Set<(msg: BusMsg) => void>>();
  return {
    endpoint() {
      const mine = new Set<(msg: BusMsg) => void>();
      endpoints.add(mine);
      return {
        post: (msg) => {
          const copy = JSON.parse(JSON.stringify(msg)) as BusMsg;
          for (const other of endpoints) {
            if (other === mine) continue;
            for (const cb of other) cb(copy);
          }
        },
        listen: (cb) => {
          mine.add(cb);
          return () => {
            mine.delete(cb);
          };
        },
        close: () => {
          endpoints.delete(mine);
        },
      };
    },
  };
}

// ────────────────────────────── database ────────────────────────────

interface Edge {
  a: UserId;
  b: UserId;
  status: 'pending' | 'accepted';
  /** Who asked. */
  by: UserId;
  since: number;
}

interface Db {
  v: 1;
  profiles: Record<UserId, Profile>;
  tickets: Record<string, Ticket>;
  edges: Record<string, Edge>;
  convs: Record<string, Conversation>;
  msgs: Record<string, Message[]>;
}

const DB_KEY = 'nibi:mock:db';
const REV_KEY = 'nibi:mock:rev';
const USAGE_KEY = 'nibi:mock:usage';
const LOC_KEY = 'nibi:mock:loc:';
const BUS_NAME = 'nibi-mock';

/** Data URLs longer than this are not written to localStorage (5 MB quota). */
const MAX_PERSISTED_URL = 150_000;

const emptyDb = (): Db => ({ v: 1, profiles: {}, tickets: {}, edges: {}, convs: {}, msgs: {} });

const edgeKey = (a: UserId, b: UserId): string => [a, b].sort().join('|');

/** Drops oversized inline media so a message can be persisted in localStorage. */
export function slimBody(body: MessageBody, maxUrl = MAX_PERSISTED_URL): MessageBody {
  if (body.kind === 'photo' && (body.url.length > maxUrl || body.url.startsWith('blob:'))) {
    return { ...body, url: body.thumb };
  }
  if (body.kind === 'voice' && (body.url.length > maxUrl || body.url.startsWith('blob:'))) {
    return { ...body, url: '' };
  }
  return body;
}

const utf8 = new TextEncoder();
const byteLength = (text: string): number => utf8.encode(text).length;

/** Bytes a real transport would carry for a message: media travels as a short URL. */
export function wireSizeOfBody(body: MessageBody): number {
  if (body.kind === 'photo') return byteLength(JSON.stringify({ ...body, url: 'x'.repeat(96) }));
  if (body.kind === 'voice') return byteLength(JSON.stringify({ ...body, url: 'x'.repeat(96) }));
  return byteLength(JSON.stringify(body));
}

function hueOf(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % 360;
}

const TICKET_LABEL: Record<TicketTier, string> = {
  GA: '5-day pass · General Access',
  VIP: '5-day pass · VIP',
  BACKSTAGE: '5-day pass · Backstage',
};

async function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error ?? new Error('read failed'));
      reader.readAsDataURL(blob);
    });
  }
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(binary)}`;
}

// ────────────────────────────── backend ─────────────────────────────

export interface MockOptions {
  storage?: KV;
  bus?: MockBus;
  env?: NibiEnv;
  /** Fixed artificial latency in ms; default is a small random delay, longer on a weak link. */
  latencyMs?: number;
}

export interface MockBackend extends Backend {
  readonly kind: 'mock';
  /** Demo/debug: force the link state; `null` returns to the real one. */
  setLink(status: LinkStatus | null): void;
  /** Re-registers a profile the mock database has never seen (e.g. after switching from cloud). */
  adopt(profile: Profile, ticket: Ticket | null): void;
  /** Zeroes the byte counters. */
  resetUsage(): void;
  dispose(): void;
}

export function createMockBackend(options: MockOptions = {}): MockBackend {
  const storage = options.storage ?? safeLocalStorage();
  const bus = options.bus ?? broadcastBus(BUS_NAME);
  const env = options.env ?? {};

  let me: UserId | null = null;
  let db: Db = emptyDb();
  let rev: string | null = '__unread__';
  let quotaWarned = false;

  // Full message bodies seen by this tab; the persisted copy may be slimmed.
  const fullBodies = new Map<string, MessageBody>();

  const friendCbs = new Set<(friends: Friend[]) => void>();
  const locationCbs = new Set<(fix: LocationFix) => void>();
  const messageCbs = new Set<(message: Message) => void>();
  const signalCbs = new Set<(from: UserId, signal: CallSignal) => void>();
  const statusCbs = new Set<(status: LinkStatus) => void>();

  // ── persistence ──

  function read(): Db {
    let stored: string | null = null;
    try {
      stored = storage.getItem(REV_KEY);
    } catch {
      return db;
    }
    if (stored === rev) return db;
    rev = stored;
    try {
      const text = storage.getItem(DB_KEY);
      const parsed = text ? (JSON.parse(text) as Db) : null;
      db = parsed && parsed.v === 1 ? { ...emptyDb(), ...parsed } : emptyDb();
    } catch {
      db = emptyDb();
    }
    return db;
  }

  function serialise(maxUrl: number): string {
    const msgs: Db['msgs'] = {};
    for (const [convId, list] of Object.entries(db.msgs)) {
      msgs[convId] = list.map((m) => ({ ...m, body: slimBody(m.body, maxUrl) }));
    }
    return JSON.stringify({ ...db, msgs });
  }

  function commit(): void {
    const next = String(Number(rev && rev !== '__unread__' ? rev : 0) + 1);
    for (const maxUrl of [MAX_PERSISTED_URL, 8_000]) {
      try {
        storage.setItem(DB_KEY, serialise(maxUrl));
        storage.setItem(REV_KEY, next);
        rev = next;
        return;
      } catch {
        // quota: retry once with every large inline media stripped
      }
    }
    if (!quotaWarned) {
      quotaWarned = true;
      console.warn('[nibi/mock] localStorage is full; new data lives in memory only');
    }
  }

  // ── usage ──

  let usage: DataUsage = { bytesUp: 0, bytesDown: 0, since: Date.now() };
  try {
    const text = storage.getItem(USAGE_KEY);
    if (text) usage = { ...usage, ...(JSON.parse(text) as DataUsage) };
  } catch {
    // start from zero
  }

  function count(up: number, down: number): void {
    usage = { ...usage, bytesUp: usage.bytesUp + up, bytesDown: usage.bytesDown + down };
    try {
      storage.setItem(USAGE_KEY, JSON.stringify(usage));
    } catch {
      // counters are cosmetic
    }
  }

  // ── link ──

  let override: LinkStatus | null = null;

  function detect(): LinkStatus {
    if (override) return override;
    if (typeof navigator === 'undefined') return 'online';
    if (navigator.onLine === false) return 'offline';
    const connection = (
      navigator as Navigator & { connection?: { effectiveType?: string; saveData?: boolean } }
    ).connection;
    if (connection?.effectiveType === 'slow-2g' || connection?.effectiveType === '2g') return 'weak';
    return 'online';
  }

  let status: LinkStatus = detect();
  let pendingFix: LocationFix | null = null;

  function refreshStatus(): void {
    const next = detect();
    if (next === status) return;
    status = next;
    for (const cb of statusCbs) cb(status);
    if (status !== 'offline' && pendingFix) {
      const fix = pendingFix;
      pendingFix = null;
      sendFix(fix);
    }
  }

  const onNetChange = (): void => refreshStatus();
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('online', onNetChange);
    window.addEventListener('offline', onNetChange);
  }
  const netInfo =
    typeof navigator !== 'undefined'
      ? (navigator as Navigator & { connection?: EventTarget }).connection
      : undefined;
  netInfo?.addEventListener?.('change', onNetChange);

  function requireOnline(): void {
    if (status === 'offline') throw new NibiError('offline');
  }

  function latency(base = 1): Promise<void> {
    const ms =
      options.latencyMs ??
      (status === 'weak' ? 700 + Math.random() * 900 : 40 + Math.random() * 90) * base;
    return ms <= 0 ? Promise.resolve() : new Promise((resolve) => setTimeout(resolve, ms));
  }

  function requireMe(): UserId {
    if (!me) throw new NibiError('unknown', 'Not signed in');
    return me;
  }

  // ── friends ──

  function friendsOf(id: UserId): Friend[] {
    const out: Friend[] = [];
    for (const edge of Object.values(read().edges)) {
      if (edge.a !== id && edge.b !== id) continue;
      const profile = db.profiles[edge.a === id ? edge.b : edge.a];
      if (!profile) continue;
      out.push({
        profile,
        status:
          edge.status === 'accepted' ? 'accepted' : edge.by === id ? 'pending_out' : 'pending_in',
        since: edge.since,
      });
    }
    return out.sort((x, y) => y.since - x.since);
  }

  function isAcceptedFriend(other: UserId): boolean {
    if (!me) return false;
    return read().edges[edgeKey(me, other)]?.status === 'accepted';
  }

  function emitFriends(): void {
    if (!me) return;
    const list = friendsOf(me);
    for (const cb of friendCbs) cb(list);
  }

  function friendsChanged(other: UserId): void {
    emitFriends();
    replayLocations();
    bus.post({ t: 'friends', ids: [requireMe(), other] });
  }

  // ── location ──

  function lastFixOf(id: UserId): LocationFix | null {
    try {
      const text = storage.getItem(LOC_KEY + id);
      if (!text) return null;
      return decodeLocation(id, Uint8Array.from(JSON.parse(text) as number[]));
    } catch {
      return null;
    }
  }

  function replayLocations(to?: (fix: LocationFix) => void): void {
    if (!me) return;
    for (const friend of friendsOf(me)) {
      if (friend.status !== 'accepted') continue;
      const fix = lastFixOf(friend.profile.id);
      if (!fix) continue;
      if (to) to(fix);
      else for (const cb of locationCbs) cb(fix);
    }
  }

  function sendFix(fix: LocationFix): void {
    const packet = Array.from(encodeLocation(fix));
    count(LOCATION_PACKET_BYTES, 0);
    try {
      storage.setItem(LOC_KEY + fix.userId, JSON.stringify(packet));
    } catch {
      // the retained copy is best-effort
    }
    bus.post({ t: 'loc', from: fix.userId, packet });
  }

  // ── chat ──

  function withFullBody(message: Message): Message {
    const full = fullBodies.get(message.id);
    return full ? { ...message, body: full } : message;
  }

  function conversationView(conv: Conversation): Conversation {
    const list = db.msgs[conv.id];
    const last = list && list.length > 0 ? list[list.length - 1] : undefined;
    return last ? { ...conv, lastMessage: withFullBody(last) } : { ...conv };
  }

  // ── bus ──

  const stopListening = bus.listen((msg) => {
    if (!me) return;
    switch (msg.t) {
      case 'friends':
        if (msg.ids.includes(me)) {
          emitFriends();
          replayLocations();
        }
        break;
      case 'msg':
        if (msg.to.includes(me)) {
          fullBodies.set(msg.message.id, msg.message.body);
          count(0, wireSizeOfBody(msg.message.body) + 80);
          for (const cb of messageCbs) cb(msg.message);
        }
        break;
      case 'sig':
        if (msg.to === me) {
          count(0, byteLength(JSON.stringify(msg.signal)));
          for (const cb of signalCbs) cb(msg.from, msg.signal);
        }
        break;
      case 'loc': {
        if (msg.from === me || !isAcceptedFriend(msg.from)) break;
        const fix = decodeLocation(msg.from, Uint8Array.from(msg.packet));
        if (!fix) break;
        count(0, LOCATION_PACKET_BYTES);
        for (const cb of locationCbs) cb(fix);
        break;
      }
    }
  });

  // ── the contract ──

  const backend: MockBackend = {
    kind: 'mock',

    async connect(id) {
      me = id;
      read();
      refreshStatus();
      for (const cb of statusCbs) cb(status);
      emitFriends();
      replayLocations();
    },

    onStatus(cb) {
      statusCbs.add(cb);
      cb(status);
      return () => {
        statusCbs.delete(cb);
      };
    },

    usage: () => usage,

    // identity

    async redeemTicket(input) {
      await latency(2);
      let code = input.trim();
      if (code.toLowerCase().startsWith(QR_TICKET_PREFIX)) code = code.slice(QR_TICKET_PREFIX.length);
      code = code.trim().toUpperCase();
      if (!TICKET_CODE_PATTERN.test(code)) throw new NibiError('ticket_invalid');
      requireOnline();
      const existing = read().tickets[code];
      if (existing) return { ...existing };
      const tier = code.split('-')[1] as TicketTier;
      const ticket: Ticket = {
        code,
        tier,
        festival: 'Beach, Please! 2027',
        label: TICKET_LABEL[tier],
        validFrom: '2027-07-07',
        validTo: '2027-07-11',
        gateId: tier === 'GA' ? 'gate-tokyo' : 'gate-rio',
      };
      db.tickets[code] = ticket;
      commit();
      return { ...ticket };
    },

    async createProfile(input: NewProfile) {
      await latency(2);
      requireOnline();
      read();
      const code = input.ticketCode.trim().toUpperCase();
      const ticket = db.tickets[code];
      if (!ticket) throw new NibiError('ticket_invalid');
      if (ticket.ownerId) throw new NibiError('ticket_used');
      let id = makeUserId();
      // "BT" ids are reserved for the simulated crowd.
      while (db.profiles[id] || id.startsWith(`${USER_ID_PREFIX}BT`)) id = makeUserId();
      const profile: Profile = {
        id,
        name: input.name.trim(),
        photo: input.photo,
        hue: hueOf(id),
        ticketCode: code,
        createdAt: Date.now(),
        ...(input.phoneHash ? { phoneHash: input.phoneHash } : {}),
      };
      db.profiles[id] = profile;
      ticket.ownerId = id;
      commit();
      // Act as this user straight away; the app reconnects right after sign-in anyway.
      me = id;
      return { ...profile };
    },

    async updateProfile(patch) {
      await latency();
      requireOnline();
      const id = requireMe();
      const current = read().profiles[id];
      if (!current) throw new NibiError('user_not_found');
      const next: Profile = { ...current };
      if (patch.name !== undefined) next.name = patch.name.trim();
      if (patch.photo !== undefined) next.photo = patch.photo;
      if (patch.phoneHash !== undefined) next.phoneHash = patch.phoneHash;
      db.profiles[id] = next;
      commit();
      // Friends see the new name/photo on their next list refresh.
      const others = friendsOf(id).map((f) => f.profile.id);
      if (others.length > 0) bus.post({ t: 'friends', ids: others });
      return { ...next };
    },

    async getProfile(id) {
      await latency();
      const canonical = normaliseUserId(id) ?? id;
      const profile = read().profiles[canonical];
      return profile ? { ...profile } : null;
    },

    async matchContacts(phoneHashes) {
      await latency(2);
      requireOnline();
      const wanted = new Set(phoneHashes);
      count(phoneHashes.length * 32, 0);
      return Object.values(read().profiles)
        .filter((p) => p.id !== me && p.phoneHash !== undefined && wanted.has(p.phoneHash))
        .map((p) => ({ ...p }));
    },

    // friends

    async listFriends() {
      return me ? friendsOf(me) : [];
    },

    async requestFriend(otherRaw, via: FriendVia) {
      await latency();
      requireOnline();
      const id = requireMe();
      const other = normaliseUserId(otherRaw) ?? otherRaw;
      const profile = read().profiles[other];
      if (!profile) throw new NibiError('user_not_found');
      if (other === id) throw new NibiError('unknown', 'You cannot add yourself');
      const key = edgeKey(id, other);
      const existing = db.edges[key];
      const now = Date.now();
      if (!existing) {
        db.edges[key] = {
          a: id,
          b: other,
          status: via === 'qr' ? 'accepted' : 'pending',
          by: id,
          since: now,
        };
      } else if (existing.status === 'pending' && (via === 'qr' || existing.by !== id)) {
        // A QR scan, or both people asking each other, settles it on the spot.
        existing.status = 'accepted';
        existing.since = now;
      }
      commit();
      count(48, 0);
      friendsChanged(other);
      const edge = db.edges[key];
      return {
        profile: { ...profile },
        status: edge.status === 'accepted' ? 'accepted' : edge.by === id ? 'pending_out' : 'pending_in',
        since: edge.since,
      };
    },

    async respondFriend(otherRaw, accept) {
      await latency();
      requireOnline();
      const id = requireMe();
      const other = normaliseUserId(otherRaw) ?? otherRaw;
      const key = edgeKey(id, other);
      const edge = read().edges[key];
      if (!edge) throw new NibiError('user_not_found');
      if (accept) {
        edge.status = 'accepted';
        edge.since = Date.now();
      } else {
        delete db.edges[key];
      }
      commit();
      count(32, 0);
      friendsChanged(other);
    },

    async removeFriend(otherRaw) {
      await latency();
      requireOnline();
      const id = requireMe();
      const other = normaliseUserId(otherRaw) ?? otherRaw;
      read();
      delete db.edges[edgeKey(id, other)];
      commit();
      count(32, 0);
      friendsChanged(other);
    },

    onFriends(cb) {
      friendCbs.add(cb);
      return () => {
        friendCbs.delete(cb);
      };
    },

    // location

    publishLocation(fix) {
      if (status === 'offline') {
        // Only the newest fix matters once the link is back.
        pendingFix = fix;
        return;
      }
      sendFix(fix);
    },

    onLocation(cb) {
      locationCbs.add(cb);
      replayLocations(cb);
      return () => {
        locationCbs.delete(cb);
      };
    },

    // chat

    async listConversations() {
      await latency();
      if (!me) return [];
      const id = me;
      return Object.values(read().convs)
        .filter((c) => c.memberIds.includes(id))
        .map(conversationView)
        .sort(
          (x, y) =>
            (y.lastMessage?.sentAt ?? y.createdAt) - (x.lastMessage?.sentAt ?? x.createdAt),
        );
    },

    async openDm(otherRaw) {
      await latency();
      const id = requireMe();
      const other = normaliseUserId(otherRaw) ?? otherRaw;
      if (!read().profiles[other]) throw new NibiError('user_not_found');
      const convId = `dm-${[id, other].sort().join('_')}`;
      if (!db.convs[convId]) {
        requireOnline();
        db.convs[convId] = {
          id: convId,
          kind: 'dm',
          name: '',
          memberIds: [id, other].sort(),
          createdAt: Date.now(),
        };
        commit();
      }
      return conversationView(db.convs[convId]);
    },

    async createGroup(name, memberIds) {
      await latency();
      requireOnline();
      const id = requireMe();
      read();
      const members = Array.from(new Set([id, ...memberIds.map((m) => normaliseUserId(m) ?? m)]));
      const conv: Conversation = {
        id: `g-${uuid()}`,
        kind: 'group',
        name: name.trim(),
        memberIds: members,
        createdAt: Date.now(),
      };
      db.convs[conv.id] = conv;
      commit();
      count(byteLength(JSON.stringify(conv)), 0);
      return { ...conv };
    },

    async listMessages(convId, opts) {
      await latency();
      const all = read().msgs[convId] ?? [];
      const before = opts?.before ?? Number.POSITIVE_INFINITY;
      const limit = opts?.limit ?? 60;
      return all
        .filter((m) => m.sentAt < before)
        .slice(-limit)
        .map(withFullBody);
    },

    async sendMessage(draft: MessageDraft) {
      requireOnline();
      await latency();
      requireOnline();
      const id = requireMe();
      const conv = read().convs[draft.convId];
      if (!conv) throw new NibiError('unknown', 'Conversation not found');
      const list = (db.msgs[draft.convId] ??= []);
      const duplicate = list.find((m) => m.id === draft.id);
      if (duplicate) return withFullBody(duplicate);
      const message: Message = {
        id: draft.id,
        convId: draft.convId,
        senderId: id,
        body: draft.body,
        sentAt: Date.now(),
        status: 'sent',
      };
      list.push(message);
      fullBodies.set(message.id, message.body);
      commit();
      count(wireSizeOfBody(draft.body) + 80, 0);
      bus.post({ t: 'msg', to: conv.memberIds.filter((m) => m !== id), message });
      return message;
    },

    onMessage(cb) {
      messageCbs.add(cb);
      return () => {
        messageCbs.delete(cb);
      };
    },

    async uploadMedia(blob) {
      requireOnline();
      await latency(3);
      requireOnline();
      count(blob.size, 0);
      // A data URL (not an object URL) so the other tab can show it too.
      return blobToDataUrl(blob);
    },

    // calls

    async sendSignal(to, signal) {
      requireOnline();
      const id = requireMe();
      count(byteLength(JSON.stringify(signal)), 0);
      bus.post({ t: 'sig', to, from: id, signal });
    },

    onSignal(cb) {
      signalCbs.add(cb);
      return () => {
        signalCbs.delete(cb);
      };
    },

    async rtcToken(room, opts): Promise<RtcGrant> {
      if (!rtcConfigured(env)) {
        throw new NibiError('not_configured', 'LiveKit keys are missing from .env.local');
      }
      const profile = me ? read().profiles[me] : undefined;
      return mintRtcToken(env, {
        room,
        identity: opts.identity ?? identities.user(me ?? `guest-${uuid().slice(0, 8)}`),
        name: opts.name ?? profile?.name,
        canPublish: opts.canPublish,
      });
    },

    // extras

    setLink(next) {
      override = next;
      refreshStatus();
    },

    adopt(profile, ticket) {
      read();
      if (db.profiles[profile.id]) return;
      db.profiles[profile.id] = { ...profile };
      if (ticket) db.tickets[ticket.code] = { ...ticket, ownerId: profile.id };
      commit();
    },

    resetUsage() {
      usage = { bytesUp: 0, bytesDown: 0, since: Date.now() };
      count(0, 0);
    },

    dispose() {
      stopListening();
      bus.close();
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('online', onNetChange);
        window.removeEventListener('offline', onNetChange);
      }
      netInfo?.removeEventListener?.('change', onNetChange);
    },
  };

  return backend;
}
