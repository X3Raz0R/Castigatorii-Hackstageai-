/**
 * Every photo and video this phone knows about. Metadata lives in localStorage,
 * blobs in IndexedDB. A shot is saved locally first, always; sharing is an
 * outbox that drains whenever the relay is online.
 */
import { targetKey } from '@shared/v2';
import type { MediaPart, Shot } from '@shared/v2';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { onRelay, remoteMediaUrl, sendRelay, uploadMedia, useRelay } from '@/lib/relay';
import { idbDel, idbGet, idbSet, persisted } from '@/lib/storage';
import { useGuest } from './guest';

interface ShotsState {
  /** Newest first. */
  shots: Shot[];
  /** Ids waiting to be shared with their target. */
  outbox: string[];
  /** Ids whose media is already on the relay (shared or armed for a portal). */
  uploaded: string[];
  /** Stores blobs and metadata. Does not share; call `share`. */
  add(shot: Shot, main: Blob, inset?: Blob): Promise<void>;
  /** Queues for its target (no-op for 'me'). */
  share(shotId: string): void;
  remove(shotId: string): void;
  byId(id: string): Shot | undefined;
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
      add: async (shot, main, inset) => {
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
        });
        void idbDel(blobKey(shotId, 'main'));
        void idbDel(blobKey(shotId, 'inset'));
      },
      byId: (id) => get().shots.find((s) => s.id === id),
    }),
    persisted<ShotsState, Pick<ShotsState, 'shots' | 'outbox'>>('nibi2:shots', (s) => ({
      shots: s.shots.filter((x) => !x.sample),
      outbox: s.outbox,
    })),
  ),
);

/** Makes sure the relay has the bytes. Resolves at once when it already does. */
const uploads = new Map<string, Promise<void>>();

export function ensureUploaded(shot: Shot): Promise<void> {
  if (shot.sampleSrc || useShots.getState().uploaded.includes(shot.id)) return Promise.resolve();
  if (shot.authorId !== useGuest.getState().me.id) return Promise.resolve();
  const running = uploads.get(shot.id);
  if (running) return running;
  const job = (async () => {
    for (const part of shot.double ? (['main', 'inset'] as const) : (['main'] as const)) {
      const blob = await idbGet<Blob>(blobKey(shot.id, part));
      if (!blob) throw new Error(`missing ${part} of ${shot.id}`);
      await uploadMedia(shot.id, part, blob);
    }
    useShots.setState((s) => ({ uploaded: [...s.uploaded, shot.id] }));
  })().finally(() => uploads.delete(shot.id));
  uploads.set(shot.id, job);
  return job;
}

let flushing = false;

export async function flushShots(): Promise<void> {
  if (flushing || useRelay.getState().status !== 'online') return;
  flushing = true;
  try {
    for (const id of [...useShots.getState().outbox]) {
      const shot = useShots.getState().byId(id);
      if (shot) {
        await ensureUploaded(shot);
        if (!sendRelay({ t: 'shot', shot })) break;
      }
      useShots.setState((s) => ({ outbox: s.outbox.filter((x) => x !== id) }));
    }
  } catch (err) {
    console.warn('[nibi] share postponed', err);
  } finally {
    flushing = false;
  }
}

// ── media urls ──

const objectUrls = new Map<string, string>();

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

/**
 * Which album (a `targetKey`) a shot shows in. My own shots are always in 'me'
 * as well as in their target's album.
 */
export function inAlbum(shot: Shot, albumId: string, myId: string): boolean {
  if (albumId === 'me') return shot.authorId === myId;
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
