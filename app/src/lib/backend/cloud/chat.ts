/**
 * Chat: messages are rows in `messages`, written with a plain insert and
 * delivered by Supabase Realtime (postgres_changes), filtered to my
 * conversations.
 *
 * Idempotent on the client-generated message id: a retried send hits the
 * primary key and returns the stored row; an incoming message is delivered to
 * the app once, however many paths it arrives on.
 *
 * Safety net: the sender also publishes a ~60-byte MQTT nudge. If Realtime has
 * not delivered the message a moment later (publication not enabled, socket
 * down, conversation created seconds ago), the receiver fetches it.
 */
import { NibiError } from '@shared/contracts';
import type { Conversation, Message, MessageDraft, Unsub, UserId } from '@shared/contracts';
import { normaliseUserId, uuid } from '@/lib/ids';
import { byActivity, conversationFromRow, dmId, messageFromRow } from './rows';
import type { ConversationRow, MessageRow } from './rows';
import { isDuplicate, must, toNibiError } from './supabase';
import type { CloudCtx } from './supabase';
import type { Nudge } from './topics';

export interface Chat {
  listConversations(): Promise<Conversation[]>;
  openDm(other: UserId): Promise<Conversation>;
  createGroup(name: string, memberIds: UserId[]): Promise<Conversation>;
  listMessages(convId: string, opts?: { before?: number; limit?: number }): Promise<Message[]>;
  sendMessage(draft: MessageDraft): Promise<Message>;
  onMessage(cb: (message: Message) => void): Unsub;
  /** An MQTT hint that a message exists. */
  onNudge(nudge: Extract<Nudge, { k: 'msg' }>): void;
  /** Fetch whatever arrived while the link was down. */
  catchUp(): void;
  start(me: UserId): void;
  stop(): void;
  /** App in the background: drop the Realtime channels (their heartbeats wake the radio). */
  pause(): void;
  /** Back on screen: listen again; the rejoin runs a catch-up. */
  resume(): void;
}

const DEFAULT_PAGE = 60;
/** Realtime `in` filters take at most 100 values. */
const MAX_FILTER_VALUES = 100;
/** How long Realtime gets to deliver a message before a nudge triggers a fetch. */
const NUDGE_GRACE_MS = 1_500;
const CATCH_UP_GAP_MS = 3_000;
const SEEN_LIMIT = 600;
const CATCH_UP_PAGE = 200;
const MESSAGE_COLUMNS = 'id, conv_id, sender_id, body, sent_at';

type RealtimeChannel = ReturnType<CloudCtx['sb']['channel']>;

