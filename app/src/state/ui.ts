import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { create } from 'zustand';
import { dismissTop } from '@/ui/dismiss';

export type Tab = 'map' | 'chat' | 'crew' | 'ticket';

/** Everything that can sit on top of the tabs. Overlays stack; `close()` pops the top one. */
export type Overlay =
  | { kind: 'stage'; stageId: string }
  | { kind: 'gate'; gateId: string }
  | { kind: 'portalCall'; gateId: string }
  | { kind: 'friend'; userId: string }
  | { kind: 'addFriend' }
  | { kind: 'conversation'; convId: string }
  | { kind: 'camera'; convId: string }
  | { kind: 'call' }
  | { kind: 'stageCam' }
  | { kind: 'settings' };

export type ToastTone = 'info' | 'ok' | 'warn' | 'error';

export interface ToastItem {
  id: number;
  msg: string;
  tone: ToastTone;
}

export interface UiState {
  tab: Tab;
  setTab(tab: Tab): void;
  overlays: Overlay[];
  /** Pushes an overlay. Opening the overlay that is already on top is a no-op (double taps). */
  open(overlay: Overlay): void;
  /** Pops the top overlay. */
  close(): void;
  closeAll(): void;
  toasts: ToastItem[];
  toast(msg: string, tone?: ToastTone): void;
  dismissToast(id: number): void;
}

const MAX_TOASTS = 3;
const TOAST_MS: Record<ToastTone, number> = { info: 2800, ok: 2400, warn: 3600, error: 4400 };

let toastSeq = 0;

/** Stable identity of an overlay: used for de-duplication and as part of its React key. */
export function overlayKey(o: Overlay): string {
  switch (o.kind) {
    case 'stage':
      return `stage:${o.stageId}`;
    case 'gate':
      return `gate:${o.gateId}`;
    case 'portalCall':
      return `portalCall:${o.gateId}`;
    case 'friend':
      return `friend:${o.userId}`;
    case 'conversation':
      return `conversation:${o.convId}`;
    case 'camera':
      return `camera:${o.convId}`;
    default:
      return o.kind;
  }
}

export const useUi = create<UiState>()((set, get) => ({
  tab: 'map',
  setTab: (tab) => {
    if (get().tab !== tab) set({ tab });
  },

  overlays: [],
  open: (overlay) => {
    const { overlays } = get();
    const top = overlays[overlays.length - 1];
    if (top && overlayKey(top) === overlayKey(overlay)) return;
    set({ overlays: [...overlays, overlay] });
  },
  close: () => {
    const { overlays } = get();
    if (overlays.length) set({ overlays: overlays.slice(0, -1) });
  },
  closeAll: () => {
    if (get().overlays.length) set({ overlays: [] });
  },

  toasts: [],
  toast: (msg, tone = 'info') => {
    const { toasts } = get();
    // The same message twice in a row is noise (e.g. a retry loop); keep the first.
    const last = toasts[toasts.length - 1];
    if (last && last.msg === msg && last.tone === tone) return;
    const id = ++toastSeq;
    set({ toasts: [...toasts, { id, msg, tone }].slice(-MAX_TOASTS) });
    setTimeout(() => get().dismissToast(id), TOAST_MS[tone]);
  },
  dismissToast: (id) => {
    const { toasts } = get();
    if (toasts.some((t) => t.id === id)) set({ toasts: toasts.filter((t) => t.id !== id) });
  },
}));

/**
 * One step "back": the top Sheet/Screen first (they register their own close
 * handler, which for stack overlays is `close()`), then any overlay that does
 * not use those primitives, then back to the map tab.
 * Returns false when there was nothing left to go back from.
 */
export function goBack(): boolean {
  if (dismissTop()) return true;
  const { overlays, close, tab, setTab } = useUi.getState();
  if (overlays.length) {
    close();
    return true;
  }
  if (tab !== 'map') {
    setTab('map');
    return true;
  }
  return false;
}

let backWired = false;

/** Android hardware back / Escape on the web. Called once by the shell. */
export function wireBackButton(): void {
  if (backWired) return;
  backWired = true;

  if (Capacitor.isNativePlatform()) {
    CapApp.addListener('backButton', () => {
      // At the root, behave like the home button rather than killing the session.
      if (!goBack()) void CapApp.minimizeApp().catch(() => {});
    }).catch(() => {});
    return;
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      // Escape never switches tabs; it only closes things.
      if (dismissTop()) return;
      useUi.getState().close();
    });
  }
}
