import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { targetKey } from '@shared/v2';
import type { Target } from '@shared/v2';
import { Check, Plus } from 'lucide-react';
import { countRo } from '@/features/albums/layout';
import { useCrew } from '@/state/crew';
import { useGuest } from '@/state/guest';
import { useUi } from '@/state/ui';
import { ListRow, Sheet, cx } from '@/ui';
import { AvatarStack, useMembers } from './TargetCover';
import './crew.css';

/** "Pentru": who the next shot is for. Choosing closes it. */
export function TargetSheet() {
  const { close, replace } = useUi.getState();
  const me = useGuest((s) => s.me);
  const target = useCrew((s) => s.target);
  const groups = useCrew((s) => s.groups);
  const people = useCrew((s) => s.people);
  const friends = useMemo(() => Object.values(people).sort((a, b) => a.name.localeCompare(b.name, 'ro')), [people]);
  const selected = targetKey(target);

  const row = (t: Target, leading: ReactNode, title: string, subtitle?: string) => {
    const on = targetKey(t) === selected;
    return (
      <div key={targetKey(t)} role="option" aria-selected={on} className="cw-option">
        <ListRow
          leading={leading}
          title={title}
          subtitle={subtitle}
          chevron={false}
          value={on ? <Check className="cw-check" size={22} strokeWidth={2.6} aria-hidden="true" /> : undefined}
          className={cx(on && 'is-on')}
          onPress={() => {
            useCrew.getState().setTarget(t);
            close();
          }}
        />
      </div>
    );
  };

  return (
    <Sheet title="Pentru" padded={false} detents={friends.length + groups.length > 6 ? ['62%', '92%'] : ['auto']}>
      <div className="cw-list">
      <div role="listbox" aria-label="Pentru cine e următoarea poză">
        {row({ kind: 'me' }, <AvatarStack guests={[me]} />, 'Doar eu', 'Rămâne pe telefonul tău')}
        {groups.map((g) => row({ kind: 'group', id: g.id }, <GroupFaces id={g.id} />, g.name, countRo(g.memberIds.length, 'om', 'oameni')))}
        {friends.map((p) => row({ kind: 'person', id: p.id }, <AvatarStack guests={[p]} />, p.name || 'Prieten'))}
      </div>
      <ListRow
        leading={
          <span className="cw-plus" aria-hidden="true">
            <Plus size={22} strokeWidth={2} />
          </span>
        }
        title="Grup nou"
        chevron={false}
        onPress={() => replace({ kind: 'newGroup' })}
      />
      </div>
    </Sheet>
  );
}

function GroupFaces({ id }: { id: string }) {
  return <AvatarStack guests={useMembers(id)} />;
}
