import { useEffect, useRef, useState } from 'react';
import { canThrowAt } from '@shared/v2';
import { AnimatePresence, motion, useIsPresent } from 'motion/react';
import { Check } from 'lucide-react';
import { followLink, parseLink, portalName, reachRelay } from '@/lib/deepLinks';
import type { NibiLink } from '@/lib/deepLinks';
import { QrScanner } from '@/lib/qr';
import { normaliseRelayUrl, onRelay } from '@/lib/relay';
import { useCrew } from '@/state/crew';
import { useGuest } from '@/state/guest';
import { useUi } from '@/state/ui';
import { Button, Screen, TextField, haptic, spring } from '@/ui';
import { readTyped } from './links';
import { NameSheet } from './NameSheet';
import './crew.css';

/** Connected to the relay, yet no word about the group for this long. */
const ANSWER_MS = 6000;
/** Long enough to read "Ești la Portal Golf". */
const DONE_MS = 1500;

/** Portal, group and friend codes, from the camera or typed. Closes by itself when it worked. */
export function ScanScreen() {
  const close = useUi.getState().close;
  const present = useIsPresent();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  /** What we are waiting for, in words. */
  const [busy, setBusy] = useState('');
  const [done, setDone] = useState<{ title: string; body: string } | null>(null);
  const [askName, setAskName] = useState(false);
  /** The last good link, to try again without aiming at the code once more. */
  const [last, setLast] = useState('');
  /** Nothing may happen to the screen underneath once this one is on its way out. */
  const here = useRef(true);
  here.current = present;
  useEffect(() => () => void (here.current = false), []);

  useEffect(() => {
    if (!done || askName || !present) return;
    const timer = setTimeout(close, DONE_MS);
    return () => clearTimeout(timer);
  }, [done, askName, present]);

  const fail = (why: string) => {
    haptic('warning');
    setBusy('');
    setError(why);
  };

  const connect = async (go: Promise<string | null>, title: string, body: string) => {
    const problem = await go;
    if (!here.current) return;
    if (problem) return fail(problem);
    haptic('success');
    setBusy('');
    setDone({ title, body });
  };

  const enter = async (link: NibiLink & { kind: 'group' }) => {
    const answered = groupAnswer(link.code);
    const problem = await followLink(link);
    if (!here.current) return answered.stop();
    if (problem) {
      answered.stop();
      return fail(problem);
    }
    const name = await answered.name;
    if (!here.current) return;
    if (name === null) return fail('Codul nu mai e bun. Cere-i prietenului codul nou.');
    haptic('success');
    setBusy('');
    setDone({ title: `Ești în ${name}`, body: 'Următoarea poză ajunge la ei.' });
    if (!useGuest.getState().me.name) setAskName(true);
  };

  const befriend = async (link: NibiLink & { kind: 'friend' }) => {
    const answered = friendAnswer(link.id);
    const problem = await followLink(link);
    if (!here.current) return answered.stop();
    if (problem) {
      answered.stop();
      return fail(problem);
    }
    const name = await answered.name;
    if (!here.current) return;
    if (name === null) return fail('Codul prietenului nu mai e bun. Cere-i să ți-l arate din nou.');
    haptic('success');
    setBusy('');
    setDone({ title: name ? `Ești prieten cu ${name}` : 'Aveți un prieten nou', body: 'Acum îi poți trimite poze.' });
    if (!useGuest.getState().me.name) setAskName(true);
  };

  /** False for a code that is not ours. */
  const follow = (payload: string): boolean => {
    const link = parseLink(payload);
    setLast(link ? payload : '');
    if (!link) {
      setError('Codul acesta nu e de la Nibi. Caută-l pe cel de pe portal sau de la un prieten.');
      return false;
    }
    setError('');
    if (link.kind === 'portal') {
      setBusy(`Mă conectez la ${portalName(link.gateId)}`);
      // Photos go only to the wall; the other portals are played with or looked into.
      void connect(followLink(link), `Ești la ${portalName(link.gateId)}`, canThrowAt(link.gateId) ? 'Acum poți arunca poze pe el.' : 'Pozele se aruncă pe Zidul de poze.');
    } else if (link.kind === 'friend') {
      setBusy('Adaug prietenul');
      void befriend(link);
    } else {
      setBusy('Intru în grup');
      void enter(link);
    }
    return true;
  };

  const submit = () => {
    const typed = readTyped(text);
    if (!typed) setError('Scrie un cod de grup sau adresa portalului.');
    else if (typed.kind === 'link') follow(typed.link);
    else {
      const url = normaliseRelayUrl(typed.address);
      if (!url) return setError('Adresa nu e bună. Exemplu: 192.168.137.1');
      setError('');
      setBusy('Mă conectez la portal');
      void connect(reachRelay(url), 'Conectat la portal', 'Acum poți arunca poze pe Zidul de poze.');
    }
  };

  return (
    <Screen title="Scanează" largeTitle={false} variant="cover">
      <div className="cw-scan">
        {done ? (
          <button type="button" className="qr-scan r-28 cw-done" onClick={close}>
            <motion.span className="cw-done__mark" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={spring} aria-hidden="true">
              <Check size={44} strokeWidth={2.6} />
            </motion.span>
            <span className="t-title" role="status">
              {done.title}
            </span>
            <span className="t-callout t-2">{done.body}</span>
          </button>
        ) : present ? (
          <QrScanner onResult={follow} busy={!!busy} hint={busy || 'Codul de pe portal, al unui grup sau al unui prieten'} />
        ) : (
          // Sliding away: the main camera needs the phone's camera back now.
          <div className="qr-scan r-28" />
        )}
        {done ? null : (
          <>
            {error ? (
              <div className="cw-scan__error">
                <p className="t-callout" role="alert">
                  {error}
                </p>
                {last ? (
                  <Button size="sm" variant="secondary" onClick={() => follow(last)}>
                    Încearcă din nou
                  </Button>
                ) : null}
              </div>
            ) : null}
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
              onSubmit={submit}
            />
            <Button size="lg" block busy={!!busy} disabled={!text.trim()} onClick={submit}>
              Continuă
            </Button>
          </>
        )}
      </div>
      <AnimatePresence>{askName ? <NameSheet key="name" onDone={() => setAskName(false)} onClose={() => setAskName(false)} /> : null}</AnimatePresence>
    </Screen>
  );
}

