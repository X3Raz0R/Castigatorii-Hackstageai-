/**
 * Chat store: conversations, messages, unread counts and the offline outbox.
 *
 * Sending is optimistic. A message is shown at once as `queued`, written to
 * an outbox persisted in IndexedDB, and flushed when the link allows:
 * text and pins on any link that is not `offline`, photos and voice notes only
 * when it is `online`. Failed sends retry with backoff; after a few attempts a
 * message is parked as `failed` until the user retries it.
 */
import { create } from 'zustand';
import { NibiError } from '@shared/contracts';
import type {
  Conversation,
  LinkStatus,
  Message,
  MessageBody,
  MessageStatus,
  Unsub,
  UserId,
} from '@shared/contracts';
import { backend } from '@/lib/backend';
import { uuid } from '@/lib/ids';
import { idbDel, idbGet, idbSet, readJson, writeJson } from '@/lib/storage';
import { useLink } from './link';
import { useSession } from './session';

// ───────────────────────── outbox (pure logic) ──────────────────────

export type MediaKind = 'photo' | 'voice';
export type PhotoMeta = { w: number; h: number; thumb: string };
export type VoiceMeta = { durationMs: number; waveform: number[] };
export type MediaMeta = PhotoMeta | VoiceMeta;

export interface OutboxItem {
  /** The optimistic message; its id is reused on every retry so sends are idempotent. */
  message: Message;
  /** Present for photos and voice notes: the bytes still to upload. */
  media?: { kind: MediaKind; blob: Blob };
  /** Set once the upload succeeded, so a retry does not upload twice. */
  uploadedUrl?: string;
  attempts: number;
  /** Network-level failures ('offline'): they back off too, but never mark the item failed. */
  offlineTries?: number;
  /** Earliest time (unix ms) of the next attempt. */
  nextAt: number;
  /** Gave up; waits for a manual retry and no longer blocks the queue. */
  failed?: boolean;
}

export const MAX_ATTEMPTS = 5;

/** 2 s, 4 s, 8 s, 16 s, then capped at 30 s. */
export function backoffMs(attempts: number): number {
  return Math.min(30_000, 1000 * 2 ** Math.max(1, attempts));
}

/** Media that keeps failing at the network level waits for a link change after this many tries. */
export const MEDIA_OFFLINE_LIMIT = 4;
/** Parked until the link status changes (wireChat resets nextAt then). */
export const PARKED = Number.MAX_SAFE_INTEGER;

/**
 * Delay after a network-level failure: 4 s, 8 s, 16 s, 32 s, then 60 s.
 * Link status comes from tiny MQTT pings, so it can read "online" while a
 * 2 MB upload keeps failing; without this the whole file went out every 4 s.
 */
export function offlineDelayMs(tries: number): number {
  return Math.min(60_000, 4000 * 2 ** Math.max(0, tries - 1));
}

/** When an item that just failed at the network level may go again. */
export function nextOfflineAt(item: Pick<OutboxItem, 'media' | 'offlineTries'>, now: number): number {
  const tries = item.offlineTries ?? 1;
  if (item.media && tries >= MEDIA_OFFLINE_LIMIT) return PARKED;
  return now + offlineDelayMs(tries);
}

/**
 * The next outbox item that may be sent right now, or null.
 *
 * Order is first-in first-out per conversation, with one deliberate exception:
 * text may overtake a photo or voice note that is waiting for a better link.
 * A text that is backing off holds back later texts of the same conversation,
 * so messages never arrive out of order among themselves.
 */
export function nextSendable(items: OutboxItem[], link: LinkStatus, now: number): OutboxItem | null {
  if (link === 'offline') return null;
  const textBlocked = new Set<string>();
  const mediaBlocked = new Set<string>();
  for (const item of items) {
    if (item.failed) continue;
    const conv = item.message.convId;
    if (item.media) {
      if (link !== 'online' || mediaBlocked.has(conv) || item.nextAt > now) {
        mediaBlocked.add(conv);
        continue;
      }
      return item;
    }
    if (textBlocked.has(conv)) continue;
    if (item.nextAt > now) {
      textBlocked.add(conv);
      continue;
    }
    return item;
  }
  return null;
}

