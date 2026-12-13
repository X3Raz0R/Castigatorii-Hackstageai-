/**
 * What the portal's and the groups' QR codes say, from the in-app scanner, typed,
 * or from the system camera opening the app. The printed form is a plain link,
 * so any camera can open it: `http://<relay>/p/<gateId>`, `http://<relay>/j/<code>`
 * and a person's own `http://<relay>/u/<guestId>`.
 */
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { gateById, gateTitle } from '@/data/gates';
import { connectRelay, normaliseRelayUrl, onRelay, useRelay } from '@/lib/relay';
import { useCrew } from '@/state/crew';
import { useGuest } from '@/state/guest';
import { markPortalScanned } from '@/state/nearby';
import { useUi } from '@/state/ui';

export type NibiLink =
  | { kind: 'portal'; gateId: string; relay: string | null }
  | { kind: 'group'; code: string; relay: string | null }
  | { kind: 'friend'; id: string; relay: string | null };

function linkOf(kind: string, id: string, relay: string | null): NibiLink | null {
  try {
    const name = decodeURIComponent(id);
    if (!name) return null;
    if (kind === 'p') return { kind: 'portal', gateId: name, relay };
    // Guest ids keep their case; group codes do not have one.
    // The shape of a guest id: plenty of other sites have /u/<name> addresses.
    if (kind === 'u') return /^[\w.:-]{16,96}$/.test(name) ? { kind: 'friend', id: name, relay } : null;
    return { kind: 'group', code: name.toUpperCase(), relay };
  } catch {
    return null; // a broken %-escape
  }
}

export function parseLink(payload: string): NibiLink | null {
  const text = payload.trim();
  const old = /^nibi:\/\/([pju])\/([^/?#]+)\/?(?:\?([^#]*))?/i.exec(text);
  if (old) {
    const r = new URLSearchParams(old[3] ?? '').get('r');
    return linkOf(old[1].toLowerCase(), old[2], r ? normaliseRelayUrl(r) : null);
  }
  // The port is required: other sites have /p/ addresses too.
  const web = /^http:\/\/[^/?#:]+:\d+\/([pju])\/([^/?#]+)\/?(?:[?#].*)?$/i.exec(text);
  return web && linkOf(web[1].toLowerCase(), web[2], normaliseRelayUrl(text));
}

const REACH_MS = 7000;

function online(ms: number): Promise<boolean> {
  if (useRelay.getState().status === 'online') return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => end(false), ms);
    const off = useRelay.subscribe((s) => s.status === 'online' && end(true));
    const end = (ok: boolean): void => {
      clearTimeout(timer);
      off();
      resolve(ok);
    };
  });
}

/** Connects, to this address first when there is one. Null when it worked, otherwise what to tell the person. */
export async function reachRelay(relay: string | null): Promise<string | null> {
  if (relay) useRelay.getState().setUrl(relay);
  else if (useRelay.getState().status !== 'online') connectRelay();
  const tried = (relay ?? useRelay.getState().url).replace(/^https?:\/\//, '');
  if (await online(REACH_MS)) return null;
  if (!navigator.onLine) return 'Telefonul nu e conectat la nicio rețea. Pornește Wi-Fi și încearcă din nou.';
  return `Telefonul nu e pe aceeași rețea cu portalul. Am încercat ${tried}.`;
}

/** "Portal Golf"; the photo wall is just "Zidul de poze". */
export const portalName = (gateId: string): string => {
  const gate = gateById(gateId);
  return gate ? gateTitle(gate) : 'Portal';
};

/** Codes asked for and not answered yet. */
const joining = new Map<string, () => void>();

/** Asks again after every reconnect until the relay answers: the first try may go into a dead socket. */
function join(code: string): void {
  joining.get(code)?.();
  const ask = (): void => void useCrew.getState().joinGroup(code);
  const off = onRelay((msg) => {
    if (msg.t === 'welcome') ask();
    else if ((msg.t === 'group' && msg.group.code === code) || (msg.t === 'group.notFound' && msg.code === code)) {
      off();
      joining.delete(code);
    }
  });
  joining.set(code, off);
  ask();
}

/** Friends asked for and not answered yet. */
const befriending = new Map<string, () => void>();

/** Like `join`: asks again after every reconnect until `friend` or `friend.notFound` comes back. */
function befriend(id: string): void {
  befriending.get(id)?.();
  const ask = (): void => void useCrew.getState().addFriend(id);
  const off = onRelay((msg) => {
    if (msg.t === 'welcome') ask();
    else if ((msg.t === 'friend' && msg.guest.id === id) || (msg.t === 'friend.notFound' && msg.id === id)) {
      off();
      befriending.delete(id);
    }
  });
  befriending.set(id, off);
  ask();
}

/** Acts on a link. Resolves like `reachRelay`; a group or a friend answers on its own (a toast, or `…notFound`). */
export function followLink(link: NibiLink): Promise<string | null> {
  if (link.kind === 'friend' && link.id === useGuest.getState().me.id) return Promise.resolve('Ăsta e codul tău. Arată-l unui prieten.');
  if (link.kind === 'portal') markPortalScanned(link.gateId);
  const reached = reachRelay(link.relay);
  if (link.kind === 'group') join(link.code);
  if (link.kind === 'friend') befriend(link.id);
  return reached;
}

/** A link that opened the app. Returns false for a foreign one. */
export function openLink(payload: string): boolean {
  const link = parseLink(payload);
  if (!link) return false;
  const { toast, open, overlays } = useUi.getState();
  void followLink(link).then((problem) => {
    if (problem) toast(problem, 'warn');
    else if (link.kind === 'portal') toast(`Ești la ${portalName(link.gateId)}`, 'ok');
  });
  // Like the button on the camera's card. Whoever was in the middle of something, say a photo to throw, stays there.
  const gate = link.kind === 'portal' ? gateById(link.gateId) : undefined;
  if (gate && !overlays.length) open({ kind: gate.game ? 'golf' : 'portalLive', gateId: gate.id });
  return true;
}

let wired = false;

export function wireDeepLinks(): void {
  if (wired) return;
  wired = true;
  onRelay((msg) => {
    if (msg.t === 'group.notFound') useUi.getState().toast('Grupul nu a fost găsit. Cere un cod nou.', 'warn');
  });
  if (!Capacitor.isNativePlatform()) return;
  void CapApp.addListener('appUrlOpen', ({ url }) => openLink(url));
  void CapApp.getLaunchUrl().then((r) => {
    if (r?.url) openLink(r.url);
  });
}
