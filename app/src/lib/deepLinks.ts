/**
 * nibi:// links opened from outside the app (the system camera scanning a
 * friend's, a gate's or a ticket's QR). AndroidManifest declares the intent
 * filter; this turns the URL into the same action an in-app scan would take.
 */
import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { create } from 'zustand';
import { getStrings } from '@/lib/i18n';
import type { Dict } from '@/lib/i18n';
import { parseQr } from '@/lib/qr/parse';
import { useFriends } from '@/state/friends';
import { useSession } from '@/state/session';
import { useUi } from '@/state/ui';

interface DeepLinkState {
  /** A ticket code from a link opened while signed out; the onboarding ticket step takes it. */
  ticket: string | null;
  takeTicket(): string | null;
}

export const useDeepLink = create<DeepLinkState>()((set, get) => ({
  ticket: null,
  takeTicket() {
    const code = get().ticket;
    if (code) set({ ticket: null });
    return code;
  },
}));

const strings: Dict<{ requestSent: string; accepted: string; failed: string; signInFirst: string }> = {
  en: {
    requestSent: 'Friend request sent',
    accepted: 'You are now friends',
    failed: 'Could not add that friend. Try again from Add friend.',
    signInFirst: 'Sign in first, then scan again',
  },
  ro: {
    requestSent: 'Cerere de prietenie trimisă',
    accepted: 'Acum sunteți prieteni',
    failed: 'Nu am putut adăuga prietenul. Încearcă din Adaugă prieten.',
    signInFirst: 'Intră în cont, apoi scanează din nou',
  },
};

async function addFriend(id: string): Promise<void> {
  const t = getStrings(strings);
  const store = useFriends.getState();
  const existing = store.byId(id);
  try {
    if (existing?.status === 'pending_in') {
      await store.respond(id, true);
      useUi.getState().toast(t.accepted, 'ok');
    } else if (existing?.status !== 'accepted') {
      await store.request(id, 'qr');
      useUi.getState().toast(t.requestSent, 'ok');
    }
    // Opened only once they are in my list, so the sheet has someone to show.
    useUi.getState().open({ kind: 'friend', userId: id });
  } catch {
    useUi.getState().toast(t.failed, 'warn');
  }
}

/** Acts on one nibi:// URL. Exported for tests and for the web build. */
export function handleDeepLink(url: string): void {
  const parsed = parseQr(url);
  if (!parsed) return;
  const me = useSession.getState().me?.id ?? null;
  const ui = useUi.getState();

  if (parsed.kind === 'ticket') {
    // Signed in, a ticket link has nothing to do: the ticket tab already shows mine.
    if (!me) useDeepLink.setState({ ticket: parsed.value });
    else ui.setTab('ticket');
    return;
  }
  if (!me) {
    ui.toast(getStrings(strings).signInFirst, 'info');
    return;
  }
  if (parsed.kind === 'gate') {
    ui.setTab('map');
    ui.open({ kind: 'gate', gateId: parsed.value });
    return;
  }
  if (parsed.value === me) return;
  ui.setTab('crew');
  void addFriend(parsed.value);
}

let wired = false;

/** Called once by the shell. */
export function wireDeepLinks(): void {
  if (wired || !Capacitor.isNativePlatform()) return;
  wired = true;
  CapApp.addListener('appUrlOpen', ({ url }) => handleDeepLink(url)).catch(() => {});
  // Cold start from a link: the event fired before anyone listened.
  CapApp.getLaunchUrl()
    .then((launch) => {
      if (launch?.url) handleDeepLink(launch.url);
    })
    .catch(() => {});
}
