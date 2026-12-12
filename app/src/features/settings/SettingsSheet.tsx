import { useEffect, useRef, useState } from 'react';
import { ScanLine } from 'lucide-react';
import { useRelay } from '@/lib/relay';
import { useGuest } from '@/state/guest';
import { useCredits } from '@/state/samples';
import { useUi } from '@/state/ui';
import { Button, Sheet, TextField, cx } from '@/ui';
import '@/features/crew/crew.css';
import './settings.css';

export function SettingsSheet() {
  const open = useUi.getState().open;
  const saved = useGuest((s) => s.me.name);
  const url = useRelay((s) => s.url);
  // The app retries every few seconds; only "connected" or "not" is worth reading.
  const connected = useRelay((s) => s.status === 'online');
  const credits = useCredits((s) => s.names);
  const [name, setName] = useState(saved);

  // Saved on every way out: blur, close, back.
  const latest = useRef(name);
  latest.current = name;
  const save = () => {
    const next = latest.current.trim();
    if (next && next !== useGuest.getState().me.name) useGuest.getState().setName(next);
  };
  useEffect(() => save, []);

  const address = url.replace(/^https?:\/\//, '');

  return (
    <Sheet title="Setări">
      <div className="st">
        <TextField value={name} onChange={setName} label="Numele tău" placeholder="Apare lângă pozele tale" autoCapitalize="words" maxLength={24} enterKeyHint="done" onBlur={save} onSubmit={() => (document.activeElement as HTMLElement | null)?.blur()} />
        <section aria-label="Conectare portal">
          <h3 className="t-headline">Conectare portal</h3>
          <p className="st__status" role="status">
            <span className={cx('st__dot', connected && 'is-online')} aria-hidden="true" />
            {connected ? 'Conectat' : 'Neconectat'}
            <span className="st__address t-num truncate">{address}</span>
          </p>
          <Button variant={connected ? 'secondary' : 'primary'} size="lg" block icon={<ScanLine />} onClick={() => open({ kind: 'scan' })}>
            Scanează codul portalului
          </Button>
        </section>
        {credits.length ? (
          <section aria-label="Credite foto">
            <h3 className="t-headline">Credite foto</h3>
            <ul className="st__credits t-footnote t-2">
              {credits.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </section>
        ) : null}
        <p className="t-footnote t-3">Nibi 2, versiune de probă. Pozele rămân pe telefon până le trimiți.</p>
      </div>
    </Sheet>
  );
}