/** When to look at the outbox again because a backoff expires; null if nothing is waiting. */
export function nextWakeAt(items: OutboxItem[], now: number): number | null {
  let wake: number | null = null;
  for (const item of items) {
    // Parked items wait for a link change, not a timer (a huge timeout would also overflow setTimeout).
    if (item.failed || item.nextAt <= now || item.nextAt >= PARKED) continue;
    if (wake === null || item.nextAt < wake) wake = item.nextAt;
  }
  return wake;
}

// ─────────────────────────────── store ──────────────────────────────

export interface ChatState {
  conversations: Conversation[];
  messages: Record<string, Message[]>;
  unread: Record<string, number>;
  /** Conversation currently on screen; incoming messages there are not counted as unread. */
  activeConvId: string | null;
  loading: boolean;
  error: string | null;

  load(): Promise<void>;
  openDm(userId: UserId): Promise<Conversation>;
  createGroup(name: string, memberIds: UserId[]): Promise<Conversation>;
  loadMessages(convId: string): Promise<void>;
  /** Optimistic: returns at once, the outbox delivers. */
  send(convId: string, body: MessageBody): void;
  /** Queued until the link is `online`. `meta` is `{ w, h, thumb }` or `{ durationMs, waveform }`. */
  sendMedia(convId: string, kind: MediaKind, blob: Blob, meta: MediaMeta): void;
  markRead(convId: string): void;
  setActive(convId: string | null): void;
  /** Try a `failed` message again. */
  retry(messageId: string): void;
  /** Remove a message that was never delivered. */
  discard(messageId: string): void;
  totalUnread(): number;
  reset(): void;
}

const SEND_TIMEOUT_MS = 20_000;
const UPLOAD_TIMEOUT_MS = 90_000;
const CACHED_PER_CONV = 60;

let outbox: OutboxItem[] = [];
let outboxLoadedFor: UserId | null = null;
let flushing = false;
let wakeTimer: ReturnType<typeof setTimeout> | null = null;
let cacheTimer: ReturnType<typeof setTimeout> | null = null;
let lastSeen: Record<string, number> = {};

const myId = (): UserId | null => useSession.getState().me?.id ?? null;
const outboxKey = (me: UserId): string => `nibi:outbox:${me}`;
const cacheKey = (me: UserId): string => `nibi:cache:chat:${me}`;
const readKey = (me: UserId): string => `nibi:chat:read:${me}`;

