/**
 * Every photo and video this phone knows about. Metadata lives in localStorage,
 * blobs in IndexedDB. A shot is saved locally first, always; sharing is an
 * outbox that drains whenever the relay is online.
 */
import { targetKey } from '@shared/v2';
import type { MediaPart, Shot, Target } from '@shared/v2';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { uuid } from '@/lib/ids';
import { onRelay, remoteMediaUrl, sendConfirmed, uploadMedia, useRelay } from '@/lib/relay';
import { idbDel, idbGet, idbMustGet, idbSet, persisted } from '@/lib/storage';
import { useGuest } from './guest';

interface ShotsState {
  /** Newest first. */
  shots: Shot[];
  /** Ids waiting to be shared with their target. */
  outbox: string[];
  /** Ids whose media is already on the relay (shared or armed for a portal). */
  uploaded: string[];
  /** Ids of my "Doar eu" shots already swiped in "Nevăzute" (sent or kept). */
  sorted: string[];
  /** Stores blobs and metadata. Does not share; call `share`. */
  add(shot: Shot, main: Blob, inset?: Blob): Promise<void>;
  /** Queues for its target (no-op for 'me'). */
  share(shotId: string): void;
  remove(shotId: string): void;
  byId(id: string): Shot | undefined;
  /** Swiped right: stays in my gallery and leaves "Nevăzute". */
  keep(shotId: string): void;
  /** A kept photo goes to these too: one copy per target, shared through the outbox. Rejects when its file is gone. */
  sendTo(shotId: string, targets: Target[]): Promise<void>;
}

const blobKey = (id: string, part: MediaPart): string => `nibi2:media:${id}:${part}`;

/** Drop the oldest metadata so localStorage never fills during a 24 h demo. */
const MAX_SHOTS = 400;

const insert = (shots: Shot[], shot: Shot): Shot[] =>
  [shot, ...shots.filter((s) => s.id !== shot.id)].sort((a, b) => b.takenAt - a.takenAt).slice(0, MAX_SHOTS);

export const useShots = create<ShotsState>()(
  persist(
    (set, get) => ({
      shots: [],
      outbox: [],
      uploaded: [],
      sorted: [],
      add: async (shot, main, inset) => {
        // On screen at once: the review must not wait for IndexedDB.
        objectUrls.set(blobKey(shot.id, 'main'), URL.createObjectURL(main));
        if (inset) objectUrls.set(blobKey(shot.id, 'inset'), URL.createObjectURL(inset));
        await idbSet(blobKey(shot.id, 'main'), main);
        if (inset) await idbSet(blobKey(shot.id, 'inset'), inset);
        set({ shots: insert(get().shots, shot) });
      },
      share: (shotId) => {
        const shot = get().byId(shotId);
        if (!shot || shot.target.kind === 'me' || get().outbox.includes(shotId)) return;
        set({ outbox: [...get().outbox, shotId] });
        void flushShots();
      },
      remove: (shotId) => {
        set({
          shots: get().shots.filter((s) => s.id !== shotId),
          outbox: get().outbox.filter((id) => id !== shotId),
          sorted: get().sorted.filter((id) => id !== shotId),
        });
        for (const part of ['main', 'inset'] as const) {
          const key = blobKey(shotId, part);
          void idbDel(key);
          const url = objectUrls.get(key);
          // After the closing animation: the photo may still be on screen.
          if (url) setTimeout(() => URL.revokeObjectURL(url), 2000);
          objectUrls.delete(key);
        }
      },
      byId: (id) => get().shots.find((s) => s.id === id),
      keep: (shotId) => {
        if (!get().sorted.includes(shotId)) set({ sorted: [...get().sorted, shotId] });
      },
      sendTo: async (shotId, targets) => {
        const shot = get().byId(shotId);
        if (!shot) throw new MissingMedia(`no shot ${shotId}`);
        // Not idbGet: a storage hiccup must not read as "the file is gone".
        const main = await idbMustGet<Blob>(blobKey(shotId, 'main'));
        if (!main) throw new MissingMedia(`missing main of ${shotId}`);
        const inset = shot.double ? await idbGet<Blob>(blobKey(shotId, 'inset')) : undefined;
        // Sorted first: leaving and reopening the folder mid-send must not offer it again and send it twice.
        get().keep(shotId);
        for (const target of targets) {
          // Own id: the relay and other phones key shots by id, and the original stays "Doar eu".
          const copy: Shot = { ...shot, id: uuid(), target, copyOf: shot.id };
          await get().add(copy, main, inset ?? undefined);
          get().share(copy.id);
        }
      },
    }),
    persisted<ShotsState, Pick<ShotsState, 'shots' | 'outbox' | 'sorted'>>('nibi2:shots', (s) => ({
      shots: s.shots.filter((x) => !x.sample),
      outbox: s.outbox,
      sorted: s.sorted,
    })),
  ),
);

