import type { CSSProperties } from 'react';
import { DoorOpen, Users, Video } from 'lucide-react';
import type { Gate } from '@shared/contracts';
import { useStrings } from '@/lib/i18n';
import { cx } from '@/ui';
import { strings } from './strings';
import './portal.css';

export interface GateBubbleProps {
  gate: Gate;
  selected: boolean;
}

/**
 * Map marker for a gate: a small portal ring in the gate colour.
 *
 * The element is exactly 44×44 and centred on the ring, so anchor the marker
 * at its centre; the name hangs below without affecting the box.
 * Entrances stand on a threshold and show a door, meeting points show people,
 * and the one callable gate has a camera, a live dot and a slow pulse.
 */
export function GateBubble({ gate, selected }: GateBubbleProps) {
  const t = useStrings(strings);
  const Icon = gate.callable ? Video : gate.role === 'entrance' ? DoorOpen : Users;
  const role = t.role[gate.role];
  return (
    <div
      className={cx('pt-bubble', `pt-bubble--${gate.role}`, gate.callable && 'pt-bubble--live', selected && 'is-selected')}
      style={{ '--gate': gate.color } as CSSProperties}
      role="img"
      aria-label={gate.callable ? t.bubbleAriaLive(gate.name, role) : t.bubbleAria(gate.name, role)}
      data-selected={selected}
    >
      {gate.callable ? <span className="pt-bubble__pulse" aria-hidden="true" /> : null}
      <span className="pt-bubble__ring" aria-hidden="true">
        <Icon size={15} strokeWidth={2.4} />
      </span>
      {gate.callable ? <span className="pt-bubble__live" aria-hidden="true" /> : null}
      <span className="pt-bubble__label t-footnote truncate" aria-hidden="true">
        {gate.name}
      </span>
    </div>
  );
}
