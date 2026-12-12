/**
 * The Supabase client, with every request counted towards `usage()` and its
 * outcome reported to the link watcher, plus the one place where Supabase
 * errors become `NibiError`s.
 *
 * DEMO SHORTCUT: no Supabase Auth. The client uses the public anon key and the
 * tables have open policies (see supabase/schema.sql).
 */
import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { NibiError } from '@shared/contracts';
import type { NibiEnv, UserId } from '@shared/contracts';
import { backoffMs } from './link';
import type { LinkWatch } from './link';
import type { Meter } from './meter';
import type { Realtime } from './mqtt';

export type { SupabaseClient };

/** What every cloud module gets. */
export interface CloudCtx {
  env: NibiEnv;
  sb: SupabaseClient;
  rt: Realtime;
  link: LinkWatch;
  meter: Meter;
  me(): UserId | null;
  /** Throws when nobody is signed in. */
  requireMe(): UserId;
  /** Throws NibiError('offline') when the device has no network at all. */
  requireOnline(): void;
}

// ───────────────────────────── byte counting ─────────────────────────

const utf8 = new TextEncoder();

function bodyBytes(body: BodyInit | null | undefined): number {
  if (body === null || body === undefined) return 0;
  if (typeof body === 'string') return utf8.encode(body).length;
  if (body instanceof Blob) return body.size;
  if (body instanceof ArrayBuffer) return body.byteLength;
  if (ArrayBuffer.isView(body)) return body.byteLength;
  if (body instanceof URLSearchParams) return body.toString().length;
  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    let total = 0;
    for (const [key, value] of body.entries()) {
      // ~140 bytes of multipart boundary and headers per part
      total += 140 + key.length + (typeof value === 'string' ? utf8.encode(value).length : value.size);
    }
    return total;
  }
  return 0;
}

function headerBytes(headers: Headers): number {
  let total = 0;
  headers.forEach((value, key) => {
    total += key.length + value.length + 4;
  });
  return total;
}

/** Request line + headers + body. Headers the browser adds itself are not visible here. */
export function requestBytes(input: RequestInfo | URL, init?: RequestInit): number {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  let headers: Headers;
  try {
    headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  } catch {
    headers = new Headers();
  }
  return 16 + url.length + headerBytes(headers) + bodyBytes(init?.body);
}

function countResponse(res: Response, meter: Meter): void {
  const head = 16 + headerBytes(res.headers);
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > 0) {
    meter.count(0, head + declared);
    return;
  }
  meter.count(0, head);
  // No visible length (chunked, or hidden by CORS): measure small JSON bodies off the hot path.
  const type = res.headers.get('content-type') ?? '';
  if (res.body && /json|text/.test(type)) {
    res
      .clone()
      .arrayBuffer()
      .then((buf) => meter.count(0, buf.byteLength))
      .catch(() => {});
  }
}

export function countingFetch(meter: Meter, link: Pick<LinkWatch, 'http'>): typeof fetch {
  return async (input, init) => {
    const up = requestBytes(input, init);
    try {
      const res = await fetch(input, init);
      meter.count(up, 0);
      countResponse(res, meter);
      // Any HTTP status means the network path works.
      link.http(true);
      return res;
    } catch (err) {
      link.http(false);
      throw err;
    }
  };
}

/** Counts Supabase Realtime frames; the socket is otherwise invisible to the app. */
function countingWebSocket(meter: Meter): typeof WebSocket | undefined {
  if (typeof WebSocket === 'undefined') return undefined;
  const frameBytes = (data: unknown): number => {
    if (typeof data === 'string') return utf8.encode(data).length;
    if (data instanceof Blob) return data.size;
    if (data instanceof ArrayBuffer || ArrayBuffer.isView(data)) return data.byteLength;
    return 0;
  };
  return class CountingWebSocket extends WebSocket {
    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols);
      this.addEventListener('message', (event) => meter.count(0, frameBytes(event.data)));
    }
    override send(data: Parameters<WebSocket['send']>[0]): void {
      meter.count(frameBytes(data), 0);
      super.send(data);
    }
  };
}

