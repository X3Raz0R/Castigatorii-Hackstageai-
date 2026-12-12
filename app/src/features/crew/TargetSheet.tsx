import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { targetKey } from '@shared/v2';
import type { Target } from '@shared/v2';
import { Check, Plus, UserRoundPlus } from 'lucide-react';
import { countRo } from '@/features/albums/layout';
import { useCrew } from '@/state/crew';
import { useGuest } from '@/state/guest';
import { isSampleId } from '@/state/samples';
import { useUi } from '@/state/ui';
import { Button, ListRow, Sheet, cx } from '@/ui';
import { AvatarStack, RoundFace, useMembers } from './TargetCover';
import './crew.css';

/** "Pentru": who the next shot is for. Choosing closes it. */
export function TargetSheet() {
  const { close, replace } = useUi.getState();
  const me = useGuest((s) => s.me);
  const target = useCrew((s) => s.target);
  const everyGroup = useCrew((s) => s.groups);
  const people = useCrew((s) => s.people);
  // Demo groups and people are only for looking at: nothing sent to them would arrive.
  const groups = useMemo(() => everyGroup.filter((g) => !g.sample), [everyGroup]);
  const friends = useMemo(
    () =>
      Object.values(people)
        .filter((p) => !isSampleId(p.id))
        .sort((a, b) => a.name.localeCompare(b.name, 'ro')),
    [people],
  );
  const alone = groups.length === 0 && friends.length === 0;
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
      <div className={cx('cw-list', alone && 'is-alone')}>
      <div role="listbox" aria-label="Pentru cine e următoarea poză">
        {row({ kind: 'me' }, <AvatarStack guests={[me]} />, 'Doar eu', 'Rămâne pe telefonul tău')}
        {groups.map((g) => row({ kind: 'group', id: g.id }, <GroupFaces id={g.id} />, g.name, countRo(g.memberIds.length, 'om', 'oameni')))}
        {friends.map((p) => row({ kind: 'person', id: p.id }, <AvatarStack guests={[p]} />, p.name || 'Prieten'))}
      </div>
      {alone ? (
        <div className="cw-start">
          <span className="cw-seats" aria-hidden="true">
            <span className="cw-seat" />
            <RoundFace guest={me} size={76} />
            <span className="cw-seat" />
          </span>
          <h3 className="t-headline">Pozele voastre, la un loc</h3>
          <p className="t-callout t-2">Fă un grup și arată-le prietenilor codul. Ce trimiți în grup ajunge la toți.</p>
          <div className="cw-actions">
            <Button size="lg" block icon={<Plus />} onClick={() => replace({ kind: 'newGroup' })}>
              Grup nou
            </Button>
            <Button variant="ghost" block className="cw-quiet" icon={<UserRoundPlus />} onClick={() => replace({ kind: 'myCode' })}>
              Adaugă prieten
            </Button>
            <Button variant="ghost" block className="cw-quiet" onClick={() => replace({ kind: 'scan' })}>
              Am primit un cod
            </Button>
          </div>
        </div>
      ) : (
        <>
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
          <ListRow
            leading={
              <span className="cw-plus" aria-hidden="true">
                <UserRoundPlus size={20} strokeWidth={2} />
              </span>
            }
            title="Adaugă prieten"
            chevron={false}
            onPress={() => replace({ kind: 'myCode' })}
          />
        </>
      )}
      </div>
    </Sheet>
  );
}

function GroupFaces({ id }: { id: string }) {
  return <AvatarStack guests={useMembers(id)} />;
}
