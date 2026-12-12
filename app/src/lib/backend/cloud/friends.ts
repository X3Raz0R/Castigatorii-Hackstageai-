/**
 * Friendships: one row per pair in `friendships`, mapped to the `Friend` each
 * side sees.
 *
 * The list is read with one small RPC that leaves the photos out; a photo is
 * only downloaded when that profile's `rev` changed since it was last cached,
 * so a refresh on a weak link costs a few hundred bytes, not N × 6 KB.
 */
import { NibiError } from '@shared/contracts';
import type { Friend, FriendVia, Profile, Unsub, UserId } from '@shared/contracts';
import { normaliseUserId } from '@/lib/ids';
import { readJson, safeLocalStorage, writeJson } from '@/lib/storage';
import type { KV } from '@/lib/storage';
import { friendFromListRow, friendFromRow, pairOf, planFriendRequest, profileFromRow } from './rows';
import type { FriendListRow, FriendshipRow, ProfileRow } from './rows';
import { isDuplicate, maybe, must, toNibiError } from './supabase';
import type { CloudCtx } from './supabase';

export interface Friends {
  list(): Promise<Friend[]>;
  request(other: UserId, via: FriendVia): Promise<Friend>;
  respond(other: UserId, accept: boolean): Promise<void>;
  remove(other: UserId): Promise<void>;
  /** Refetch shortly (coalesces bursts of change events). */
  refreshSoon(delayMs?: number): void;
  /** Fires with the full list after every refresh that changed something. */
  onChange(cb: (friends: Friend[]) => void): Unsub;
  /** Ids of everyone in the list, any status — who to tell when my profile changes. */
  knownIds(): UserId[];
  start(me: UserId): void;
  stop(): void;
  /** App in the background: drop the Realtime channel (its heartbeats wake the radio). */
  pause(): void;
  /** Back on screen: listen again and refetch whatever changed meanwhile. */
  resume(): void;
}

interface PhotoCache {
  [id: UserId]: { rev: string; photo: string };
}

const PHOTO_CACHE_KEY = 'nibi:cloud:photos:';
/** A list this fresh is returned as is (boot asks for it right after connect already did). */
const FRESH_MS = 1_500;

type RealtimeChannel = ReturnType<CloudCtx['sb']['channel']>;