interface ChatCache {
  conversations: Conversation[];
  messages: Record<string, Message[]>;
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function activity(conv: Conversation): number {
  return conv.lastMessage?.sentAt ?? conv.createdAt;
}

function sortConversations(list: Conversation[]): Conversation[] {
  return [...list].sort((a, b) => activity(b) - activity(a));
}

function upsertMessage(list: Message[], message: Message): Message[] {
  const index = list.findIndex((m) => m.id === message.id);
  if (index === -1) return [...list, message].sort((a, b) => a.sentAt - b.sentAt);
  const next = [...list];
  next[index] = message;
  return next;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timed out')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function objectUrl(blob: Blob): string {
  try {
    return URL.createObjectURL(blob);
  } catch {
    return '';
  }
}

function persistOutbox(): void {
  const me = myId();
  if (!me) return;
  if (outbox.length === 0) void idbDel(outboxKey(me));
  else void idbSet(outboxKey(me), outbox);
}

function persistRead(): void {
  const me = myId();
  if (me) writeJson(readKey(me), { unread: useChat.getState().unread, lastSeen });
}

/** Keeps the last few messages of each conversation for offline start-up. */
function scheduleCacheWrite(): void {
  if (cacheTimer) return;
  cacheTimer = setTimeout(() => {
    cacheTimer = null;
    const me = myId();
    if (!me) return;
    const { conversations, messages } = useChat.getState();
    const slim: Record<string, Message[]> = {};
    for (const [convId, list] of Object.entries(messages)) {
      slim[convId] = list
        .filter((m) => m.status === 'sent')
        .slice(-CACHED_PER_CONV)
        // Inline media can be megabytes; the cache keeps the thumbnail only.
        // Object URLs do not survive a restart either.
        .map((m) => {
          if (m.body.kind !== 'photo' && m.body.kind !== 'voice') return m;
          if (m.body.url.length <= 4096 && !m.body.url.startsWith('blob:')) return m;
          return m.body.kind === 'photo'
            ? { ...m, body: { ...m.body, url: m.body.thumb } }
            : { ...m, body: { ...m.body, url: '' } };
        });
    }
    void idbSet(cacheKey(me), { conversations, messages: slim } satisfies ChatCache);
  }, 800);
}

function patchMessage(message: Message): void {
  useChat.setState((s) => {
    const list = upsertMessage(s.messages[message.convId] ?? [], message);
    const conversations = s.conversations.map((c) =>
      c.id === message.convId && (!c.lastMessage || c.lastMessage.sentAt <= message.sentAt)
        ? { ...c, lastMessage: message }
        : c,
    );
    return {
      messages: { ...s.messages, [message.convId]: list },
      conversations: sortConversations(conversations),
    };
  });
  scheduleCacheWrite();
}

function setItemStatus(item: OutboxItem, status: MessageStatus): void {
  item.message = { ...item.message, status };
  patchMessage(item.message);
}

async function sendOne(item: OutboxItem): Promise<void> {
  setItemStatus(item, 'sending');
  try {
    let body = item.message.body;
    if (item.media) {
      if (!item.uploadedUrl) {
        item.uploadedUrl = await withTimeout(
          backend.uploadMedia(item.media.blob, item.media.kind),
          UPLOAD_TIMEOUT_MS,
        );
      }
      if (body.kind === 'photo' || body.kind === 'voice') body = { ...body, url: item.uploadedUrl };
    }
    const sent = await withTimeout(
      backend.sendMessage({ id: item.message.id, convId: item.message.convId, body }),
      SEND_TIMEOUT_MS,
    );
    outbox = outbox.filter((o) => o !== item);
    // Keep showing the local copy of a photo: the remote one may not be loadable yet.
    const shown =
      item.media && item.message.body.kind === 'photo' && item.message.body.url
        ? { ...sent, body: item.message.body }
        : sent;
    patchMessage({ ...shown, status: 'sent' });
  } catch (err) {
    if (err instanceof NibiError && err.code === 'offline') {
      // Not a failed attempt: the link dropped. Back off anyway; a link change flushes again.
      item.offlineTries = (item.offlineTries ?? 0) + 1;
      item.nextAt = nextOfflineAt(item, Date.now());
      setItemStatus(item, 'queued');
    } else {
      item.attempts += 1;
      if (item.attempts >= MAX_ATTEMPTS) {
        item.failed = true;
        setItemStatus(item, 'failed');
      } else {
        item.nextAt = Date.now() + backoffMs(item.attempts);
        setItemStatus(item, 'queued');
      }
    }
  }
  persistOutbox();
}

function scheduleWake(): void {
  if (wakeTimer) clearTimeout(wakeTimer);
  wakeTimer = null;
  const wake = nextWakeAt(outbox, Date.now());
  if (wake === null) return;
  wakeTimer = setTimeout(() => void flushOutbox(), Math.max(50, wake - Date.now()));
}

/** Sends whatever the current link allows, one message at a time. */
export async function flushOutbox(): Promise<void> {
  if (flushing) return;
  flushing = true;
  try {
    for (;;) {
      const item = nextSendable(outbox, useLink.getState().status, Date.now());
      if (!item) break;
      await sendOne(item);
    }
  } finally {
    flushing = false;
    scheduleWake();
  }
}

/** Copy of the outbox, for debugging and tests. */
export function outboxSnapshot(): OutboxItem[] {
  return [...outbox];
}

async function restoreOutbox(me: UserId): Promise<void> {
  if (outboxLoadedFor === me) return;
  outboxLoadedFor = me;
  const stored = (await idbGet<OutboxItem[]>(outboxKey(me))) ?? [];
  const known = new Set(outbox.map((o) => o.message.id));
  const restored = stored
    .filter((o) => !known.has(o.message.id))
    .map((o): OutboxItem => {
      let body = o.message.body;
      // Object URLs die with the page; rebuild them from the stored blob.
      if (o.media && (body.kind === 'photo' || body.kind === 'voice')) {
        body = { ...body, url: objectUrl(o.media.blob) };
      }
      return {
        ...o,
        nextAt: 0,
        message: { ...o.message, body, status: o.failed ? 'failed' : 'queued' },
      };
    });
  outbox = [...restored, ...outbox];
  for (const item of restored) patchMessage(item.message);
}

function enqueue(item: OutboxItem): void {
  outbox.push(item);
  useChat.setState((s) => ({
    messages: {
      ...s.messages,
      [item.message.convId]: upsertMessage(s.messages[item.message.convId] ?? [], item.message),
    },
    conversations: sortConversations(
      s.conversations.map((c) =>
        c.id === item.message.convId ? { ...c, lastMessage: item.message } : c,
      ),
    ),
  }));
  persistOutbox();
  void flushOutbox();
}

function upsertConversation(conv: Conversation): void {
  useChat.setState((s) => ({
    conversations: sortConversations([conv, ...s.conversations.filter((c) => c.id !== conv.id)]),
  }));
  scheduleCacheWrite();
}

export const useChat = create<ChatState>()((set, get) => ({
  conversations: [],
  messages: {},
  unread: {},
  activeConvId: null,
  loading: false,
  error: null,

  async load() {
    const me = myId();
    if (!me) {
      get().reset();
      return;
    }
    set({ loading: true, error: null });
    const saved = readJson<{ unread?: Record<string, number>; lastSeen?: Record<string, number> }>(
      readKey(me),
      {},
    );
    lastSeen = { ...saved.lastSeen, ...lastSeen };
    set((s) => ({ unread: { ...saved.unread, ...s.unread } }));

    if (get().conversations.length === 0) {
      const cached = await idbGet<ChatCache>(cacheKey(me));
      if (cached && get().conversations.length === 0) {
        set((s) => ({
          conversations: cached.conversations,
          messages: { ...cached.messages, ...s.messages },
        }));
      }
    }
    await restoreOutbox(me);

    try {
      const conversations = sortConversations(await backend.listConversations());
      set((s) => {
        const unread = { ...s.unread };
        // Something arrived while the app was closed: show at least a dot.
        for (const conv of conversations) {
          const last = conv.lastMessage;
          if (!last || last.senderId === me || conv.id === s.activeConvId) continue;
          if (!unread[conv.id] && last.sentAt > (lastSeen[conv.id] ?? conv.createdAt)) unread[conv.id] = 1;
        }
        // A queued message is newer than anything the server knows about.
        const merged = conversations.map((conv) => {
          const pending = outbox.filter((o) => o.message.convId === conv.id).at(-1)?.message;
          return pending && (!conv.lastMessage || conv.lastMessage.sentAt <= pending.sentAt)
            ? { ...conv, lastMessage: pending }
            : conv;
        });
        return { conversations: sortConversations(merged), unread, loading: false };
      });
      persistRead();
      scheduleCacheWrite();
    } catch (err) {
      // Offline start: keep whatever the cache gave us.
      set({ loading: false, error: errorText(err) });
    }
    void flushOutbox();
  },

  async openDm(userId) {
    const conv = await backend.openDm(userId);
    upsertConversation(conv);
    return conv;
  },

  async createGroup(name, memberIds) {
    const conv = await backend.createGroup(name, memberIds);
    upsertConversation(conv);
    return conv;
  },

  async loadMessages(convId) {
    const server = await backend.listMessages(convId);
    set((s) => {
      const byId = new Map(server.map((m) => [m.id, m]));
      const newest = server.length > 0 ? server[server.length - 1].sentAt : 0;
      for (const local of s.messages[convId] ?? []) {
        if (byId.has(local.id)) continue;
        // Keep what the server cannot know yet: unsent messages, and anything
        // that arrived over realtime after this snapshot was taken.
        if (local.status !== 'sent' || local.sentAt > newest) byId.set(local.id, local);
      }
      for (const item of outbox) {
        if (item.message.convId === convId) byId.set(item.message.id, item.message);
      }
      const list = [...byId.values()].sort((a, b) => a.sentAt - b.sentAt);
      return { messages: { ...s.messages, [convId]: list } };
    });
    scheduleCacheWrite();
  },

  send(convId, body) {
    const me = myId();
    if (!me) return;
    enqueue({
      message: { id: uuid(), convId, senderId: me, body, sentAt: Date.now(), status: 'queued' },
      attempts: 0,
      nextAt: 0,
    });
  },

  sendMedia(convId, kind, blob, meta) {
    const me = myId();
    if (!me) return;
    const url = objectUrl(blob);
    const body: MessageBody =
      kind === 'photo'
        ? { kind: 'photo', url, ...(meta as PhotoMeta) }
        : { kind: 'voice', url, ...(meta as VoiceMeta) };
    enqueue({
      message: { id: uuid(), convId, senderId: me, body, sentAt: Date.now(), status: 'queued' },
      media: { kind, blob },
      attempts: 0,
      nextAt: 0,
    });
  },

  markRead(convId) {
    lastSeen[convId] = Date.now();
    if (get().unread[convId]) {
      set((s) => {
        const unread = { ...s.unread };
        delete unread[convId];
        return { unread };
      });
    }
    persistRead();
  },

  setActive(convId) {
    set({ activeConvId: convId });
    if (convId) get().markRead(convId);
  },

  retry(messageId) {
    const item = outbox.find((o) => o.message.id === messageId);
    if (!item) return;
    item.failed = false;
    item.attempts = 0;
    item.offlineTries = 0;
    item.nextAt = 0;
    setItemStatus(item, 'queued');
    persistOutbox();
    void flushOutbox();
  },

  discard(messageId) {
    const item = outbox.find((o) => o.message.id === messageId);
    if (!item) return;
    outbox = outbox.filter((o) => o !== item);
    persistOutbox();
    set((s) => {
      const convId = item.message.convId;
      const list = (s.messages[convId] ?? []).filter((m) => m.id !== messageId);
      const conversations = s.conversations.map((c) =>
        c.id === convId && c.lastMessage?.id === messageId ? { ...c, lastMessage: list.at(-1) } : c,
      );
      return { messages: { ...s.messages, [convId]: list }, conversations };
    });
  },

  totalUnread: () => Object.values(get().unread).reduce((sum, n) => sum + n, 0),

  reset() {
    outbox = [];
    outboxLoadedFor = null;
    lastSeen = {};
    if (wakeTimer) clearTimeout(wakeTimer);
    wakeTimer = null;
    set({ conversations: [], messages: {}, unread: {}, activeConvId: null, loading: false, error: null });
  },
}));

function receive(message: Message): void {
  const me = myId();
  const state = useChat.getState();
  if ((state.messages[message.convId] ?? []).some((m) => m.id === message.id)) return;
  const known = state.conversations.some((c) => c.id === message.convId);
  patchMessage({ ...message, status: 'sent' });
  if (message.senderId !== me && state.activeConvId !== message.convId) {
    useChat.setState((s) => ({
      unread: { ...s.unread, [message.convId]: (s.unread[message.convId] ?? 0) + 1 },
    }));
    persistRead();
  }
  // First message of a conversation someone else started: fetch its details.
  if (!known) void state.load();
}

/** Subscribes the store to backend and link events. Called once from boot. */
export function wireChat(): Unsub {
  const offMessage = backend.onMessage(receive);
  let last = useLink.getState().status;
  const offLink = useLink.subscribe((s) => {
    if (s.status === last) return;
    last = s.status;
    if (s.status === 'offline') return;
    // The link came back or got better: retry now instead of waiting out a backoff.
    for (const item of outbox) if (!item.failed) item.nextAt = 0;
    void flushOutbox();
  });
  return () => {
    offMessage();
    offLink();
  };
}
