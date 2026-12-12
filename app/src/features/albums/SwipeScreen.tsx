import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { targetKey } from '@shared/v2';
import type { Shot, Target } from '@shared/v2';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import type { MotionValue } from 'motion/react';
import { Check, ChevronLeft, Plus } from 'lucide-react';
import { RoundFace, TargetCover } from '@/features/crew/TargetCover';
import { targetName, useCrew } from '@/state/crew';
import { useGuest } from '@/state/guest';
import { isSampleId } from '@/state/samples';
import { useRelay } from '@/lib/relay';
import { MissingMedia, isUnseen, useShots } from '@/state/shots';
import { useUi } from '@/state/ui';
import { Button, EmptyState, IconButton, cx, haptic, reducedTween, spring, useViewportWidth } from '@/ui';
import { FullBleed } from './FullBleed';
import { MiniInset } from './InsetSquare';
import { ShotImage } from './ShotImage';
import './albums.css';

/** Past this, a released card leaves. */
const THROW_PX = 110;
const FLICK_SPEED = 600;

type Dir = 1 | -1;

/** "Nevăzute": my "Doar eu" photos one at a time; right sends to the chosen people, left keeps them mine. */
export function SwipeScreen() {
  const { close, open, toast } = useUi.getState();
  // Taken once: the deck must not reshuffle while photos leave the folder.
  const [deck] = useState<Shot[]>(() => {
    const { shots, sorted } = useShots.getState();
    const myId = useGuest.getState().me.id;
    return shots.filter((s) => isUnseen(s, myId, sorted));
  });
  const [at, setAt] = useState(0);
  const busy = useRef(false);
  const x = useMotionValue(0);
  const w = useViewportWidth();
  const reduced = useReducedMotion();
  const tween = reduced ? reducedTween : spring;

  const groups = useCrew((s) => s.groups);
  const people = useCrew((s) => s.people);
  const recipients = useMemo<Target[]>(
    () => [
      ...groups.filter((g) => !g.sample).map((g): Target => ({ kind: 'group', id: g.id })),
      ...Object.values(people)
        .filter((p) => !isSampleId(p.id))
        .map((p): Target => ({ kind: 'person', id: p.id })),
    ],
    [groups, people],
  );
  const [picked, setPicked] = useState<string[]>(() => {
    const t = useCrew.getState().target;
    return t.kind === 'me' ? [] : [targetKey(t)];
  });
  const chosen = recipients.filter((t) => picked.includes(targetKey(t)));
  const sendLabel = chosen.length === 1 ? `la ${targetName(chosen[0], { groups, people })}` : `la ${chosen.length}`;

  // The next card starts centred; set after the render that swapped cards so the old one never jumps back.
  useLayoutEffect(() => {
    x.set(0);
  }, [at]);

  const shot = deck[at];

  const decide = async (dir: Dir, velocity = 0) => {
    if (!shot || busy.current) return;
    if (dir === 1 && !chosen.length) {
      haptic('warning');
      toast('Alege întâi pentru cine', 'warn');
      void animate(x, 0, tween);
      return;
    }
    busy.current = true;
    const targets = chosen;
    const job = dir === 1 ? useShots.getState().sendTo(shot.id, targets) : Promise.resolve(useShots.getState().keep(shot.id));
    await animate(x, dir * w * 1.3, reduced ? reducedTween : { ...spring, velocity });
    try {
      await job;
      if (dir === 1) {
        haptic('success');
        // Offline it only waits in the outbox: do not say it arrived.
        toast(useRelay.getState().status === 'online' ? `Trimisă ${sendLabel}` : `Pleacă ${sendLabel} când ai legătură`, 'ok');
      } else haptic('light');
    } catch (err) {
      console.warn('[nibi] send from Nevăzute failed', err);
      if (err instanceof MissingMedia) {
        // The file is gone: it can never be sent, so it must not stay in the folder forever.
        useShots.getState().keep(shot.id);
        toast('Poza nu mai e pe telefon. A rămas doar a ta.', 'error');
      } else toast('Nu am putut trimite poza. O găsești tot în Nevăzute.', 'error'); // a storage hiccup: it stays unseen
    }
    busy.current = false;
    setAt((i) => i + 1);
  };

  const decideRef = useRef(decide);
  decideRef.current = decide;
  const onTop = useUi((s) => s.overlays[s.overlays.length - 1]?.kind === 'swipe');

  useEffect(() => {
    if (!onTop) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'ArrowRight') void decideRef.current(1);
      else if (e.key === 'ArrowLeft') void decideRef.current(-1);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onTop]);

  const toggle = (t: Target) => {
    haptic('selection');
    const key = targetKey(t);
    setPicked((p) => (p.includes(key) ? p.filter((k) => k !== key) : [...p, key]));
  };

  return (
    <FullBleed onBack={close} label="Nevăzute" className="sw">
      <header className="sw__top">
        <IconButton label="Înapoi" variant="plain" onClick={close}>
          <ChevronLeft size={28} strokeWidth={2} />
        </IconButton>
        <div className="sw__title">
          <p className="t-headline">Nevăzute</p>
          {shot ? (
            <p className="t-footnote t-num t-2">
              {at + 1} din {deck.length}
            </p>
          ) : null}
        </div>
        <span aria-hidden="true" />
      </header>

      {shot ? (
        <>
          <div className="sw__deck">
            {deck[at + 1] ? <Card key={deck[at + 1].id} shot={deck[at + 1]} x={x} behind /> : null}
            <Card
              key={shot.id}
              shot={shot}
              x={x}
              onRelease={(offset, velocity) => {
                // Grabbed while it was flying out: it is already decided, do not bring it back.
                if (busy.current) return;
                const flick = Math.abs(velocity) > FLICK_SPEED && Math.sign(velocity) === Math.sign(offset);
                if (Math.abs(offset) > THROW_PX || flick) void decide(offset > 0 ? 1 : -1, velocity);
                else void animate(x, 0, tween);
              }}
            />
          </div>

          <section className="sw__for" aria-label="Pentru cine">
            <p className="t-footnote t-2 sw__label">Pentru cine</p>
            {recipients.length ? (
              <div className="sw__row">
                {recipients.map((t) => (
                  <Recipient key={targetKey(t)} target={t} on={picked.includes(targetKey(t))} onToggle={() => toggle(t)} />
                ))}
                <button type="button" className="sw__who" onClick={() => open({ kind: 'myCode' })}>
                  <span className="sw__face sw__face--add">
                    <Plus size={24} strokeWidth={2} />
                  </span>
                  <span className="sw__name t-footnote truncate">Prieten nou</span>
                </button>
              </div>
            ) : (
              <div className="sw__nobody">
                <p className="t-callout t-2">Încă nu ai cui trimite.</p>
                <Button variant="secondary" size="sm" icon={<Plus />} onClick={() => open({ kind: 'myCode' })}>
                  Prieten nou
                </Button>
              </div>
            )}
          </section>

          <footer className="sw__actions">
            <Button variant="secondary" size="lg" onClick={() => void decide(-1)}>
              Doar eu
            </Button>
            <Button size="lg" disabled={!chosen.length} onClick={() => void decide(1)}>
              <span className="truncate">{chosen.length ? `Trimite ${sendLabel}` : 'Trimite'}</span>
            </Button>
          </footer>
        </>
      ) : (
        <EmptyState
          className="sw__end"
          title="Gata, le-ai văzut pe toate"
          action={
            <Button size="lg" onClick={close}>
              Înapoi la albume
            </Button>
          }
        />
      )}
    </FullBleed>
  );
}