export function createFriends(ctx: CloudCtx, kv: KV = safeLocalStorage()): Friends {
  const cbs = new Set<(friends: Friend[]) => void>();
  let me: UserId | null = null;
  let current: Friend[] | null = null;
  let signature = '';
  let fetchedAt = 0;
  let inflight: Promise<Friend[]> | null = null;
  /** A change arrived while a fetch was in flight: that fetch may predate it, so fetch once more. */
  let again = false;
  let soon: ReturnType<typeof setTimeout> | null = null;
  let channel: RealtimeChannel | null = null;
  let channelSerial = 0;
  let photos: PhotoCache = {};

  async function fetchPhotos(rows: FriendListRow[]): Promise<void> {
    const stale = rows.filter((row) => photos[row.other_id]?.rev !== (row.rev ?? ''));
    if (stale.length === 0) return;
    const fetched = await must<Pick<ProfileRow, 'id' | 'photo'>[]>(
      ctx.sb
        .from('profiles')
        .select('id, photo')
        .in(
          'id',
          stale.map((row) => row.other_id),
        ),
    );
    const byId = new Map(fetched.map((row) => [row.id, row.photo ?? '']));
    for (const row of stale) {
      photos[row.other_id] = { rev: row.rev ?? '', photo: byId.get(row.other_id) ?? '' };
    }
  }

  async function load(owner: UserId): Promise<Friend[]> {
    const rows = await must<FriendListRow[]>(ctx.sb.rpc('nibi_friends', { p_user: owner }));
    try {
      await fetchPhotos(rows);
    } catch (err) {
      // Names without photos beat no list at all; the next refresh tries again.
      console.warn('[nibi/cloud] friend photos unavailable', err);
    }
    if (owner !== me) return [];

    // Forget photos of people who are no longer in the list.
    const keep = new Set(rows.map((row) => row.other_id));
    for (const id of Object.keys(photos)) if (!keep.has(id)) delete photos[id];
    writeJson(PHOTO_CACHE_KEY + owner, photos, kv);

    const friends = rows
      .map((row) => friendFromListRow(row, owner, photos[row.other_id]?.photo ?? ''))
      .sort((x, y) => y.since - x.since);
    const next = JSON.stringify(rows);
    const changed = next !== signature;
    signature = next;
    current = friends;
    fetchedAt = Date.now();
    if (changed) for (const cb of cbs) cb(friends);
    return friends;
  }

  function refresh(): Promise<Friend[]> {
    const owner = me;
    if (!owner) return Promise.resolve([]);
    if (inflight) return inflight;
    const run = load(owner).finally(() => {
      if (inflight === run) inflight = null;
      if (again) {
        again = false;
        refreshSoon(0);
      }
    });
    inflight = run;
    return run;
  }

  function refreshSoon(delayMs = 250): void {
    if (!me) return;
    if (inflight) {
      again = true;
      return;
    }
    if (soon) return;
    soon = setTimeout(() => {
      soon = null;
      if (inflight) {
        again = true;
        return;
      }
      refresh().catch((err: unknown) => {
        console.warn('[nibi/cloud] friends refresh failed', toNibiError(err).message);
      });
    }, delayMs);
  }

  async function fetchRow(owner: UserId, other: UserId): Promise<FriendshipRow | null> {
    const { a, b } = pairOf(owner, other);
    return maybe<FriendshipRow>(
      ctx.sb.from('friendships').select('*').eq('a', a).eq('b', b).maybeSingle(),
    );
  }

  /** Tell the other side over MQTT, and bring my own list up to date. */
  function changed(other: UserId): void {
    ctx.rt.nudge([other], { k: 'friends' });
    refreshSoon(0);
  }

  function listen(id: UserId): void {
    // Row changes arrive over Supabase Realtime; the MQTT nudge covers the
    // case where Realtime is not enabled or its socket is down.
    const onChangeEvent = (): void => refreshSoon();
    // A fresh topic each time: a channel still being removed would otherwise be handed back.
    channelSerial += 1;
    channel = ctx.sb
      .channel(`nibi-friends-${id}-${channelSerial}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'friendships', filter: `a=eq.${id}` },
        onChangeEvent,
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'friendships', filter: `b=eq.${id}` },
        onChangeEvent,
      )
      .subscribe((status, err) => {
        if (status === 'CHANNEL_ERROR') {
          console.warn('[nibi/cloud] friends realtime unavailable; relying on nudges', err?.message);
        }
      });
  }

  return {
    async list() {
      if (!me) return [];
      if (current && Date.now() - fetchedAt < FRESH_MS) return current;
      try {
        ctx.requireOnline();
        return await refresh();
      } catch (err) {
        // Offline with a list from earlier in this session: that list is the answer.
        if (current && toNibiError(err).code === 'offline') return current;
        throw toNibiError(err);
      }
    },

    async request(otherRaw, via) {
      ctx.requireOnline();
      const owner = ctx.requireMe();
      const other = normaliseUserId(otherRaw) ?? otherRaw;
      if (other === owner) throw new NibiError('unknown', 'You cannot add yourself');

      const [profileRow, existing] = await Promise.all([
        maybe<ProfileRow>(
          ctx.sb
            .from('profiles')
            .select('id, name, photo, hue, created_at, updated_at')
            .eq('id', other)
            .maybeSingle(),
        ),
        fetchRow(owner, other),
      ]);
      if (!profileRow) throw new NibiError('user_not_found');
      const profile: Profile = profileFromRow(profileRow);
      photos[other] = { rev: profileRow.updated_at ?? '', photo: profile.photo };

      const { a, b } = pairOf(owner, other);
      let row = existing;
      // Two rounds at most: the second only when the other person wrote the row in between.
      for (let round = 0; round < 2; round++) {
        const plan = planFriendRequest(row, owner, other, via);
        if (plan.op === 'keep') break;
        if (plan.op === 'accept') {
          row = await must<FriendshipRow>(
            ctx.sb
              .from('friendships')
              .update({ status: 'accepted', accepted_at: new Date().toISOString() })
              .eq('a', a)
              .eq('b', b)
              .select('*')
              .single(),
          );
          break;
        }
        const { data, error } = await ctx.sb.from('friendships').insert(plan.row).select('*').single();
        if (!error && data) {
          row = data as FriendshipRow;
          break;
        }
        if (!isDuplicate(error)) throw toNibiError(error, 'user_not_found');
        row = await fetchRow(owner, other);
      }
      if (!row) throw new NibiError('unknown', 'The friend request could not be saved');

      changed(other);
      return friendFromRow(row, owner, profile);
    },

    async respond(otherRaw, accept) {
      ctx.requireOnline();
      const owner = ctx.requireMe();
      const other = normaliseUserId(otherRaw) ?? otherRaw;
      const { a, b } = pairOf(owner, other);
      const query = accept
        ? ctx.sb
            .from('friendships')
            .update({ status: 'accepted', accepted_at: new Date().toISOString() })
            .eq('a', a)
            .eq('b', b)
            .select('a')
        : ctx.sb.from('friendships').delete().eq('a', a).eq('b', b).select('a');
      const rows = await must<{ a: string }[]>(query);
      if (rows.length === 0) throw new NibiError('user_not_found');
      changed(other);
    },

    async remove(otherRaw) {
      ctx.requireOnline();
      const owner = ctx.requireMe();
      const other = normaliseUserId(otherRaw) ?? otherRaw;
      const { a, b } = pairOf(owner, other);
      await must<{ a: string }[]>(
        ctx.sb.from('friendships').delete().eq('a', a).eq('b', b).select('a'),
      );
      changed(other);
    },

    refreshSoon,

    onChange(cb) {
      cbs.add(cb);
      return () => {
        cbs.delete(cb);
      };
    },

    knownIds: () => (current ?? []).map((f) => f.profile.id),

    start(id) {
      me = id;
      photos = readJson<PhotoCache>(PHOTO_CACHE_KEY + id, {}, kv);
      listen(id);
    },

    pause() {
      if (channel) void ctx.sb.removeChannel(channel);
      channel = null;
    },

    resume() {
      if (!me || channel) return;
      listen(me);
      refreshSoon();
    },

    stop() {
      me = null;
      current = null;
      signature = '';
      fetchedAt = 0;
      inflight = null;
      again = false;
      if (soon) clearTimeout(soon);
      soon = null;
      if (channel) void ctx.sb.removeChannel(channel);
      channel = null;
    },
  };
}
