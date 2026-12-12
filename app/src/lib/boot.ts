/**
 * Start-up wiring: hydrate the session, connect the backend, subscribe the
 * stores to it, start the demo crowd, expose a debug handle.
 *
 *   await boot()   // safe to call more than once; never throws
 */
import type { LinkStatus } from '@shared/contracts';
import { maybeAnchorHackstage, setHackstageAnchor } from '@/data/venues';
import { backend, configureSim, mockBackend, startSim, stopSim } from '@/lib/backend';
import { cloudConfigured, env, rtcConfigured } from '@/lib/env';
import { wireCalls } from '@/state/call';
import { flushOutbox, outboxSnapshot, useChat, wireChat } from '@/state/chat';
import { useFriends, wireFriends } from '@/state/friends';
import { useLink, wireLink } from '@/state/link';
import { useMap } from '@/state/map';
import { usePlayer } from '@/state/player';
import { useSession } from '@/state/session';

/** `window.__nibi` — for demos and debugging from the console. */
export interface NibiDebug {
  backend: typeof backend;
  kind: 'mock' | 'cloud';
  env: { cloud: boolean; rtc: boolean; ns: string | undefined };
  /** Force the link state for a demo: 'online' | 'weak' | 'offline', or null for the real one. */
  setLink(status: LinkStatus | null): void;
  setHackstageAnchor: typeof setHackstageAnchor;
  sim: { start(): void; stop(): void };
  outbox(): ReturnType<typeof outboxSnapshot>;
  stores: {
    session: typeof useSession;
    friends: typeof useFriends;
    link: typeof useLink;
    chat: typeof useChat;
    map: typeof useMap;
    player: typeof usePlayer;
  };
  /** Wipes every local trace of the app (session, mock database, caches) and reloads. */
  reset(): void;
}

declare global {
  interface Window {
    __nibi?: NibiDebug;
  }
}

const CONNECT_TIMEOUT_MS = 4000;

let booted: Promise<void> | null = null;
let connectedAs: string | null | undefined;

function timeout(ms: number): Promise<'timeout'> {
  return new Promise((resolve) => setTimeout(() => resolve('timeout'), ms));
}

/** With the mock backend the crowd is always there; in cloud mode it follows the setting. */
function syncSim(): void {
  const { me, demoCrowd } = useSession.getState();
  if (me && (backend.kind === 'mock' || demoCrowd)) startSim();
  else stopSim();
}

async function connectAs(id: string | null): Promise<void> {
  connectedAs = id;
  const { me, ticket } = useSession.getState();
  // The mock database may never have seen this profile (keys were removed, storage was cleared).
  if (me && mockBackend) mockBackend.adopt(me, ticket);
  try {
    // A slow or dead network must not hold up the first screen.
    const result = await Promise.race([backend.connect(id), timeout(CONNECT_TIMEOUT_MS)]);
    if (result === 'timeout') console.warn('[nibi] backend is still connecting in the background');
  } catch (err) {
    console.warn('[nibi] backend connect failed; continuing offline', err);
  }
  syncSim();
  if (id) {
    void useFriends.getState().load();
    void useChat.getState().load();
  }
}

function exposeDebug(): void {
  if (typeof window === 'undefined') return;
  window.__nibi = {
    backend,
    kind: backend.kind,
    env: { cloud: cloudConfigured, rtc: rtcConfigured, ns: env.VITE_NIBI_NS },
    setLink: (status) => useLink.getState().setOverride(status),
    setHackstageAnchor,
    sim: { start: startSim, stop: stopSim },
    outbox: outboxSnapshot,
    stores: {
      session: useSession,
      friends: useFriends,
      link: useLink,
      chat: useChat,
      map: useMap,
      player: usePlayer,
    },
    reset() {
      try {
        localStorage.clear();
        indexedDB.deleteDatabase('keyval-store');
      } catch {
        // best effort
      }
      location.reload();
    },
  };
}

async function run(): Promise<void> {
  try {
    exposeDebug();

    if (!useSession.persist.hasHydrated()) await useSession.persist.rehydrate();

    configureSim({
      venueId: () => useMap.getState().venueId,
      lang: () => useSession.getState().lang,
    });

    // Subscribe before connecting so nothing emitted during connect is missed.
    wireLink();
    wireFriends();
    wireChat();
    wireCalls();

    // The first GPS fix pins the hackstage venue to wherever the phone is.
    useFriends.subscribe((state, prev) => {
      if (state.myFix && state.myFix !== prev.myFix) {
        maybeAnchorHackstage([state.myFix.lng, state.myFix.lat]);
      }
    });

    // Sign-in, sign-out and the demo-crowd switch.
    useSession.subscribe((state, prev) => {
      const id = state.me?.id ?? null;
      if (id !== (prev.me?.id ?? null) && id !== connectedAs) {
        useFriends.getState().reset();
        useChat.getState().reset();
        void connectAs(id);
      } else if (state.demoCrowd !== prev.demoCrowd) {
        syncSim();
        void useChat.getState().load();
      }
    });

    await connectAs(useSession.getState().me?.id ?? null);
    void flushOutbox();
  } catch (err) {
    console.error('[nibi] boot failed; the app continues with whatever is available', err);
  }
}

export function boot(): Promise<void> {
  booted ??= run();
  return booted;
}
