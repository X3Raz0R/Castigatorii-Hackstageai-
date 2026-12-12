import { useEffect, useState } from 'react';
import type { Profile, UserId } from '@shared/contracts';
import { backend } from '@/lib/backend';
import { useFriends } from '@/state/friends';

export interface Peer {
  id: UserId;
  name: string;
  photo: string;
  hue: number;
}

// Callers who are not (yet) in the friend list are looked up once per session.
const looked = new Map<UserId, Profile>();

function hueOf(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
  return h;
}

/** Name of a peer for code outside React (toasts). */
export function peerName(id: UserId, fallback: string): string {
  return useFriends.getState().byId(id)?.profile.name ?? looked.get(id)?.name ?? fallback;
}

/** Who is on the other end: the friend entry if there is one, else a profile lookup, else the id. */
export function usePeer(id: UserId | null | undefined, fallbackName: string): Peer {
  const friend = useFriends((s) => (id ? s.friends.find((f) => f.profile.id === id)?.profile : undefined));
  const [fetched, setFetched] = useState<Profile | undefined>(() => (id ? looked.get(id) : undefined));

  useEffect(() => {
    if (!id || friend) return;
    const known = looked.get(id);
    if (known) {
      setFetched(known);
      return;
    }
    let cancelled = false;
    backend.getProfile(id).then(
      (profile) => {
        if (!profile) return;
        looked.set(id, profile);
        if (!cancelled) setFetched(profile);
      },
      () => undefined, // offline: the id is shown instead
    );
    return () => {
      cancelled = true;
    };
  }, [id, friend]);

  const profile = friend ?? (fetched && fetched.id === id ? fetched : undefined);
  return {
    id: id ?? '',
    name: profile?.name ?? id ?? fallbackName,
    photo: profile?.photo ?? '',
    hue: profile?.hue ?? hueOf(id ?? ''),
  };
}

/** `Date.now()` that re-renders every second while `running`. */
export function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running]);
  return now;
}
