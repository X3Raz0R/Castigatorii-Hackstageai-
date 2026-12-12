import { useEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Clock } from 'lucide-react';
import type { LocationFix, Profile } from '@shared/contracts';
import { useStrings } from '@/lib/i18n';
import { Avatar, cx } from '@/ui';
import { ageOf, isMoving } from './format';
import { strings } from './strings';
import './friends.css';

export interface FriendBubbleProps {
  profile: Profile;
  fix: LocationFix | null;
  stale: boolean;
  selected: boolean;
}

/** How long the "moving" pulse keeps going after the last fix that showed movement. */
const MOVING_HOLD_MS = 12_000;

function firstName(name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? '';
  return first.length > 12 ? `${first.slice(0, 11)}…` : first;
}

/**
 * Map marker for a friend: 44 px photo with their hue ring and a name chip.
 * Pulses softly while they walk; dims with a clock badge once the fix is stale.
 * The root box is exactly the 44 px photo (name chip and pulse overflow it),
 * so the map can anchor it at its centre.
 */
export function FriendBubble({ profile, fix, stale, selected }: FriendBubbleProps) {
  const t = useStrings(strings);
  const previous = useRef<LocationFix | null>(null);
  const [moving, setMoving] = useState(false);

  useEffect(() => {
    const prev = previous.current;
    previous.current = fix;
    if (!fix || stale || !isMoving(prev, fix, Date.now())) return;
    setMoving(true);
    const timer = setTimeout(() => setMoving(false), MOVING_HOLD_MS);
    return () => clearTimeout(timer);
  }, [fix, stale]);

  const pulsing = moving && !stale;
  const label = stale && fix ? t.bubbleStale(profile.name, t.ago(ageOf(fix.ts, Date.now()))) : t.bubbleLive(profile.name);

  return (
    <div
      className={cx('fr-bubble', stale && 'is-stale', selected && 'is-selected', pulsing && 'is-moving')}
      style={{ '--hue': String(Math.round(profile.hue) % 360) } as CSSProperties}
      role="img"
      aria-label={label}
    >
      <span className="fr-bubble__pin">
        {pulsing ? <span className="fr-bubble__pulse" aria-hidden="true" /> : null}
        <Avatar name={profile.name} photo={profile.photo} hue={profile.hue} size={44} ring />
        {stale ? (
          <span className="fr-bubble__clock" aria-hidden="true">
            <Clock size={11} strokeWidth={2.8} />
          </span>
        ) : null}
      </span>
      <span className="fr-bubble__name t-caption" aria-hidden="true">
        {firstName(profile.name)}
      </span>
    </div>
  );
}
