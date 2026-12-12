/** nibi:// payloads, from the in-app scanner or from the system camera opening the app. */
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { QR_GROUP_PREFIX, QR_PORTAL_PREFIX } from '@shared/v2';
import { normaliseRelayUrl, onRelay, useRelay } from '@/lib/relay';
import { useCrew } from '@/state/crew';
import { useUi } from '@/state/ui';

export type NibiLink = { kind: 'portal'; gateId: string; relay: string | null } | { kind: 'group'; code: string; relay: string | null };

export function parseLink(payload: string): NibiLink | null {
  const text = payload.trim();
  const prefix = [QR_PORTAL_PREFIX, QR_GROUP_PREFIX].find((p) => text.toLowerCase().startsWith(p));
  if (!prefix) return null;
  const [id, query = ''] = text.slice(prefix.length).split('?');
  if (!id) return null;
  const r = new URLSearchParams(query).get('r');
  const relay = r ? normaliseRelayUrl(r) : null;
  return prefix === QR_PORTAL_PREFIX
    ? { kind: 'portal', gateId: decodeURIComponent(id), relay }
    : { kind: 'group', code: decodeURIComponent(id).toUpperCase(), relay };
}

/** Says "connected" only once the relay really answered. */
function announceWhenOnline(): void {
  const late = setTimeout(() => {
    off();
    useUi.getState().toast('Portalul nu răspunde. Verifică să fii pe aceeași rețea.', 'warn');
  }, 8000);
  const off = onRelay((msg) => {
    if (msg.t !== 'welcome') return;
    clearTimeout(late);
    off();
    useUi.getState().toast('Portal conectat', 'ok');
  });
}

/** Pairs with the relay when the link carries one, then acts. Returns false for a foreign QR. */
export function openLink(payload: string): boolean {
  const link = parseLink(payload);
  if (!link) return false;
  const changed = link.relay !== null && link.relay !== useRelay.getState().url;
  if (changed) useRelay.getState().setUrl(link.relay);
  if (link.kind === 'portal') {
    if (!changed && useRelay.getState().status === 'online') useUi.getState().toast('Portal conectat', 'ok');
    else announceWhenOnline();
    return true;
  }
  const { code } = link;
  if (changed || !useCrew.getState().joinGroup(code)) {
    const off = onRelay((msg) => {
      if (msg.t !== 'welcome') return;
      off();
      useCrew.getState().joinGroup(code);
    });
  }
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
