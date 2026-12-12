import { Navigation2 } from 'lucide-react';
import { formatDistance, walkMinutes } from '@/lib/geo';
import { useLang, useStrings } from '@/lib/i18n';
import { cx } from '@/ui';
import { ageOf, cardinal, relativeBearing } from './format';
import type { CrewRow } from './crew';
import { strings } from './strings';

/** Closer than this the distance is GPS noise; say "right here" instead. */
export const HERE_M = 8;

/** Arrow pointing at the friend: relative to where the phone faces when we know it, north-up otherwise. */
export function DirectionArrow({ bearing, heading, size = 16, className }: { bearing: number; heading: number | null; size?: number; className?: string }) {
  const t = useStrings(strings);
  const angle = relativeBearing(bearing, heading);
  return (
    <span
      className={cx('fr-arrow', heading === null && 'is-north', className)}
      style={{ transform: `rotate(${angle}deg)` }}
      role="img"
      aria-label={t.cardinal(cardinal(bearing))}
    >
      <Navigation2 size={size} strokeWidth={2.4} fill="currentColor" aria-hidden="true" />
    </span>
  );
}

type Strings = (typeof strings)['en'];
export type RowStatus = { text: string; tone: 'live' | 'stale' | 'none' };

/** One line under a friend's name: distance and walk time, "last seen", or "no location yet". */
export function rowStatus(row: CrewRow, now: number, t: Strings, lang: 'en' | 'ro'): RowStatus {
  if (!row.fix) return { text: t.noLocation, tone: 'none' };
  if (row.stale) {
    const where = row.distance !== null ? ` · ${formatDistance(row.distance, lang)}` : '';
    return { text: t.lastSeen(ageOf(row.fix.ts, now)) + where, tone: 'stale' };
  }
  if (row.distance === null) return { text: t.live, tone: 'live' };
  if (row.distance < HERE_M) return { text: t.here, tone: 'live' };
  return { text: `${formatDistance(row.distance, lang)} · ${t.walk(walkMinutes(row.distance))}`, tone: 'live' };
}

export function useRowStatus(row: CrewRow, now: number): RowStatus {
  return rowStatus(row, now, useStrings(strings), useLang());
}