function Card({
  shot,
  x,
  behind = false,
  onRelease,
}: {
  shot: Shot;
  x: MotionValue<number>;
  behind?: boolean;
  onRelease?(offset: number, velocity: number): void;
}) {
  const rotate = useTransform(x, [-200, 0, 200], [-6, 0, 6]);
  const send = useTransform(x, [21, THROW_PX], [0, 1]);
  const keep = useTransform(x, [-THROW_PX, -21], [1, 0]);
  // The next card grows into place as the top one leaves.
  const scale = useTransform(x, [-THROW_PX, 0, THROW_PX], [1, 0.94, 1]);
  const style = { '--ar': shot.w / shot.h } as CSSProperties;

  const art = (
    <>
      <ShotImage shot={shot} eager />
      {shot.double ? <MiniInset shot={shot} eager /> : null}
    </>
  );

  if (behind) {
    return (
      <motion.div className="sw__card squircle is-behind" style={{ ...style, scale }} aria-hidden="true">
        {art}
      </motion.div>
    );
  }
  return (
    <motion.div
      className="sw__card squircle"
      style={{ ...style, x, rotate }}
      drag="x"
      dragMomentum={false}
      onDragEnd={(_, info) => onRelease?.(info.offset.x, info.velocity.x)}
    >
      {art}
      <motion.span className="sw__stamp sw__stamp--send t-headline" style={{ opacity: send }} aria-hidden="true">
        Trimite
      </motion.span>
      <motion.span className="sw__stamp sw__stamp--keep t-headline" style={{ opacity: keep }} aria-hidden="true">
        Doar eu
      </motion.span>
    </motion.div>
  );
}

function Recipient({ target, on, onToggle }: { target: Target; on: boolean; onToggle(): void }) {
  const person = useCrew((s) => (target.kind === 'person' ? s.people[target.id] : undefined));
  const name = useCrew((s) => targetName(target, s));
  return (
    <button type="button" className={cx('sw__who', on && 'is-on')} aria-pressed={on} onClick={onToggle}>
      <span className="sw__face">
        <span className="sw__clip">{person ? <RoundFace guest={person} size={55} /> : <TargetCover target={target} />}</span>
        {on ? (
          <span className="sw__check" aria-hidden="true">
            <Check size={13} strokeWidth={3} />
          </span>
        ) : null}
      </span>
      <span className="sw__name t-footnote truncate">{name}</span>
    </button>
  );
}
