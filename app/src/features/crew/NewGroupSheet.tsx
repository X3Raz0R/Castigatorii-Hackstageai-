import { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { useCrew } from '@/state/crew';
import { useGuest } from '@/state/guest';
import { isSampleId } from '@/state/samples';
import { useUi } from '@/state/ui';
import { Button, ListRow, Sheet, TextField, cx } from '@/ui';
import { AvatarStack } from './TargetCover';
import './crew.css';

export function NewGroupSheet() {
  const replace = useUi.getState().replace;
  const [needsName] = useState(() => !useGuest.getState().me.name);
  const [group, setGroup] = useState('');
  const [mine, setMine] = useState('');
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set());
  const people = useCrew((s) => s.people);
  // Demo people would never receive anything.
  const friends = useMemo(
    () =>
      Object.values(people)
        .filter((p) => !isSampleId(p.id))
        .sort((a, b) => a.name.localeCompare(b.name, 'ro')),
    [people],
  );
  const ok = group.trim().length > 0 && (!needsName || mine.trim().length > 0);

  const toggle = (id: string) =>
    setChosen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const create = () => {
    if (!ok) return;
    if (needsName) useGuest.getState().setName(mine);
    const g = useCrew.getState().createGroup(group, [...chosen]);
    replace({ kind: 'invite', groupId: g.id });
  };

  return (
    <Sheet
      title="Grup nou"
      footer={
        <div className="cw-actions">
          <Button size="lg" block disabled={!ok} onClick={create}>
            Creează grupul
          </Button>
          <Button variant="ghost" block className="cw-quiet" onClick={() => replace({ kind: 'scan' })}>
            Am primit un cod
          </Button>
        </div>
      }
    >
      <div className="cw-fields">
        <TextField value={group} onChange={setGroup} label="Numele grupului" placeholder="Gașca de plajă" autoCapitalize="sentences" autoFocus maxLength={32} enterKeyHint={needsName ? 'next' : 'done'} onSubmit={create} />
        {needsName ? (
          <TextField value={mine} onChange={setMine} label="Numele tău" placeholder="Cum te știu prietenii" autoCapitalize="words" maxLength={24} enterKeyHint="done" onSubmit={create} />
        ) : null}
      </div>
      {friends.length ? (
        <section className="cw-pick" aria-label="Cine intră">
          <h3 className="t-headline">Cine intră</h3>
          <div role="listbox" aria-multiselectable="true" aria-label="Prieteni în grup" className="cw-list">
            {friends.map((p) => {
              const on = chosen.has(p.id);
              return (
                <div key={p.id} role="option" aria-selected={on} className="cw-option">
                  <ListRow
                    leading={<AvatarStack guests={[p]} />}
                    title={p.name || 'Prieten'}
                    chevron={false}
                    value={<span className={cx('cw-tick', on && 'is-on')}>{on ? <Check size={16} strokeWidth={3} aria-hidden="true" /> : null}</span>}
                    className={cx(on && 'is-on')}
                    onPress={() => toggle(p.id)}
                  />
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <Button variant="ghost" block className="cw-quiet" onClick={() => replace({ kind: 'myCode' })}>
          Adaugă prieteni întâi
        </Button>
      )}
    </Sheet>
  );
}
