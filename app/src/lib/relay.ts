/**
 * The only door to the network in v2: one WebSocket and one media endpoint on
 * the relay that runs on the portal laptop. Everything works without it; shots
 * wait in the local store until it is back.
 */
import { RELAY_PORT, mediaPath } from '@shared/v2';
import type { ClientMsg, MediaPart, ServerMsg } from '@shared/v2';
import { create } from 'zustand';
import { isNative } from '@/lib/platform';
import { readJson, writeJson } from '@/lib/storage';
import { useGuest } from '@/state/guest';

export type RelayStatus = 'off' | 'connecting' | 'online';

interface RelayState {
  /** Base url such as `http://172.20.10.2:5180`; null = not paired yet. */
  url: string | null;
  status: RelayStatus;
  /** Gate ids that have a live portal. */
  portals: string[];
  setUrl(url: string | null): void;
}

const KEY = 'nibi2:relay';
const RETRY_MS = [300, 700, 1500, 3000];

function defaultUrl(): string | null {
  const fromEnv = import.meta.env.VITE_RELAY_URL as string | undefined;
  if (fromEnv) return fromEnv;
  // `adb reverse tcp:5180 tcp:5180` makes this work on a USB phone as well.
  return `http://${isNative ? 'localhost' : location.hostname}:${RELAY_PORT}`;
}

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

export const useRelay = create<RelayState>()((set) => ({
  url: readJson<string | null>(KEY, null) ?? defaultUrl(),
  status: 'off',
  portals: [],
  setUrl: (url) => {
    writeJson(KEY, url);
    set({ url });
    connectRelay();
  },
}));

type Handler = (msg: ServerMsg) => void;
const handlers = new Set<Handler>();

let socket: WebSocket | null = null;
let retry: ReturnType<typeof setTimeout> | undefined;
let attempt = 0;
let beat: ReturnType<typeof setInterval> | undefined;
let lastHeard = 0;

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

function scheduleRetry(): void {
  clearTimeout(retry);
  retry = setTimeout(connectRelay, RETRY_MS[Math.min(attempt++, RETRY_MS.length - 1)]);
}

/** (Re)connects to the current url. Safe to call at any time. */
export function connectRelay(): void {
  clearTimeout(retry);
  clearInterval(beat);
  const old = socket;
  socket = null;
  old?.close();
  const { url } = useRelay.getState();
  if (!url) {
    useRelay.setState({ status: 'off', portals: [] });
    return;
  }
  useRelay.setState({ status: 'connecting' });
  let ws: WebSocket;
  try {
    ws = new WebSocket(`${url.replace(/^http/, 'ws')}/ws`);
  } catch {
    scheduleRetry();
    return;
  }
  socket = ws;
  ws.onopen = () => {
    if (socket !== ws) return;
    attempt = 0;
    lastHeard = Date.now();
    sendRelay({ t: 'hello', role: 'phone', guest: useGuest.getState().me });
    beat = setInterval(() => {
      // A phone that changed Wi-Fi keeps a dead socket "open" for minutes.
      if (Date.now() - lastHeard > 9000) connectRelay();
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
    if (msg.t === 'welcome') useRelay.setState({ status: 'online', portals: msg.portals });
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

export async function uploadMedia(shotId: string, part: MediaPart, blob: Blob): Promise<void> {
  const { url } = useRelay.getState();
  if (!url) throw new Error('no relay');
  const res = await fetch(url + mediaPath(shotId, part), {
    method: 'PUT',
    body: blob,
    headers: { 'Content-Type': blob.type || 'application/octet-stream' },
  });
  if (!res.ok) throw new Error(`upload ${res.status}`);
}

export function remoteMediaUrl(shotId: string, part: MediaPart): string | null {
  const { url } = useRelay.getState();
  return url ? url + mediaPath(shotId, part) : null;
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
      if (!document.hidden && useRelay.getState().status !== 'online') connectRelay();
    });
  }
}
