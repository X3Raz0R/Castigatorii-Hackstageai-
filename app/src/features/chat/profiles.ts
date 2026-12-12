/**
 * Who is behind a user id in a conversation. Friends and me come from the
 * stores; other group members are fetched once and cached for the session.
 */
import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import type { Conversation, Profile, UserId } from '@shared/contracts';
import { backend } from '@/lib/backend';
import { useFriends } from '@/state/friends';
import { useSession } from '@/state/session';
import { firstName } from './timeline';

interface CacheState {
  byId: Record<UserId, Profile>;
}

const useProfileCache = create<CacheState>()(() => ({ byId: {} }));
const requested = new Set<UserId>();

function fetchProfile(id: UserId): void {
  if (requested.has(id)) return;
  requested.add(id);
  backend
    .getProfile(id)
    .then((profile) => {
      if (profile) useProfileCache.setState((s) => ({ byId: { ...s.byId, [id]: profile } }));
      // Unknown to the server: ask again next session, not on every render.
    })
    .catch(() => {
      // Offline: allow another attempt the next time this id is shown.
      requested.delete(id);
    });
}

export type ProfileMap = Record<UserId, Profile | undefined>;

/** Profiles for the given ids, filling in strangers in the background. */
export function useProfiles(ids: readonly UserId[]): ProfileMap {
  const me = useSession((s) => s.me);
  const friends = useFriends((s) => s.friends);
  const cached = useProfileCache((s) => s.byId);
  const key = ids.join(',');

  const map = useMemo(() => {
    const out: ProfileMap = {};
    for (const id of ids) {
      out[id] = id === me?.id ? me : (friends.find((f) => f.profile.id === id)?.profile ?? cached[id]);
    }
    return out;
    // `key` stands in for `ids`, which callers usually build inline.
  }, [key, me, friends, cached]);

  useEffect(() => {
    for (const id of ids) if (!map[id]) fetchProfile(id);
  }, [key, map]);

  return map;
}

export interface ConvInfo {
  title: string;
  /** DMs only: the other person (or me, in a chat with myself). */
  peerId: UserId | null;
  /** Everyone but me, for avatars and names. */
  others: UserId[];
}

/** Display facts about a conversation that depend on who is looking at it. */
export function convInfo(
  conv: Pick<Conversation, 'kind' | 'name' | 'memberIds'>,
  me: UserId | null,
  profiles: ProfileMap,
  fallback: string,
): ConvInfo {
  const others = conv.memberIds.filter((id) => id !== me);
  if (conv.kind === 'dm') {
    const peerId = others[0] ?? me ?? conv.memberIds[0] ?? null;
    return { title: (peerId && profiles[peerId]?.name) || peerId || fallback, peerId, others };
  }
  const named = conv.name.trim();
  if (named) return { title: named, peerId: null, others };
  const names = others.map((id) => firstName(profiles[id]?.name ?? '')).filter(Boolean);
  return { title: names.length > 0 ? names.join(', ') : fallback, peerId: null, others };
}
