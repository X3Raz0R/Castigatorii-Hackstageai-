import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, useIsPresent } from 'motion/react';
import { openLink, parseLink } from '@/lib/deepLinks';
import { QrScanner } from '@/lib/qr';
import { onRelay, normaliseRelayUrl, useRelay } from '@/lib/relay';
import { useCrew } from '@/state/crew';
import { useGuest } from '@/state/guest';
import { useUi } from '@/state/ui';
import { Button, Screen, TextField } from '@/ui';
import { readTyped } from './links';
import { NameSheet } from './NameSheet';
import './crew.css';

/** How long a join may take before we say what is wrong. */
const PATIENCE_MS = 6000;

/** Portal and group codes, from the camera or typed. Closes by itself when it worked. */
export function ScanScreen() {
  const { close, toast } = useUi.getState();
  const present = useIsPresent();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [joining, setJoining] = useState<string | null>(null);
  const [askName, setAskName] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  useEffect(() => {
    if (!joining || !present) return;
    const done = () => {
      clearTimeout(timer.current);
      setJoining(null);
      if (useGuest.getState().me.name) close();
      else setAskName(true);
    };
    let found = false;
    const check = () => {
      const g = useCrew.getState().groups.find((x) => x.code === joining);
      if (!g || found) return found;
      // `setTarget` below notifies this very listener.
      found = true;
      useCrew.getState().setTarget({ kind: 'group', id: g.id });
      done();
      return true;
    };
    if (check()) return;
    const offCrew = useCrew.subscribe(check);
    const offRelay = onRelay((m) => {
      if (m.t !== 'group.notFound') return;
      clearTimeout(timer.current);
      setJoining(null);
    });
    timer.current = setTimeout(() => {
      setJoining(null);
      setError(useRelay.getState().status === 'online' ? 'Grupul nu răspunde. Cere un cod nou.' : 'Nu ajung la portal. Verifică dacă ești pe aceeași rețea Wi-Fi.');
    }, PATIENCE_MS);
    return () => {
      offCrew();
      offRelay();
      clearTimeout(timer.current);
    };
  }, [joining, present]);

  const follow = (payload: string) => {
    setError('');
    const link = parseLink(payload);
    if (!link || !openLink(payload)) {
      setError('Codul acesta nu e de la Nibi.');
      return;
    }
    if (link.kind === 'group') setJoining(link.code);
    else close();
  };

  const submit = () => {
    const typed = readTyped(text);
    if (!typed) setError('Scrie un cod de grup sau adresa portalului.');
    else if (typed.kind === 'link') follow(typed.link);
    else {
      const url = normaliseRelayUrl(typed.address);
      if (!url) {
        setError('Adresa nu e bună. Exemplu: 192.168.137.1');
        return;
      }
      useRelay.getState().setUrl(url);
      toast('Mă conectez la portal');
      close();
    }
  };

  return (
    <Screen title="Scanează" largeTitle={false} variant="cover">
      <div className="cw-scan">
        {present ? (
          <QrScanner onResult={follow} busy={joining !== null} paused={askName} hint="Codul de pe portal sau de la un prieten" />
        ) : (
          // Sliding away: the main camera needs the phone's camera back now.
          <div className="qr-scan r-28" />
        )}
        <TextField
          label="Sau scrie codul"
          value={text}
          onChange={(v) => {
            setText(v);
            setError('');
          }}
          placeholder="Cod de grup sau adresa portalului"
          autoCapitalize="characters"
          enterKeyHint="go"
          error={error || undefined}
          onSubmit={submit}
        />
        <Button size="lg" block busy={joining !== null} disabled={!text.trim()} onClick={submit}>
          Continuă
        </Button>
      </div>
      <AnimatePresence>{askName ? <NameSheet key="name" onDone={close} onClose={close} /> : null}</AnimatePresence>
    </Screen>
  );
}
