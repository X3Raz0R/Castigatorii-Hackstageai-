/**
 * Local persistence that never throws: localStorage for small synchronous
 * state, IndexedDB (idb-keyval) for anything large or binary. Both fall back to
 * memory when the browser refuses (private mode, quota, tests in Node).
 */
import { del as idbDelete, get as idbRead, set as idbWrite } from 'idb-keyval';
import type { PersistOptions, PersistStorage, StorageValue } from 'zustand/middleware';

/** The subset of `Storage` we rely on. */
export interface KV {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export function memoryKV(): KV {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}

let cachedLocal: KV | null = null;

/**
 * `localStorage` when it works, otherwise a per-page memory store.
 * `setItem` may still throw on quota; use `writeJson` when that matters.
 */
export function safeLocalStorage(): KV {
  if (cachedLocal) return cachedLocal;
  try {
    const ls = globalThis.localStorage;
    const probe = '__nibi_probe__';
    ls.setItem(probe, '1');
    ls.removeItem(probe);
    cachedLocal = ls;
  } catch {
    cachedLocal = memoryKV();
  }
  return cachedLocal;
}

export function readJson<T>(key: string, fallback: T, kv: KV = safeLocalStorage()): T {
  try {
    const text = kv.getItem(key);
    return text === null ? fallback : (JSON.parse(text) as T);
  } catch {
    return fallback;
  }
}

/** Returns false when the value could not be stored (quota, serialisation). */
export function writeJson(key: string, value: unknown, kv: KV = safeLocalStorage()): boolean {
  try {
    kv.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeKey(key: string, kv: KV = safeLocalStorage()): void {
  try {
    kv.removeItem(key);
  } catch {
    // nothing to clean up
  }
}

// ───────────────────────────── IndexedDB ─────────────────────────────

const idbFallback = new Map<string, unknown>();
let idbBroken = typeof indexedDB === 'undefined';

/** Reads a structured-cloneable value (Blobs included). Never throws. */
export async function idbGet<T>(key: string): Promise<T | undefined> {
  if (!idbBroken) {
    try {
      return await idbRead<T>(key);
    } catch {
      idbBroken = true;
    }
  }
  return idbFallback.get(key) as T | undefined;
}

export async function idbSet(key: string, value: unknown): Promise<void> {
  if (!idbBroken) {
    try {
      await idbWrite(key, value);
      return;
    } catch {
      idbBroken = true;
    }
  }
  idbFallback.set(key, value);
}

export async function idbDel(key: string): Promise<void> {
  idbFallback.delete(key);
  if (idbBroken) return;
  try {
    await idbDelete(key);
  } catch {
    idbBroken = true;
  }
}

// ───────────────────────── zustand persistence ───────────────────────

/** JSON-in-localStorage storage for zustand `persist` that swallows quota errors. */
export function jsonStorage<S>(kv: KV = safeLocalStorage()): PersistStorage<S> {
  return {
    getItem: (name) => readJson<StorageValue<S> | null>(name, null, kv),
    setItem: (name, value) => {
      writeJson(name, value, kv);
    },
    removeItem: (name) => removeKey(name, kv),
  };
}

/**
 * Options for `persist(...)`: synchronous hydration from localStorage, so the
 * first render already has the saved state.
 *
 *   create<State>()(persist(creator, persisted('nibi:session', (s) => ({ me: s.me }))))
 */
export function persisted<S, P>(
  name: string,
  partialize: (state: S) => P,
  version = 1,
): PersistOptions<S, P> {
  return { name, version, partialize, storage: jsonStorage<P>() };
}
