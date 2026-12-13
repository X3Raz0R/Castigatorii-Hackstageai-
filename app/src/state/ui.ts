import { App as CapApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { create } from 'zustand';
import { dismissTop } from '@/ui/dismiss';

/** The two faces of the app. The corner transition (shell/CornerReveal) moves between them. */
export type Face = 'camera' | 'map';

/** Everything that can sit on top. Overlays stack; `close()` pops the top one. */
export type Overlay =
  /** "Pentru": who the next shot is for. */
  | { kind: 'target' }
  | { kind: 'albums' }
  /** `albumId` is a `targetKey`: 'me' | 'group:…' | 'person:…'. */
  | { kind: 'album'; albumId: string }
  /** Right after a capture: send, throw, retake. */
  | { kind: 'review'; shotId: string }
  | { kind: 'viewer'; shotIds: string[]; index: number }
  | { kind: 'zone'; zoneId: string }
  | { kind: 'place'; place: 'stage' | 'gate'; id: string }
  | { kind: 'friend'; guestId: string }
  | { kind: 'throw'; shotId: string; gateId: string }
  | { kind: 'golf'; gateId: string }
  /** What the portal's screen shows right now. */
  | { kind: 'portalLive'; gateId: string }
  /** "Nevăzute": my photos nobody else has seen, one at a time; left deletes, right keeps and sends to whoever is ticked. */
  | { kind: 'swipe' }
  /** My own QR, for friends to scan, and the friends I have. */
  | { kind: 'myCode' }
  | { kind: 'newGroup' }
  | { kind: 'invite'; groupId: string }
  /** Scans portal, group and relay QR codes. */
  | { kind: 'scan' }
  | { kind: 'settings' };

export type ToastTone = 'info' | 'ok' | 'warn' | 'error';

export interface ToastItem {
  id: number;
  msg: string;
  tone: ToastTone;
}

export interface UiState {
  face: Face;
  /** Animated by CornerReveal. */
  setFace(face: Face): void;
  overlays: Overlay[];
  /** Pushes an overlay. Opening the overlay that is already on top is a no-op (double taps). */
  open(overlay: Overlay): void;
  /** Swaps the top overlay (review → throw). */
  replace(overlay: Overlay): void;
  close(): void;
  closeAll(): void;
  toasts: ToastItem[];
  toast(msg: string, tone?: ToastTone): void;
  dismissToast(id: number): void;
}

const MAX_TOASTS = 2;
const TOAST_MS: Record<ToastTone, number> = { info: 2800, ok: 2400, warn: 3600, error: 4400 };

let toastSeq = 0;

/** Stable identity of an overlay: used for de-duplication and as part of its React key. */
export function overlayKey(o: Overlay): string {
  const { kind, ...rest } = o;
  return `${kind}:${JSON.stringify(rest)}`;
}

export const useUi = create<UiState>()((set, get) => ({
  face: 'camera',
  setFace: (face) => {
    if (get().face !== face) set({ face });
  },

  overlays: [],
  open: (overlay) => {
    const { overlays } = get();
    const top = overlays[overlays.length - 1];
    if (top && overlayKey(top) === overlayKey(overlay)) return;
    set({ overlays: [...overlays, overlay] });
  },
  replace: (overlay) => set({ overlays: [...get().overlays.slice(0, -1), overlay] }),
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

/** One step "back": top Sheet/Screen, then any other overlay, then map → camera. */
export function goBack(): boolean {
  if (dismissTop()) return true;
  const { overlays, close, face, setFace } = useUi.getState();
  if (overlays.length) {
    close();
    return true;
  }
  if (face !== 'camera') {
    setFace('camera');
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
      if (!goBack()) void CapApp.minimizeApp().catch(() => {});
    }).catch(() => {});
    return;
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !e.defaultPrevented) goBack();
    });
  }
}
