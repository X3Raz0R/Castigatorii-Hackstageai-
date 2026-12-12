import { Capacitor } from '@capacitor/core';

/** True inside the Capacitor shell (the Android app), false in a browser tab. */
export const isNative: boolean = Capacitor.isNativePlatform();

/** 'android' | 'ios' | 'web' */
export const platform: string = Capacitor.getPlatform();

export type HapticKind =
  | 'light'
  | 'medium'
  | 'heavy'
  | 'selection'
  | 'success'
  | 'warning'
  | 'error';

type HapticsModule = typeof import('@capacitor/haptics');
let hapticsModule: Promise<HapticsModule> | null = null;

// Loaded on first use so the web bundle never pays for the plugin.
function loadHaptics(): Promise<HapticsModule> {
  hapticsModule ??= import('@capacitor/haptics');
  return hapticsModule;
}

/** Fire-and-forget haptic tap. A no-op on the web and when the device refuses. */
export function haptic(kind: HapticKind = 'light'): void {
  if (!isNative) return;
  loadHaptics()
    .then(({ Haptics, ImpactStyle, NotificationType }) => {
      switch (kind) {
        case 'light':
          return Haptics.impact({ style: ImpactStyle.Light });
        case 'medium':
          return Haptics.impact({ style: ImpactStyle.Medium });
        case 'heavy':
          return Haptics.impact({ style: ImpactStyle.Heavy });
        case 'selection':
          return Haptics.selectionChanged();
        case 'success':
          return Haptics.notification({ type: NotificationType.Success });
        case 'warning':
          return Haptics.notification({ type: NotificationType.Warning });
        case 'error':
          return Haptics.notification({ type: NotificationType.Error });
      }
    })
    .catch(() => {});
}

/** Longer buzz (incoming call, friend arrived). Uses the Vibration API on the web. */
export function vibrate(durationMs = 300): void {
  if (isNative) {
    loadHaptics()
      .then(({ Haptics }) => Haptics.vibrate({ duration: durationMs }))
      .catch(() => {});
    return;
  }
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(durationMs);
    }
  } catch {
    // not allowed without a user gesture; ignore
  }
}
