/** Pure time helpers for the stage sheet. */
import type { Slot } from '@shared/contracts';

/** "21:45" in the device's time zone; 24-hour in both languages. */
export function formatClock(time: string | number, lang: 'en' | 'ro' = 'en'): string {
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) return '--:--';
  return new Intl.DateTimeFormat(lang === 'ro' ? 'ro-RO' : 'en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

/** "4:07" under an hour, "1:04:07" above; never negative. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** The sets that are on or still to come, in order. */
export function upcoming(schedule: readonly Slot[], now: number, limit = 12): Slot[] {
  return schedule.filter((s) => Date.parse(s.end) > now).slice(0, limit);
}

export function isOnNow(slot: Slot, now: number): boolean {
  return Date.parse(slot.start) <= now && now < Date.parse(slot.end);
}
