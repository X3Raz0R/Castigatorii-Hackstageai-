import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

export type HapticKind = 'light' | 'medium' | 'heavy' | 'selection' | 'success' | 'warning' | 'error';

const native = Capacitor.isNativePlatform();

/** Fire-and-forget haptic. Silent on the web and when the device refuses. */
export function haptic(kind: HapticKind = 'light'): void {
  if (!native) return;
  let p: Promise<void>;
  switch (kind) {
    case 'light':
      p = Haptics.impact({ style: ImpactStyle.Light });
      break;
    case 'medium':
      p = Haptics.impact({ style: ImpactStyle.Medium });
      break;
    case 'heavy':
      p = Haptics.impact({ style: ImpactStyle.Heavy });
      break;
    case 'selection':
      p = Haptics.selectionChanged();
      break;
    case 'success':
      p = Haptics.notification({ type: NotificationType.Success });
      break;
    case 'warning':
      p = Haptics.notification({ type: NotificationType.Warning });
      break;
    case 'error':
      p = Haptics.notification({ type: NotificationType.Error });
      break;
  }
  p.catch(() => {});
}