// ─────────────────────────────── client ──────────────────────────────

export function createSupabase(env: NibiEnv, meter: Meter, link: Pick<LinkWatch, 'http'>): SupabaseClient {
  if (!env.VITE_SUPABASE_URL || !env.VITE_SUPABASE_ANON_KEY) {
    throw new NibiError('not_configured', 'Supabase keys are missing from .env.local');
  }
  const transport = countingWebSocket(meter);
  return createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, {
    // No Supabase Auth in the demo: nothing to persist, refresh or detect.
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: countingFetch(meter, link) },
    // A request that hangs on one bar of signal should fail and be retried by the outbox.
    db: { timeout: 15_000 },
    realtime: {
      params: { eventsPerSecond: 5 },
      // Jittered exponential backoff, so a crowd that lost the same cell does not rejoin in lockstep.
      reconnectAfterMs: (tries: number) => backoffMs(Math.max(0, tries - 1)),
      ...(transport ? { transport } : {}),
    },
  });
}

// ─────────────────────────────── errors ──────────────────────────────

interface ErrorLike {
  message?: string;
  code?: string | number;
  details?: string | null;
  status?: number;
  statusCode?: string | number;
  name?: string;
}

const NETWORK = /failed to fetch|fetch failed|networkerror|network request failed|load failed|aborted|abort|timed? ?out/i;

/** Postgres / PostgREST / storage / fetch error → NibiError. `fkMeans` says what a missing foreign key is. */
export function toNibiError(
  err: unknown,
  fkMeans: 'user_not_found' | 'unknown' = 'unknown',
): NibiError {
  if (err instanceof NibiError) return err;
  const e = (typeof err === 'object' && err !== null ? err : { message: String(err) }) as ErrorLike;
  const message = e.message ?? '';
  const code = e.code === undefined || e.code === null ? '' : String(e.code);

  // Raised by name in supabase/schema.sql.
  if (/ticket_invalid/.test(message)) return new NibiError('ticket_invalid');
  if (/ticket_used/.test(message)) return new NibiError('ticket_used');
  if (/user_not_found/.test(message)) return new NibiError('user_not_found');

  if (code === '23503') return new NibiError(fkMeans, message);
  // Undefined table / function, or PostgREST not finding them in its schema cache.
  if (code === '42P01' || code === '42883' || code === 'PGRST202' || code === 'PGRST205') {
    return new NibiError('not_configured', 'The Supabase schema is missing: run supabase/schema.sql');
  }
  // supabase-js reports a failed fetch as an error with an empty code.
  if (code === '' && (NETWORK.test(message) || e.name === 'AbortError' || e.name === 'TypeError')) {
    return new NibiError('offline', message);
  }
  return new NibiError('unknown', message || 'Supabase request failed');
}

interface Result<T> {
  data: T | null;
  error: unknown;
}

/** Awaits a Supabase query; returns its data (null when there is none) or throws a NibiError. */
export async function maybe<T>(
  query: PromiseLike<Result<T>>,
  fkMeans?: 'user_not_found' | 'unknown',
): Promise<T | null> {
  let res: Result<T>;
  try {
    res = await query;
  } catch (err) {
    throw toNibiError(err, fkMeans);
  }
  if (res.error) throw toNibiError(res.error, fkMeans);
  return res.data;
}

/** Like `maybe`, for queries that must return something. */
export async function must<T>(
  query: PromiseLike<Result<T>>,
  fkMeans?: 'user_not_found' | 'unknown',
): Promise<T> {
  const data = await maybe(query, fkMeans);
  if (data === null) throw new NibiError('unknown', 'Supabase returned no data');
  return data;
}

/** Postgres unique violation: the row already exists. */
export function isDuplicate(err: unknown): boolean {
  return typeof err === 'object' && err !== null && String((err as ErrorLike).code) === '23505';
}
