import { create } from 'zustand';
import type { Friend, FriendVia, LocationFix, Unsub, UserId } from '@shared/contracts';
import { setFriendResolver } from '@/data';
import { backend } from '@/lib/backend';
import { idbGet, idbSet } from '@/lib/storage';
import { useSession } from './session';

export interface FriendsState {
  friends: Friend[];
  /** Latest known position of each accepted friend. */
  fixes: Record<UserId, LocationFix>;
  /** My own latest GPS fix (set by the location feature; publishing is its job too). */
  myFix: LocationFix | null;
  loading: boolean;
  error: string | null;
  setMyFix(fix: LocationFix | null): void;
  accepted(): Friend[];
  byId(id: UserId): Friend | undefined;
  /** Fetches the list; shows the cached one first so the map is never empty offline. */
  load(): Promise<void>;
  request(other: UserId, via: FriendVia): Promise<Friend>;
  respond(other: UserId, accept: boolean): Promise<void>;
  remove(other: UserId): Promise<void>;
  reset(): void;
}

interface Cache {
  me: UserId;
  friends: Friend[];
  fixes: Record<UserId, LocationFix>;
}

const CACHE_KEY = 'nibi:cache:friends';

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Drops positions of people who are no longer accepted friends. */
function pruneFixes(friends: Friend[], fixes: Record<UserId, LocationFix>): Record<UserId, LocationFix> {
  const keep = new Set(friends.filter((f) => f.status === 'accepted').map((f) => f.profile.id));
  const out: Record<UserId, LocationFix> = {};
  for (const [id, fix] of Object.entries(fixes)) if (keep.has(id)) out[id] = fix;
  return out;
}

let cacheTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleCacheWrite(): void {
  if (cacheTimer) return;
  cacheTimer = setTimeout(() => {
    cacheTimer = null;
    const me = useSession.getState().me?.id;
    if (!me) return;
    const { friends, fixes } = useFriends.getState();
    void idbSet(CACHE_KEY, { me, friends, fixes } satisfies Cache);
  }, 2000);
}

export const useFriends = create<FriendsState>()((set, get) => ({
  friends: [],
  fixes: {},
  myFix: null,
  loading: false,
  error: null,

  setMyFix: (fix) => set({ myFix: fix }),
  accepted: () => get().friends.filter((f) => f.status === 'accepted'),
  byId: (id) => get().friends.find((f) => f.profile.id === id),

  async load() {
    const me = useSession.getState().me?.id;
    if (!me) {
      set({ friends: [], fixes: {}, loading: false, error: null });
      return;
    }
    set({ loading: true, error: null });
    if (get().friends.length === 0) {
      const cached = await idbGet<Cache>(CACHE_KEY);
      if (cached && cached.me === me && get().friends.length === 0) {
        set({ friends: cached.friends, fixes: { ...cached.fixes, ...get().fixes } });
      }
    }
    try {
      const friends = await backend.listFriends();
      set((s) => ({ friends, fixes: pruneFixes(friends, s.fixes), loading: false }));
      scheduleCacheWrite();
    } catch (err) {
      set({ loading: false, error: errorText(err) });
    }
  },

  async request(other, via) {
    const friend = await backend.requestFriend(other, via);
    // The backend also emits onFriends; this just makes the result immediate.
    set((s) => ({
      friends: [friend, ...s.friends.filter((f) => f.profile.id !== friend.profile.id)],
    }));
    return friend;
  },

  async respond(other, accept) {
    await backend.respondFriend(other, accept);
    await get().load();
  },

  async remove(other) {
    await backend.removeFriend(other);
    set((s) => {
      const friends = s.friends.filter((f) => f.profile.id !== other);
      return { friends, fixes: pruneFixes(friends, s.fixes) };
    });
    scheduleCacheWrite();
  },

  reset: () => set({ friends: [], fixes: {}, loading: false, error: null }),
}));

// Lets `resolvePoi({ kind: 'friend' })` in @/data find a moving friend.
setFriendResolver((id) => {
  const state = useFriends.getState();
  const fix = state.fixes[id];
  if (!fix) return null;
  return { position: [fix.lng, fix.lat], label: state.byId(id)?.profile.name ?? id };
});

/** Subscribes the store to backend events. Called once from boot. */
export function wireFriends(): Unsub {
  const offFriends = backend.onFriends((friends) => {
    useFriends.setState((s) => ({ friends, fixes: pruneFixes(friends, s.fixes) }));
    scheduleCacheWrite();
  });
  const offLocation = backend.onLocation((fix) => {
    const current = useFriends.getState().fixes[fix.userId];
    // Retained and replayed packets can arrive out of order.
    if (current && current.ts > fix.ts) return;
    useFriends.setState((s) => ({ fixes: { ...s.fixes, [fix.userId]: fix } }));
    scheduleCacheWrite();
  });
  return () => {
    offFriends();
    offLocation();
  };
}
