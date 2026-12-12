/** Guest identity: an anonymous id made on first launch, plus a name typed the first time they share. */
import type { Guest } from '@shared/v2';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { uuid } from '@/lib/ids';
import { persisted, readJson, writeJson } from '@/lib/storage';

interface GuestState {
  me: Guest;
  setName(name: string): void;
}

export const useGuest = create<GuestState>()(
  persist(
    (set, get) => ({
      me: { id: uuid(), name: '', hue: Math.floor(Math.random() * 360) },
      setName: (name) => set({ me: { ...get().me, name: name.trim().slice(0, 24) } }),
    }),
    persisted<GuestState, Pick<GuestState, 'me'>>('nibi2:guest', (s) => ({ me: s.me })),
  ),
);

/** This phone's secret: the relay gives my albums only to whoever knows it. Never shown, never shared. */
export const guestKey: string = readJson<string | null>('nibi2:key', null) ?? uuid();
writeJson('nibi2:key', guestKey);

// `persist` writes only on change; keep the first generated id too.
useGuest.setState({ me: useGuest.getState().me });
