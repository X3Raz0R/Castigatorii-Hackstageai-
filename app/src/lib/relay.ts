/**
 * The only door to the network in v2: one WebSocket and one media endpoint on
 * the relay that runs on the portal laptop. Everything works without it; shots
 * wait in the local store until it is back.
 *
 * The laptop is reachable at more than one address (USB, hotspot, house Wi-Fi).
 * The phone remembers the few it knows and uses whichever answers, again after
 * every disconnect, so nobody has to think about it.
 */
import { RELAY_PORT, mediaPath } from '@shared/v2';
import type { ClientMsg, MediaPart, ServerMsg } from '@shared/v2';
import { create } from 'zustand';
import { isNative } from '@/lib/platform';
import { readJson, writeJson } from '@/lib/storage';
import { guestKey, useGuest } from '@/state/guest';

export type RelayStatus = 'off' | 'connecting' | 'online';

interface RelayState {
  /** Base url in use, or the last one tried, such as `http://172.20.10.2:5180`. */
  url: string;
  status: RelayStatus;
  /** Gate ids that have a live portal. */
  portals: string[];
  /** The same laptop as other phones can reach it, best first. Empty until it answered. */
  lan: string[];
  /** A scanned or typed address: tried first from now on. */
  setUrl(url: string): void;
}

const KEY = 'nibi2:relay';
const MAX_KNOWN = 5;
const RETRY_MS = [300, 700, 1500, 3000];
/** The last address that worked answers alone for this long before the others are asked too. */
const HEAD_START_MS = 400;
const PROBE_MS = 2500;
const CONNECT_MS = 4000;
const SILENCE_MS = 9000;
const CONFIRM_MS = 4000;

/** `adb reverse tcp:5180 tcp:5180` makes this work on a USB phone as well. */
const HOME =
  (import.meta.env.VITE_RELAY_URL as string | undefined) || `http://${isNative ? 'localhost' : (globalThis.location?.hostname ?? 'localhost')}:${RELAY_PORT}`;

export function normaliseRelayUrl(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(text) ? text : `http://${text}`);
    if (!u.port && u.protocol === 'http:') u.port = String(RELAY_PORT);
    return u.origin;
  } catch {
    return null;
  }
}

/**
 * Portals used to have their own ports (golf on 5181, the mirror on 5184) and codes printed
 * then still carry them. It is all one relay now, so those addresses mean the relay's port:
 * scanning an old code must not open a second connection.
 */
const OLD_PORTAL_PORTS = ['5181', '5184'];

function mainPort(url: string): string {
  const u = new URL(url);
  if (OLD_PORTAL_PORTS.includes(u.port)) u.port = String(RELAY_PORT);
  return u.origin;
}

// ── known addresses ──

/** Last one that worked (or was scanned) first. Older versions stored a single string. */
let known: string[] = [readJson<unknown>(KEY, null)].flat().filter((x): x is string => typeof x === 'string');

const candidates = (): string[] => [...new Set([...known, HOME])];

function remember(...first: string[]): void {
  const next = [...new Set([...first, ...known])].slice(0, MAX_KNOWN);
  if (next.join() === known.join()) return;
  known = next;
  writeJson(KEY, known);
}

async function probe(url: string): Promise<string> {
  const res = await fetch(`${url}/health`, { cache: 'no-store', signal: AbortSignal.timeout(PROBE_MS) });
  const body = (await res.json()) as { ok?: boolean };
  if (!res.ok || body.ok !== true) throw new Error(`not a relay: ${url}`);
  return url;
}

/** First address that answers. Rejects when none does. */
function findRelay([first, ...others]: string[]): Promise<string> {
  const lead = probe(first);
  const rest = new Promise<void>((go) => {
    setTimeout(go, HEAD_START_MS);
    lead.catch(() => go());
  }).then(() => Promise.any(others.map(probe)));
  return Promise.any([lead, rest]);
}

/** Asks the relay how other phones reach it, for invites and for the day the cable is pulled out. */
export async function learnLan(): Promise<void> {
  const { url, status } = useRelay.getState();
  if (status !== 'online') return;
  try {
    const res = await fetch(`${url}/info`, { cache: 'no-store', signal: AbortSignal.timeout(PROBE_MS) });
    const lan = ((await res.json()) as { urls?: string[] }).urls ?? [];
    if (useRelay.getState().url !== url) return;
    useRelay.setState({ lan });
    remember(url, ...lan.slice(0, 2));
  } catch {
    // Asked again at the next connection.
  }
}

export const useRelay = create<RelayState>()((_set, get) => ({
  url: candidates()[0],
  status: 'off',
  portals: [],
  lan: [],
  setUrl: (scanned) => {
    const url = mainPort(scanned);
    const s = get();
    // Already talking to that laptop, maybe over the cable: keep what works.
    if (s.status === 'online' && (url === s.url || s.lan.includes(url))) return;
    remember(url);
    connectRelay();
  },
}));

// ── connection ──

type Handler = (msg: ServerMsg) => void;
const handlers = new Set<Handler>();

