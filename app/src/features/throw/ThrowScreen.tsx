import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { AnimatePresence, animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { gateById } from '@/data/gates';
import { FullBleed } from '@/features/albums/FullBleed';
import { ShotImage } from '@/features/albums/ShotImage';
import { useUi } from '@/state/ui';
import { Button, haptic, reducedTween, spring, useViewportHeight, useViewportWidth } from '@/ui';
import { swipeSpeed } from './gesture';
import { useFlick, useMotionPermission } from './useFlick';
import { useThrow } from './useThrow';
import type { ThrowPhase, ThrowTrouble } from './useThrow';
import './throw.css';

const TROUBLE: Record<Exclude<ThrowTrouble, null>, string> = {
  noRelay: 'Nu găsesc portalul. Intră pe același Wi-Fi sau scanează codul de pe el.',
  noPortal: 'Portalul e oprit acum. Poza rămâne la tine.',
  upload: 'Poza nu a ajuns încă la portal. Mai încerc.',
  lost: 'Portalul nu a răspuns. Poza e tot aici, mai aruncă o dată.',
};

function statusLine(phase: ThrowPhase, place: string): string {
  if (phase === 'landed') return 'O vezi pe ecranul mare';
  if (phase === 'thrown') return 'Zboară';
  return phase === 'ready' ? `Portalul ${place} te așteaptă` : 'Pregătesc poza';
}

/** The photo is in your hand. Flick the phone up, or push the photo up with a finger. */
export function ThrowScreen({ shotId, gateId }: { shotId: string; gateId: string }) {
  const { close, closeAll, open, setFace } = useUi.getState();
  const { shot, phase, trouble, took, fire } = useThrow(shotId, gateId);
  const motionSensor = useMotionPermission();
  const h = useViewportHeight();
  const w = useViewportWidth();
  const reduced = useReducedMotion();
  const y = useMotionValue(0);
  const tilt = useTransform(y, [-h * 0.5, 0, 120], [34, 0, -8]);
  const fade = useTransform(y, [-h * 0.95, -h * 0.6], [0, 1]);
  const [held, setHeld] = useState(false);
  const place = gateById(gateId)?.name ?? '';
  const inHand = phase === 'sending' || phase === 'ready';

  const launch = (speed: number): void => {
    if (!inHand) return;
    fire(speed);
    // Leaves with the speed it was thrown with; never slower than a toss.
    if (reduced) void animate(y, -h * 1.1, { duration: 0.2 });
    else void animate(y, -h * 1.1, { duration: 0.34 - speed * 0.18, ease: [0.3, 0.1, 0.75, 0.85] });
  };
  useFlick(inHand && motionSensor.state === 'granted', launch);

  // The portal never answered: the photo comes back.
  const was = useRef(phase);
  useEffect(() => {
    if (was.current === 'thrown' && inHand) void animate(y, 0, reduced ? reducedTween : spring);
    was.current = phase;
  }, [phase, inHand, y, reduced]);

  if (!shot) {
    return (
      <FullBleed onBack={close} label="Aruncă pe portal" className="th">
        <div className="th-text">
          <h1>Poza nu mai e aici</h1>
        </div>
        <div className="th-foot">
          <Button block size="lg" onClick={close}>
            Înapoi
          </Button>
        </div>
      </FullBleed>
    );
  }

  // Fits between the portal's rim and the words, whatever its shape.
  const maxW = Math.min(w * 0.62, 300);
  const maxH = Math.max(180, h * 0.46);
  const k = Math.min(maxW / shot.w, maxH / shot.h);
  const size = { width: Math.round(shot.w * k), height: Math.round(shot.h * k) };
  const landed = phase === 'landed';
  const scan = trouble === 'noRelay' || trouble === 'noPortal';

  return (
    <FullBleed onBack={close} label="Aruncă pe portal" className="th">
      <div className={`th-gate is-${phase}`} aria-hidden="true">
        <svg viewBox="0 0 200 200">
          <circle className="th-gate__rim" cx="100" cy="100" r="98" />
          <circle className="th-gate__fill" cx="100" cy="100" r="98" pathLength="1" />
        </svg>
        <span>{place}</span>
      </div>

      <button type="button" className="th-close" aria-label="Închide" onClick={close}>
        <X size={28} strokeWidth={1.5} />
      </button>

      <div className="th-stage">
        <motion.div
          className="th-card"
          style={{ ...size, y, rotateX: tilt, opacity: fade }}
          drag={inHand ? 'y' : false}
          dragMomentum={false}
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 1, bottom: 0.14 }}
          onDragStart={() => setHeld(true)}
          onDragEnd={(_, info) => {
            setHeld(false);
            const speed = swipeSpeed(info.velocity.y, info.offset.y, h);
            if (speed !== null) launch(speed);
            else void animate(y, 0, reduced ? reducedTween : spring);
          }}
        >
          <div className={`th-float${held || !inHand ? ' is-held' : ''}`}>
            <ShotImage shot={shot} eager playing alt="Poza pe care o arunci" />
            {shot.double ? (
              <div className="th-inset">
                <ShotImage shot={shot} part="inset" eager />
              </div>
            ) : null}
          </div>
        </motion.div>
        <AnimatePresence>
          {landed ? (
            <motion.div
              className="th-done"
              initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={reduced ? reducedTween : spring}
            >
              <ShotImage shot={shot} eager />
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>

      <div className="th-text" aria-live="polite">
        <h1>{landed ? 'E pe portal' : phase === 'thrown' ? 'A plecat' : 'Fă un gest în sus'}</h1>
        {inHand && !trouble ? (
          <p>
            Ține bine telefonul
            <br />
            sau trage poza în sus
          </p>
        ) : null}
        <p className={trouble ? 'th-trouble' : 'th-status'}>
          {trouble ? TROUBLE[trouble] : statusLine(phase, place)}
          {import.meta.env.DEV && landed && took !== null ? <span className="t-num"> {took} ms</span> : null}
        </p>
      </div>

      <div className="th-foot">
        {landed ? (
          <>
            <Button variant="secondary" size="lg" onClick={close}>
              Gata
            </Button>
            <Button
              size="lg"
              className="th-grow"
              onClick={() => {
                closeAll();
                setFace('camera');
              }}
            >
              Încă una
            </Button>
          </>
        ) : scan ? (
          <Button block size="lg" onClick={() => open({ kind: 'scan' })}>
            Scanează portalul
          </Button>
        ) : motionSensor.state === 'ask' && inHand ? (
          <Button
            block
            size="lg"
            onClick={() => {
              haptic('light');
              void motionSensor.ask();
            }}
          >
            Pornește gestul
          </Button>
        ) : null}
      </div>
    </FullBleed>
  );
}