/** The phone no longer has the file; trying again cannot help. */
export class MissingMedia extends Error {}

const UPLOAD_MS = 45_000;
const RETRY_MS = 3000;

/** A phone that left the Wi-Fi can leave a request hanging for minutes. */
function inTime<T>(job: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, no) => {
    timer = setTimeout(() => no(new Error('upload too slow')), UPLOAD_MS);
  });
  return Promise.race([job, late]).finally(() => clearTimeout(timer));
}

/** Makes sure the relay has the bytes. Resolves at once when it already does. */
const uploads = new Map<string, Promise<void>>();

export function ensureUploaded(shot: Shot): Promise<void> {
  if (shot.sampleSrc || useShots.getState().uploaded.includes(shot.id)) return Promise.resolve();
  if (shot.authorId !== useGuest.getState().me.id) return Promise.resolve();
  const running = uploads.get(shot.id);
  if (running) return running;
  const job = (async () => {
    for (const part of shot.double ? (['main', 'inset'] as const) : (['main'] as const)) {
      const blob = await idbMustGet<Blob>(blobKey(shot.id, part));
      if (!blob) throw new MissingMedia(`missing ${part} of ${shot.id}`);
      await inTime(uploadMedia(shot.id, part, blob));
    }
    useShots.setState((s) => ({ uploaded: [...s.uploaded, shot.id] }));
  })().finally(() => uploads.delete(shot.id));
  uploads.set(shot.id, job);
  return job;
}

let flushing = false;

/** Sends everything that waits, including what is added meanwhile. One bad item never holds up the rest. */
export async function flushShots(): Promise<void> {
  if (flushing) return;
  flushing = true;
  const postponed = new Set<string>();
  const online = () => useRelay.getState().status === 'online';
  while (online()) {
    const id = useShots.getState().outbox.find((x) => !postponed.has(x));
    if (!id) break;
    const shot = useShots.getState().byId(id);
    try {
      if (shot) {
        await ensureUploaded(shot);
        // A repeat is harmless: the relay and the phones key shots by id.
        await sendConfirmed({ t: 'shot', shot });
      }
    } catch (err) {
      console.warn('[nibi] share postponed', err);
      if (!(err instanceof MissingMedia)) {
        postponed.add(id);
        continue;
      }
    }
    useShots.setState((s) => ({ outbox: s.outbox.filter((x) => x !== id) }));
  }
  flushing = false;
  // Offline needs no timer: the next welcome starts this again.
  if (postponed.size && online()) setTimeout(() => void flushShots(), RETRY_MS);
}

// ── media urls ──

const objectUrls = new Map<string, string>();

/** The url when it is already known, so a photo seen before never flashes empty. */
export function cachedMediaUrl(shot: Shot, part: MediaPart = 'main'): string | null {
  if (shot.sampleSrc) return part === 'main' ? shot.sampleSrc : null;
  return objectUrls.get(blobKey(shot.id, part)) ?? null;
}

/** Local blob first, then the relay. Object urls are cached for the page's life. */
export async function mediaUrl(shot: Shot, part: MediaPart = 'main'): Promise<string | null> {
  if (shot.sampleSrc) return part === 'main' ? shot.sampleSrc : null;
  const key = blobKey(shot.id, part);
  const cached = objectUrls.get(key);
  if (cached) return cached;
  const blob = await idbGet<Blob>(key);
  if (blob) {
    const url = URL.createObjectURL(blob);
    objectUrls.set(key, url);
    return url;
  }
  return remoteMediaUrl(shot.id, part);
}

/** In "Nevăzute": mine, "Doar eu", and not yet swiped. */
export function isUnseen(shot: Shot, myId: string, sorted: readonly string[]): boolean {
  return shot.authorId === myId && shot.target.kind === 'me' && !shot.copyOf && !shot.sample && !sorted.includes(shot.id);
}

/**
 * Which album (a `targetKey`) a shot shows in. My own shots are always in 'me'
 * as well as in their target's album; a copy sent from "Nevăzute" only in its target's.
 */
export function inAlbum(shot: Shot, albumId: string, myId: string): boolean {
  if (albumId === 'me') return shot.authorId === myId && !shot.copyOf;
  if (albumId.startsWith('person:')) {
    const other = albumId.slice('person:'.length);
    return (
      shot.target.kind === 'person' &&
      ((shot.authorId === myId && shot.target.id === other) || (shot.authorId === other && shot.target.id === myId))
    );
  }
  return targetKey(shot.target) === albumId;
}

onRelay((msg) => {
  if (msg.t === 'welcome') {
    // The relay may have restarted with an empty disk: upload again when needed.
    useShots.setState({ uploaded: [] });
    useShots.setState((s) => ({ shots: msg.shots.reduce(insert, s.shots) }));
    void flushShots();
  } else if (msg.t === 'shot') {
    useShots.setState((s) => ({ shots: insert(s.shots, msg.shot) }));
  }
});
