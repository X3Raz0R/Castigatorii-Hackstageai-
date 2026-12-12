import { useState } from 'react';
import { useGuest } from '@/state/guest';
import { Button, Sheet, TextField } from '@/ui';
import './crew.css';

/** Asked once, the first time somebody else will see who you are. */
export function NameSheet({ onDone, onClose }: { onDone(): void; onClose(): void }) {
  const [name, setName] = useState('');
  const ok = name.trim().length > 0;
  const submit = () => {
    if (!ok) return;
    useGuest.getState().setName(name);
    onDone();
  };
  return (
    <Sheet
      title="Cum te cheamă?"
      subtitle="Numele apare lângă pozele tale."
      onClose={onClose}
      footer={
        <Button size="lg" block disabled={!ok} onClick={submit}>
          Continuă
        </Button>
      }
    >
      <TextField value={name} onChange={setName} ariaLabel="Numele tău" placeholder="Numele tău" autoCapitalize="words" autoFocus maxLength={24} enterKeyHint="done" onSubmit={submit} />
    </Sheet>
  );
}
