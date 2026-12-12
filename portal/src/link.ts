/** The portal's side of the relay socket: reconnects for ever, notices dead sockets. */
import { PORTALS, RELAY_PORT, mediaPath } from '../../shared/v2.ts';
import type { ClientMsg, MediaPart, PortalSpot, ServerMsg } from '../../shared/v2.ts';

/** The relay serves the built page itself; vite (dev) runs next to it. */
export const RELAY_URL = import.meta.env.DEV ? `http://${location.hostname}:${RELAY_PORT}` : location.origin;

export const remoteUrl = (shotId: string, part: MediaPart): string => RELAY_URL + mediaPath(shotId, part);

/** The phones' way to this very address, best first, and which portal stands here. */
export async function askInfo(): Promise<{ gateId: string; urls: string[] }> {
  const res = await fetch(`${RELAY_URL}/info`, { signal: AbortSignal.timeout(10_000) });
  return (await res.json()) as { gateId: string; urls: string[] };
}

/** Which of the portals this page is: the address decides, or ?gate=<id>. */
export async function whichPortal(): Promise<PortalSpot> {
  const byId = (id: string | null): PortalSpot | undefined => PORTALS.find((p) => p.gateId === id);
  return (
    byId(new URLSearchParams(location.search).get('gate')) ??
    PORTALS.find((p) => p.port === Number(location.port)) ??
    byId(await askInfo().then((i) => i.gateId, () => null)) ??
    PORTALS[0]
  );
}

export interface Link {
  send(msg: ClientMsg): void;
  /** One live picture; skipped when the socket is still busy with the last. */
  sendFrame(jpeg: ArrayBuffer): void;
}

export function connect(gateId: string, onMessage: (m: ServerMsg) => void, onStatus: (online: boolean) => void): Link {
  let socket: WebSocket | null = null;
  let heard = 0;
  /** Confirmations survive a drop: the phone is waiting for them. */
  let unsent: ClientMsg[] = [];

  function open(): void {
    const ws = new WebSocket(`${RELAY_URL.replace(/^http/, 'ws')}/ws`);
    socket = ws;
    heard = Date.now();
    ws.onopen = () => {
      ws.send(JSON.stringify({ t: 'hello', role: 'portal', gateId } satisfies ClientMsg));
      unsent.forEach((m) => ws.send(JSON.stringify(m)));
      unsent = [];
      onStatus(true);
    };
    ws.onmessage = (e) => {
      heard = Date.now();
      try {
        onMessage(JSON.parse(String(e.data)) as ServerMsg);
      } catch (err) {
        console.error('[portal] message', err);
      }
    };
    ws.onclose = () => {
      if (socket !== ws) return;
      socket = null;
      onStatus(false);
      setTimeout(open, 600);
    };
  }

  setInterval(() => {
    if (!socket) return;
    if (Date.now() - heard > 9000) {
      const dead = socket;
      socket = null;
      dead.close();
      onStatus(false);
      open();
    } else if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ t: 'ping', at: Date.now() }));
  }, 3000);

  open();
  return {
    sendFrame: (jpeg) => {
      if (socket?.readyState === WebSocket.OPEN && socket.bufferedAmount < jpeg.byteLength) socket.send(jpeg);
    },
    send: (msg) => {
      if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
      else if (msg.t === 'portal.landed' || msg.t === 'portal.remove') unsent.push(msg);
    },
  };
}
