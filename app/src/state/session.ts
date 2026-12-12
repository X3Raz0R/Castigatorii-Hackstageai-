import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Profile, Ticket } from '@shared/contracts';
import { persisted } from '@/lib/storage';

export type Lang = 'en' | 'ro';

export interface SessionState {
  me: Profile | null;
  ticket: Ticket | null;
  lang: Lang;
  /** Stop sharing my location with friends. */
  invisible: boolean;
  /** Show the simulated friends (always on with the mock backend). */
  demoCrowd: boolean;
  signIn(profile: Profile, ticket: Ticket): void;
  signOut(): void;
  /** After `backend.updateProfile`, keep the local copy in step. */
  setMe(profile: Profile): void;
  setLang(lang: Lang): void;
  setInvisible(invisible: boolean): void;
  setDemoCrowd(demoCrowd: boolean): void;
}

type Persisted = Pick<SessionState, 'me' | 'ticket' | 'lang' | 'invisible' | 'demoCrowd'>;

function defaultLang(): Lang {
  const language = typeof navigator !== 'undefined' ? navigator.language : '';
  return typeof language === 'string' && language.toLowerCase().startsWith('ro') ? 'ro' : 'en';
}

/**
 * Who is signed in and their preferences. Persisted in localStorage, so it is
 * already hydrated on the first render. Reconnecting the backend on sign-in /
 * sign-out is done by `lib/boot.ts`, which watches `me`.
 */
export const useSession = create<SessionState>()(
  persist(
    (set) => ({
      me: null,
      ticket: null,
      lang: defaultLang(),
      invisible: false,
      demoCrowd: true,
      signIn: (profile, ticket) => set({ me: profile, ticket: { ...ticket, ownerId: profile.id } }),
      signOut: () => set({ me: null, ticket: null }),
      setMe: (profile) => set({ me: profile }),
      setLang: (lang) => set({ lang }),
      setInvisible: (invisible) => set({ invisible }),
      setDemoCrowd: (demoCrowd) => set({ demoCrowd }),
    }),
    persisted<SessionState, Persisted>('nibi:session', (s) => ({
      me: s.me,
      ticket: s.ticket,
      lang: s.lang,
      invisible: s.invisible,
      demoCrowd: s.demoCrowd,
    })),
  ),
);