/** The group's name once the relay lets me in (`crew` then aims the next photo at it), null when it does not. */
function groupAnswer(code: string): { name: Promise<string | null>; stop(): void } {
  const find = () => useCrew.getState().groups.find((g) => g.code === code && !g.sample);
  let stop = () => {};
  const name = new Promise<string | null>((resolve) => {
    let timer: ReturnType<typeof setTimeout>;
    const end = (value: string | null) => {
      clearTimeout(timer);
      off();
      resolve(value);
    };
    const off = onRelay((m) => {
      if (m.t === 'welcome') {
        clearTimeout(timer);
        timer = setTimeout(() => end(null), ANSWER_MS);
      } else if (m.t === 'group' && m.group.code === code) {
        useCrew.getState().setTarget({ kind: 'group', id: m.group.id });
        end(m.group.name);
      } else if (m.t === 'group.notFound' && m.code === code) end(null);
    });
    timer = setTimeout(() => end(find()?.name ?? null), 2 * ANSWER_MS);
    stop = () => end(null);
  });
  return { name, stop: () => stop() };
}

/** The friend's name once the relay answers ('' when they have none yet), null when the code is not good. */
function friendAnswer(id: string): { name: Promise<string | null>; stop(): void } {
  let stop = () => {};
  const name = new Promise<string | null>((resolve) => {
    let timer: ReturnType<typeof setTimeout>;
    const end = (value: string | null) => {
      clearTimeout(timer);
      off();
      resolve(value);
    };
    const off = onRelay((m) => {
      if (m.t === 'welcome') {
        clearTimeout(timer);
        timer = setTimeout(() => end(null), ANSWER_MS);
      } else if (m.t === 'friend' && m.guest.id === id) end(m.guest.name);
      else if (m.t === 'friend.notFound' && m.id === id) end(null);
    });
    timer = setTimeout(() => end(useCrew.getState().people[id]?.name ?? null), 2 * ANSWER_MS);
    stop = () => end(null);
  });
  return { name, stop: () => stop() };
}