let socket: WebSocket | null = null;
/** Only the newest attempt may open a socket. */
let round = 0;
let retry: ReturnType<typeof setTimeout> | undefined;
let attempt = 0;
let beat: ReturnType<typeof setInterval> | undefined;
let lastHeard = 0;
let uploads = new AbortController();

export function onRelay(handler: Handler): () => void {
  handlers.add(handler);
  return () => handlers.delete(handler);
}

/** False when the relay is not connected; the caller decides what to keep for later. */
export function sendRelay(msg: ClientMsg): boolean {
  if (socket?.readyState !== WebSocket.OPEN) return false;
  socket.send(JSON.stringify(msg));
  return true;
}

/**
 * Resolves once the relay has really handled `msg`. A dead socket can look open
 * for seconds; the relay answers in order, so the pong after `msg` is the proof.
 */
export function sendConfirmed(msg: ClientMsg): Promise<void> {
  return new Promise((resolve, reject) => {
    const at = Date.now() + Math.random();
    const end = (problem?: string): void => {
      clearTimeout(timer);
      off();
      if (problem) reject(new Error(problem));
      else resolve();
    };
    const timer = setTimeout(() => end('relay did not confirm'), CONFIRM_MS);
    const off = onRelay((m) => {
      if (m.t === 'pong' && m.at === at) end();
      else if (m.t === 'welcome') end('relay reconnected');
    });
    if (!sendRelay(msg) || !sendRelay({ t: 'ping', at })) end('relay closed');
  });
}

function scheduleRetry(): void {
  clearTimeout(retry);
  retry = setTimeout(connectRelay, RETRY_MS[Math.min(attempt++, RETRY_MS.length - 1)]);
}

/** (Re)connects to whichever known address answers. Safe to call at any time. */
export function connectRelay(): void {
  const mine = ++round;
  clearTimeout(retry);
  clearInterval(beat);
  // A request on the old network can hang for minutes; whoever needs it starts again after `welcome`.
  uploads.abort();
  uploads = new AbortController();
  const old = socket;
  socket = null;
  old?.close();
  useRelay.setState({ status: 'connecting' });
  findRelay(candidates()).then(
    (url) => {
      if (mine === round) openSocket(url);
    },
    () => {
      if (mine !== round) return;
      useRelay.setState({ status: 'off', portals: [] });
      scheduleRetry();
    },
  );
}

function openSocket(url: string): void {
  if (url !== useRelay.getState().url) useRelay.setState({ url, lan: [] });
  const ws = new WebSocket(`${url.replace(/^http/, 'ws')}/ws`);
  socket = ws;
  retry = setTimeout(() => {
    if (socket === ws && useRelay.getState().status !== 'online') connectRelay();
  }, CONNECT_MS);
  ws.onopen = () => {
    if (socket !== ws) return;
    lastHeard = Date.now();
    sendRelay({ t: 'hello', role: 'phone', guest: useGuest.getState().me, key: guestKey });
    beat = setInterval(() => {
      // A phone that changed Wi-Fi keeps a dead socket "open" for minutes.
      if (Date.now() - lastHeard > SILENCE_MS) connectRelay();
      else sendRelay({ t: 'ping', at: Date.now() });
    }, 3000);
  };
  ws.onmessage = (e) => {
    if (socket !== ws) return;
    lastHeard = Date.now();
    let msg: ServerMsg;
    try {
      msg = JSON.parse(String(e.data)) as ServerMsg;
    } catch {
      return;
    }
    if (msg.t === 'welcome') {
      attempt = 0;
      useRelay.setState({ status: 'online', portals: msg.portals });
      remember(url);
      void learnLan();
    }
    if (msg.t === 'portals') useRelay.setState({ portals: msg.gateIds });
    for (const h of handlers) h(msg);
  };
  ws.onclose = () => {
    if (socket !== ws) return;
    clearInterval(beat);
    socket = null;
    useRelay.setState({ status: 'off', portals: [] });
    scheduleRetry();
  };
}

// ── media ──

/** Rejects when the connection is replaced while it runs. */
export async function uploadMedia(shotId: string, part: MediaPart, blob: Blob): Promise<void> {
  const res = await fetch(useRelay.getState().url + mediaPath(shotId, part), {
    method: 'PUT',
    body: blob,
    headers: { 'Content-Type': blob.type || 'application/octet-stream' },
    signal: uploads.signal,
  });
  if (!res.ok) throw new Error(`upload ${res.status}`);
}

export function remoteMediaUrl(shotId: string, part: MediaPart): string {
  return useRelay.getState().url + mediaPath(shotId, part);
}

let started = false;

/** Called once by the shell. */
export function startRelay(): void {
  if (started) return;
  started = true;
  connectRelay();
  useGuest.subscribe((s, prev) => {
    if (s.me !== prev.me) sendRelay({ t: 'guest', guest: s.me });
  });
  if (typeof window !== 'undefined') {
    window.addEventListener('online', connectRelay);
    document.addEventListener('visibilitychange', () => {
      // Timers sleep in the background: the socket may have died unnoticed.
      if (!document.hidden && (useRelay.getState().status !== 'online' || Date.now() - lastHeard > SILENCE_MS)) connectRelay();
    });
  }
}
