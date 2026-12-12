/**
 * Byte counter behind `Backend.usage()` for this app session (it starts at
 * zero on every launch): MQTT packets, Supabase HTTP requests and realtime
 * frames, LiveKit RTP payload (lib/rtc/mediaMeter), and images, voice notes
 * and map tiles from Resource Timing. Payload bytes only: TCP/TLS/WebSocket
 * framing is not visible to the page, so the true radio cost is a bit higher.
 */
import type { DataUsage } from '@shared/contracts';
import { safeLocalStorage } from '@/lib/storage';
import type { KV } from '@/lib/storage';

export interface Meter {
  count(up: number, down: number): void;
  usage(): DataUsage;
  reset(): void;
}

const USAGE_KEY = 'nibi:cloud:usage';
const SAVE_EVERY_MS = 3_000;

export function createMeter(kv: KV = safeLocalStorage(), now: () => number = Date.now): Meter {
  // A fresh count each launch, so "this session" means what it says. The
  // saved value is only a crash-safe copy for debugging, never restored.
  let usage: DataUsage = { bytesUp: 0, bytesDown: 0, since: now() };

  let saveTimer: ReturnType<typeof setTimeout> | null = null;

  function save(): void {
    saveTimer = null;
    try {
      kv.setItem(USAGE_KEY, JSON.stringify(usage));
    } catch {
      // the counters are cosmetic
    }
  }

  return {
    count(up, down) {
      if (!(up > 0) && !(down > 0)) return;
      usage = {
        ...usage,
        bytesUp: usage.bytesUp + Math.max(0, up),
        bytesDown: usage.bytesDown + Math.max(0, down),
      };
      // One localStorage write per burst, not per packet.
      if (!saveTimer) {
        saveTimer = setTimeout(save, SAVE_EVERY_MS);
        (saveTimer as unknown as { unref?: () => void }).unref?.();
      }
    },
    usage: () => usage,
    reset() {
      usage = { bytesUp: 0, bytesDown: 0, since: now() };
      save();
    },
  };
}
