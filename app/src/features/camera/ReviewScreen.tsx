import { useEffect, useRef, useState } from 'react';
import type { Shot } from '@shared/v2';
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { ArrowUpFromLine, RotateCcw, X } from 'lucide-react';
import { DoubleFrame } from '@/features/albums/DoubleFrame';
import { FullBleed } from '@/features/albums/FullBleed';
import { NameSheet } from '@/features/crew/NameSheet';
import { gateById } from '@/data/gates';
import { useRelay } from '@/lib/relay';
import { targetName } from '@/state/crew';
import { useGuest } from '@/state/guest';
import { useNearbyPortal } from '@/state/nearby';
import { useShots } from '@/state/shots';
import { useUi } from '@/state/ui';
import { Button, haptic, reducedTween, spring, useViewportHeight } from '@/ui';
import './review.css';

type Next = 'send' | 'throw';

function patch(id: string, change: Partial<Shot>): void {
  useShots.setState((s) => ({ shots: s.shots.map((x) => (x.id === id ? { ...x, ...change } : x)) }));
}

/** Right after the shutter: send it, throw it, or take it again. Already saved at this point. */
export function ReviewScreen({ shotId }: { shotId: string }) {
  const { close, replace, toast } = useUi.getState();
  const live = useShots((s) => s.shots.find((x) => x.id === shotId));
  // Retake deletes the shot while this screen is still fading out.
  const kept = useRef(live);
  if (live) kept.current = live;
  const shot = kept.current;
  const [naming, setNaming] = useState<Next | null>(null);
  const h = useViewportHeight();
  const reduced = useReducedMotion();
  const near = useNearbyPortal();
  const y = useMotionValue(0);
  const controls = useTransform(y, [-160, 0], [0, 1]);

  useEffect(() => {
    if (!shot) close();
  }, []);
  if (!shot) return null;

  const forMe = shot.target.kind === 'me';
  const to = targetName(shot.target);

  /** False when the name has to be asked first. */
  const go = (next: Next): boolean => {
    const me = useGuest.getState().me;
    if (!forMe && !me.name) {
      setNaming(next);
      return false;
    }
    if (!shot.authorName && me.name) patch(shot.id, { authorName: me.name });
    // "Pentru" holds for a throw as well: the group gets every shot made for it.
    useShots.getState().share(shot.id);
    if (next === 'throw') {
      replace({ kind: 'throw', shotId: shot.id, gateId: near?.gateId ?? '' });
      return true;
    }
    haptic('success');
    const what = shot.media === 'video' ? 'Videoul' : 'Poza';
    if (forMe) toast(shot.media === 'video' ? 'Video salvat' : 'Poză salvată', 'ok');
    else if (useRelay.getState().status === 'online') toast(`Trimis la ${to}`, 'ok');
    else toast(`Fără conexiune. ${what} pleacă la ${to} când te conectezi.`);
    close();
    return true;
  };

  /** Leaving without sending keeps it for me only, so a group album never shows what the group did not get. */
  const leave = () => {
    if (!forMe) patch(shot.id, { target: { kind: 'me' } });
    toast(shot.media === 'video' ? 'Păstrat doar pentru tine' : 'Păstrată doar pentru tine');
    close();
  };

  const retake = () => {
    close();
    useShots.getState().remove(shot.id);
  };

  return (
    <FullBleed onBack={leave} label={shot.media === 'video' ? 'Videoul făcut' : 'Poza făcută'} className="rv">
      <motion.div
        className="rv-photo"
        style={{ y }}
        drag="y"
        dragMomentum={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 1, bottom: 0.12 }}
        onDragEnd={(_, info) => {
          if (info.offset.y < -h * 0.18 || (info.offset.y < -40 && info.velocity.y < -500)) {
            haptic('medium');
            // The throw screen takes over from here; do not pull the photo back down.
            if (go('throw')) return;
          }
          animate(y, 0, reduced ? reducedTween : spring);
        }}
      >
        <DoubleFrame shot={shot} active={!naming} asTaken onPlace={(insetAt) => patch(shot.id, { insetAt })} />
      </motion.div>

      <motion.div className="rv-top" style={{ opacity: controls }}>
        <button type="button" className="rv-close" aria-label="Închide" onClick={leave}>
          <X size={28} strokeWidth={1.5} />
        </button>
      </motion.div>

      <motion.div className="rv-deck" style={{ opacity: controls }}>
        <div className="rv-row">
          <Button variant="secondary" size="lg" className="rv-soft rv-again" icon={<RotateCcw />} aria-label="Refă" onClick={retake} />
          <Button variant="secondary" size="lg" className="rv-soft rv-throw" icon={near ? undefined : <ArrowUpFromLine />} onClick={() => go('throw')}>
            {near ? `Aruncă pe Portal ${gateById(near.gateId)?.name ?? ''}` : 'Aruncă pe portal'}
          </Button>
        </div>
        <Button size="lg" block onClick={() => go('send')}>
          {forMe ? 'Păstrează' : `Trimite la ${to}`}
        </Button>
      </motion.div>

      <AnimatePresence>
        {naming ? (
          <NameSheet
            key="name"
            onClose={() => setNaming(null)}
            onDone={() => {
              const next = naming;
              setNaming(null);
              go(next);
            }}
          />
        ) : null}
      </AnimatePresence>
    </FullBleed>
  );
}
