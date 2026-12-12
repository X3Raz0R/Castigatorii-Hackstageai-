import { useState } from 'react';
import { useCrew } from '@/state/crew';
import { useGuest } from '@/state/guest';
import { useUi } from '@/state/ui';
import { Button, Sheet, TextField } from '@/ui';
import './crew.css';

export function NewGroupSheet() {
  const replace = useUi.getState().replace;
  const [needsName] = useState(() => !useGuest.getState().me.name);
  const [group, setGroup] = useState('');
  const [mine, setMine] = useState('');
  const ok = group.trim().length > 0 && (!needsName || mine.trim().length > 0);

  const create = () => {
    if (!ok) return;
    if (needsName) useGuest.getState().setName(mine);
    const g = useCrew.getState().createGroup(group);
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
    </Sheet>
  );
}
