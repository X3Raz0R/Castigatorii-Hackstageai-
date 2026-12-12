/** Building and reading what people scan or type to get connected. Pure. */
import { QR_FRIEND_PREFIX, QR_GROUP_PREFIX } from '@shared/v2';

/** A relay on this very device (USB or dev) means nothing to the phone that scans the code. */
export function reachableRelay(url: string | null): string | null {
  if (!url) return null;
  return /^https?:\/\/(localhost|127\.|\[::1\])/i.test(url) ? null : url;
}

/** A plain link any phone camera can open; the relay serves the page behind it. */
export function inviteLink(code: string, relay: string | null): string {
  const r = reachableRelay(relay);
  return r ? `${r}/j/${code}` : `${QR_GROUP_PREFIX}${code}`;
}

/** My own code: whoever opens it becomes my friend. */
export function friendLink(id: string, relay: string | null): string {
  const r = reachableRelay(relay);
  return r ? `${r}/u/${encodeURIComponent(id)}` : `${QR_FRIEND_PREFIX}${encodeURIComponent(id)}`;
}

export type Typed = { kind: 'link'; link: string } | { kind: 'relay'; address: string } | null;

/** "plaja7" is a group code, "192.168.137.1" a portal address, "http://…/j/PLAJA7" or "http://…/u/<id>" a pasted link. */
export function readTyped(input: string): Typed {
  const text = input.trim();
  if (/^nibi:\/\//i.test(text) || /^http:\/\/[^/]+\/[pju]\/./i.test(text)) return { kind: 'link', link: text };
  if (/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?\/?$/i.test(text) || /^(https?:\/\/)?localhost(:\d+)?\/?$/i.test(text)) {
    return { kind: 'relay', address: text };
  }
  const code = text.replace(/[\s-]/g, '').toUpperCase();
  return /^[A-Z0-9]{4,10}$/.test(code) ? { kind: 'link', link: QR_GROUP_PREFIX + code } : null;
}
