/**
 * The portal's live picture. One socket per phone however many places show it,
 * apart from the relay's main one: pictures must never delay a throw's answer.
 * Open only while something watches.
 */
import { useEffect, useState } from 'react';
import type { ClientMsg, PortalNow, ServerMsg } from '@shared/v2';
import { create } from 'zustand';
import { useRelay } from '@/lib/relay';

interface LiveState {
  /** Pictures are arriving. */
  live: boolean;
  watchers: number;
  now: PortalNow | null;
}

export const useLive = create<LiveState>()(() => ({ live: false, watchers: 0, now: null }));

/** Without a picture for this long the portal counts as closed. */
const SILENT_MS = 3000;
const RETRY_MS = 1200;

type Painter = (picture: ImageBitmap) => void;
const painters = new Set<Painter>();
/** For a place that opens between two pictures. */
let latest: ImageBitmap | null = null;

let gate: string | null = null;
let socket: WebSocket | null = null;
let retry: ReturnType<typeof setTimeout> | undefined;
let watchdog: ReturnType<typeof setInterval> | undefined;
let lastPicture = 0;
let decoding = false;
let waiting: ArrayBuffer | null = null;

async function show(bytes: ArrayBuffer): Promise<void> {
  // Only the newest matters: what arrives while one is being decoded replaces the one in line.
  if (decoding) {
    waiting = bytes;
    return;
  }
  decoding = true;
  try {
    const picture = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
    if (gate) {
      latest?.close();
      latest = picture;
      lastPicture = Date.now();
      for (const paint of painters) paint(picture);
      if (!useLive.getState().live) useLive.setState({ live: true });
    } else picture.close();
  } catch {
    // a torn picture; the next one is 80 ms away
  }
  decoding = false;
  const next = waiting;
  waiting = null;
  if (next) void show(next);
}

function connect(): void {
  clearTimeout(retry);
  const old = socket;
  socket = null;
  old?.close();
  const { url } = useRelay.getState();
  const gateId = gate;
  if (!gateId || !url) return;
  const ws = new WebSocket(`${url.replace(/^http/, 'ws')}/ws`);
  ws.binaryType = 'arraybuffer';
  socket = ws;
  const send = (m: ClientMsg): void => ws.send(JSON.stringify(m));
  ws.onopen = () => send({ t: 'portal.watch', gateId, on: true });
  ws.onmessage = (e) => {
    if (socket !== ws) return;
    if (e.data instanceof ArrayBuffer) {
      send({ t: 'portal.seen' });
      void show(e.data);
      return;
    }
    const m = JSON.parse(String(e.data)) as ServerMsg;
    if (m.t === 'portal.watchers') useLive.setState({ watchers: m.count });
    else if (m.t === 'portal.now') useLive.setState({ now: m.now });
  };
  ws.onclose = () => {
    if (socket !== ws) return;
    socket = null;
    retry = setTimeout(connect, RETRY_MS);
  };
}

function start(gateId: string): void {
  gate = gateId;
  lastPicture = Date.now();
  connect();
  clearInterval(watchdog);
  let tried = Date.now();
  watchdog = setInterval(() => {
    const quiet = Date.now() - lastPicture;
    if (quiet < SILENT_MS) return;
    if (useLive.getState().live) useLive.setState({ live: false });
    // A phone that changed Wi-Fi holds a dead socket that looks open.
    if (Date.now() - tried > SILENT_MS) {
      tried = Date.now();
      connect();
    }
  }, 500);
}

function stop(): void {
  gate = null;
  clearTimeout(retry);
  clearInterval(watchdog);
  const ws = socket;
  socket = null;
  ws?.close();
  latest?.close();
  latest = null;
  useLive.setState({ live: false, watchers: 0, now: null });
}

/** Watches while mounted; `paint` gets every new picture. */
export function watch(gateId: string, paint: Painter): () => void {
  painters.add(paint);
  if (gate !== gateId) start(gateId);
  else if (latest) paint(latest);
  return () => {
    painters.delete(paint);
    // A screen that replaces another one takes over without a gap.
    setTimeout(() => {
      if (!painters.size && gate) stop();
    }, 400);
  };
}

/** A new relay address: start over there. */
useRelay.subscribe((s, before) => {
  if (s.url !== before.url && gate) connect();
});

/** False during the first moments, so nothing says "closed" while it is still opening. */
export function useSettled(ms = 2500): boolean {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSettled(true), ms);
    return () => clearTimeout(id);
  }, [ms]);
  return settled;
}