export function createChat(ctx: CloudCtx): Chat {
  const cbs = new Set<(message: Message) => void>();
  const convs = new Map<string, Conversation>();
  const seen = new Set<string>();
  let me: UserId | null = null;
  let listed = false;
  /**
   * Catch-up cursor: everything up to here has been fetched in full by a
   * catch-up. Only full catch-ups move it. Realtime rows, list snapshots and my
   * own sends do not, because messages missed while offline can be older than
   * whatever arrives first after reconnecting.
   */
  let cursor: string | null = null;
  let startedAt = 0;
  let membersChannel: RealtimeChannel | null = null;
  let messagesChannel: RealtimeChannel | null = null;
  let messagesKey = '';
  let channelSerial = 0;
  let membersSerial = 0;
  let lastCatchUp = 0;
  let catchUpTimer: ReturnType<typeof setTimeout> | null = null;

  function markSeen(id: string): void {
    seen.add(id);
    if (seen.size > SEEN_LIMIT) {
      const oldest = seen.values().next().value;
      if (oldest !== undefined) seen.delete(oldest);
    }
  }

  /** A row from any path (realtime, catch-up, nudge fetch). Delivers it once, never my own. */
  function incoming(row: MessageRow): void {
    if (!row?.id || seen.has(row.id)) return;
    markSeen(row.id);
    if (row.sender_id === me) return;
    const message = messageFromRow(row);
    if (!message) return;
    const conv = convs.get(message.convId);
    if (conv) convs.set(conv.id, { ...conv, lastMessage: message });
    for (const cb of cbs) cb(message);
  }

  // ── realtime ──

  function resubscribe(): void {
    const owner = me;
    if (!owner) return;
    const ids = [...convs.keys()].sort();
    const key = ids.join(',');
    if (key === messagesKey && messagesChannel) return;
    messagesKey = key;
    const previous = messagesChannel;
    messagesChannel = null;
    if (previous) void ctx.sb.removeChannel(previous);
    if (ids.length === 0) return;

    // Past the filter limit, take every insert and drop foreign ones here.
    const filter = ids.length <= MAX_FILTER_VALUES ? `conv_id=in.(${ids.join(',')})` : undefined;
    let joinedBefore = false;
    channelSerial += 1;
    messagesChannel = ctx.sb
      .channel(`nibi-msg-${owner}-${channelSerial}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', ...(filter ? { filter } : {}) },
        (payload) => {
          const row = payload.new as MessageRow;
          if (convs.has(row.conv_id)) incoming(row);
        },
      )
      .subscribe((status, err) => {
        if (status === 'SUBSCRIBED') {
          // A rejoin after a drop, or a swap of the filter: something may have slipped through.
          if (joinedBefore || channelSerial > 1) catchUp();
          joinedBefore = true;
        } else if (status === 'CHANNEL_ERROR') {
          console.warn('[nibi/cloud] message realtime unavailable; relying on nudges', err?.message);
        }
      });
  }

  // ── fetching ──

  async function fetchConversations(only?: string): Promise<Conversation[]> {
    const owner = ctx.requireMe();
    const rows = await must<ConversationRow[]>(
      ctx.sb.rpc('nibi_conversations', { p_user: owner, p_conv: only ?? null }),
    );
    const list = rows.map(conversationFromRow);
    if (owner !== me) return list;
    if (!only) {
      convs.clear();
      listed = true;
    }
    // Deliberately no markSeen/cursor move here: a list snapshot is not a
    // delivery, and catch-up must still hand those rows to onMessage.
    for (const conv of list) convs.set(conv.id, conv);
    resubscribe();
    return list;
  }

  /**
   * Fetches rows newer than `since` (pages of 200) and delivers them.
   * Returns the newest sent_at fetched, or null when nothing came back.
   */
  async function fetchSince(convIds: string[], since: string): Promise<string | null> {
    if (convIds.length === 0) return null;
    let from = since;
    let newest: string | null = null;
    for (let page = 0; page < 5; page++) {
      const rows = await must<MessageRow[]>(
        ctx.sb
          .from('messages')
          .select(MESSAGE_COLUMNS)
          .in('conv_id', convIds)
          .gt('sent_at', from)
          .order('sent_at', { ascending: true })
          .limit(CATCH_UP_PAGE),
      );
      for (const row of rows) incoming(row);
      if (rows.length === 0) break;
      newest = rows[rows.length - 1].sent_at;
      from = newest;
      if (rows.length < CATCH_UP_PAGE) break;
    }
    return newest;
  }

  function catchUpSince(): string {
    // Before the first full catch-up, look back a little from the moment of connecting.
    return cursor ?? new Date(startedAt - 30_000).toISOString();
  }

  async function runCatchUp(): Promise<void> {
    if (!me) return;
    lastCatchUp = Date.now();
    // Snapshot before any await: rows that land meanwhile must not narrow the window.
    const since = catchUpSince();
    try {
      // New conversations created while away show up here too.
      await fetchConversations();
      const newest = await fetchSince([...convs.keys()].slice(0, MAX_FILTER_VALUES), since);
      if (newest && (!cursor || Date.parse(newest) > Date.parse(cursor))) cursor = newest;
    } catch (err) {
      console.warn('[nibi/cloud] chat catch-up failed', toNibiError(err).message);
    }
  }

  function catchUp(): void {
    if (!me || !listed || catchUpTimer) return;
    const wait = Math.max(0, lastCatchUp + CATCH_UP_GAP_MS - Date.now());
    catchUpTimer = setTimeout(() => {
      catchUpTimer = null;
      void runCatchUp();
    }, wait);
  }

  function listenMembers(id: UserId): void {
    // Being added to a conversation: start listening to it.
    membersSerial += 1;
    membersChannel = ctx.sb
      .channel(`nibi-members-${id}-${membersSerial}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'conversation_members', filter: `user_id=eq.${id}` },
        (payload) => {
          const convId = (payload.new as { conv_id?: string }).conv_id;
          if (!convId || convs.has(convId)) return;
          void fetchConversations(convId).catch(() => {});
        },
      )
      .subscribe();
  }

  async function membersOf(convId: string): Promise<UserId[]> {
    const known = convs.get(convId);
    if (known) return known.memberIds;
    const [conv] = await fetchConversations(convId);
    return conv?.memberIds ?? [];
  }

  return {
    async listConversations() {
      if (!me) return [];
      ctx.requireOnline();
      const list = await fetchConversations();
      return list.sort(byActivity);
    },

    async openDm(otherRaw) {
      const owner = ctx.requireMe();
      const other = normaliseUserId(otherRaw) ?? otherRaw;
      if (other === owner) throw new NibiError('unknown', 'You cannot message yourself');
      const id = dmId(owner, other);
      // Opening a chat that already exists costs nothing and works offline.
      const known = convs.get(id);
      if (known) return known;

      ctx.requireOnline();
      await must<null | ''>(
        ctx.sb
          .rpc('nibi_create_conversation', {
            p_id: id,
            p_kind: 'dm',
            p_name: '',
            p_creator: owner,
            p_members: [owner, other],
          })
          .then((res) => ({ data: res.error ? null : '', error: res.error })),
        'user_not_found',
      );
      const [conv] = await fetchConversations(id);
      if (!conv) throw new NibiError('unknown', 'The conversation could not be opened');
      return conv;
    },

    async createGroup(name, memberIds) {
      ctx.requireOnline();
      const owner = ctx.requireMe();
      const members = [...new Set([owner, ...memberIds.map((m) => normaliseUserId(m) ?? m)])];
      const id = `g-${uuid()}`;
      await must<null | ''>(
        ctx.sb
          .rpc('nibi_create_conversation', {
            p_id: id,
            p_kind: 'group',
            p_name: name.trim(),
            p_creator: owner,
            p_members: members,
          })
          .then((res) => ({ data: res.error ? null : '', error: res.error })),
        'user_not_found',
      );
      const conv: Conversation = {
        id,
        kind: 'group',
        name: name.trim(),
        memberIds: [...members].sort(),
        createdAt: Date.now(),
      };
      convs.set(id, conv);
      resubscribe();
      return conv;
    },

    async listMessages(convId, opts) {
      ctx.requireOnline();
      let query = ctx.sb
        .from('messages')
        .select(MESSAGE_COLUMNS)
        .eq('conv_id', convId)
        .order('sent_at', { ascending: false })
        .limit(opts?.limit ?? DEFAULT_PAGE);
      if (opts?.before !== undefined && Number.isFinite(opts.before)) {
        query = query.lt('sent_at', new Date(opts.before).toISOString());
      }
      const rows = await must<MessageRow[]>(query);
      const out: Message[] = [];
      // Newest first from the server (so `limit` keeps the latest page); oldest first for the UI.
      for (const row of rows.reverse()) {
        markSeen(row.id);
        const message = messageFromRow(row);
        if (message) out.push(message);
      }
      return out;
    },

    async sendMessage(draft) {
      ctx.requireOnline();
      const owner = ctx.requireMe();
      const insert = await ctx.sb
        .from('messages')
        .insert({ id: draft.id, conv_id: draft.convId, sender_id: owner, body: draft.body })
        .select(MESSAGE_COLUMNS)
        .single();
      let row = insert.data as MessageRow | null;
      if (insert.error) {
        // A retry of a send whose answer was lost: the row is already there.
        if (!isDuplicate(insert.error)) throw toNibiError(insert.error);
        row = await must<MessageRow>(
          ctx.sb.from('messages').select(MESSAGE_COLUMNS).eq('id', draft.id).single(),
        );
      }
      const message = row ? messageFromRow(row) : null;
      if (!row || !message) throw new NibiError('unknown', 'The message could not be stored');
      markSeen(row.id);
      const conv = convs.get(message.convId);
      if (conv) convs.set(conv.id, { ...conv, lastMessage: message });

      // Hint for the other members; the message itself is already safe in the database.
      void membersOf(message.convId)
        .then((members) => ctx.rt.nudge(members, { k: 'msg', c: message.convId, i: message.id }))
        .catch(() => {});
      return message;
    },

    onMessage(cb) {
      cbs.add(cb);
      return () => {
        cbs.delete(cb);
      };
    },

    onNudge(nudge) {
      if (!me || seen.has(nudge.i)) return;
      setTimeout(() => {
        if (!me || seen.has(nudge.i)) return; // Realtime got there first
        // One conversation only, so it must not move the shared cursor.
        void fetchSince([nudge.c], catchUpSince()).catch((err: unknown) => {
          console.warn('[nibi/cloud] nudged fetch failed', toNibiError(err).message);
        });
      }, NUDGE_GRACE_MS);
    },

    catchUp,

    start(id) {
      me = id;
      startedAt = Date.now();
      listenMembers(id);
    },

    pause() {
      if (membersChannel) void ctx.sb.removeChannel(membersChannel);
      if (messagesChannel) void ctx.sb.removeChannel(messagesChannel);
      membersChannel = null;
      messagesChannel = null;
      messagesKey = '';
    },

    resume() {
      if (!me || membersChannel) return;
      listenMembers(me);
      // A new message channel; its SUBSCRIBED status triggers a catch-up (channelSerial > 1).
      resubscribe();
      if (convs.size === 0) catchUp();
    },

    stop() {
      me = null;
      listed = false;
      cursor = null;
      convs.clear();
      seen.clear();
      messagesKey = '';
      lastCatchUp = 0;
      if (catchUpTimer) clearTimeout(catchUpTimer);
      catchUpTimer = null;
      if (membersChannel) void ctx.sb.removeChannel(membersChannel);
      if (messagesChannel) void ctx.sb.removeChannel(messagesChannel);
      membersChannel = null;
      messagesChannel = null;
    },
  };
}
