import { useEffect, useRef, useState } from 'react';
import type { Shot } from '@shared/v2';
import { X } from 'lucide-react';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { gateById } from '@/data/gates';
import { FullBleed } from '@/features/albums/FullBleed';
import { ShotImage } from '@/features/albums/ShotImage';
import { startLocation, useMyLocation } from '@/lib/location';
import { nearestPortalId, useNearbyPortal } from '@/state/nearby';
import { useShots } from '@/state/shots';
import { useUi } from '@/state/ui';
import { Button, haptic, reducedTween, spring, useViewportHeight, useViewportWidth } from '@/ui';
import { PortalLens } from './PortalLens';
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
  if (phase === 'landed') return 'O vezi pe ecranul mare și aici';
  if (phase === 'thrown') return 'Zboară';
  return phase === 'ready' ? `Portalul ${place} te așteaptă` : 'Pregătesc poza';
}

function Frame({ children }: { children: React.ReactNode }) {
  const { close } = useUi.getState();
  return (
    <FullBleed onBack={close} label="Aruncă pe portal" className="th">
      <button type="button" className="th-close" aria-label="Închide" onClick={close}>
        <X size={28} strokeWidth={1.5} />
      </button>
      {children}
    </FullBleed>
  );
}

/** A photo goes to the portal I am standing at, and to no other. */
export function ThrowScreen({ shotId }: { shotId: string; gateId: string }) {
  const { close } = useUi.getState();
  const shot = useShots((s) => s.shots.find((x) => x.id === shotId));
  const near = useNearbyPortal();
  // Once here I stay here: a wandering GPS fix must not take the portal away mid-gesture.
  const [gateId, setGateId] = useState(near?.gateId ?? null);
  const busy = useRef(false);
  useEffect(() => {
    if (near && !busy.current) setGateId(near.gateId);
  }, [near]);

  if (!shot) {
    return (
      <Frame>
        <div className="th-text th-alone">
          <h1>Poza nu mai e aici</h1>
        </div>
        <div className="th-foot">
          <Button block size="lg" onClick={close}>
            Înapoi
          </Button>
        </div>
      </Frame>
    );
  }
  return (
    <Frame>
      {gateId ? (
        <Toss
          key={gateId}
          shot={shot}
          gateId={gateId}
          onBusy={(b) => {
            busy.current = b;
          }}
        />
      ) : (
        <Approach shot={shot} />
      )}
    </Frame>
  );
}

/** No portal within reach: how to get to one. The photo waits. */
function Approach({ shot }: { shot: Shot }) {
  const denied = useMyLocation((s) => s.denied);
  useEffect(() => {
    void startLocation();
  }, []);

  const showWay = (): void => {
    const ui = useUi.getState();
    ui.closeAll();
    ui.setFace('map');
    ui.open({ kind: 'place', place: 'gate', id: nearestPortalId() });
  };

  return (
    <>
      <div className="th-wait">
        <div className="th-float">
          <ShotImage shot={shot} eager alt="Poza pe care o arunci" />
        </div>
      </div>
      <div className="th-text">
        <h1>Apropie-te de un portal</h1>
        <p>
          {denied
            ? 'Fără locație nu știu când ești lângă el. Scanează codul de pe portal.'
            : 'Folosesc locația doar ca să văd lângă care portal ești. Poza așteaptă aici.'}
        </p>
      </div>
      <div className="th-foot th-stack">
        <Button block size="lg" onClick={() => useUi.getState().open({ kind: 'scan' })}>
          Scanează codul de pe portal
        </Button>
        <Button block size="lg" variant="secondary" onClick={showWay}>
          Arată-mi drumul
        </Button>
      </div>
    </>
  );
}

/** The photo is in your hand. Flick the phone up, or push the photo up with a finger. */
function Toss({ shot, gateId, onBusy }: { shot: Shot; gateId: string; onBusy(busy: boolean): void }) {
  const { close, closeAll, open, setFace } = useUi.getState();
  const { phase, trouble, took, fire } = useThrow(shot, gateId);
  const motionSensor = useMotionPermission();
  const h = useViewportHeight();
  const w = useViewportWidth();
  const reduced = useReducedMotion();
  const lens = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState(false);
  /** How far up the portal's ring is from the photo's place. */
  const [goal, setGoal] = useState(-h * 0.4);
  const y = useMotionValue(0);
  const far = useTransform(y, (v) => Math.min(1, Math.max(0, v / goal)));
  const scale = useTransform(far, [0, 1], [1, 0.24]);
  const tilt = useTransform(far, [0, 0.6, 1], [0, 28, 0]);
  const fade = useTransform(far, [0.82, 1], [1, 0]);
  const place = gateById(gateId)?.name ?? '';
  const inHand = phase === 'sending' || phase === 'ready';
  const landed = phase === 'landed';
  onBusy(!inHand);

  useEffect(() => {
    const a = lens.current?.getBoundingClientRect();
    const b = card.current?.getBoundingClientRect();
    if (a && b && y.get() === 0) setGoal(Math.min(-80, a.top + a.height / 2 - (b.top + b.height / 2)));
  }, [h, w, y]);

  /** Into the ring, with the speed it was thrown with; never slower than a toss. */
  const fly = (speed: number): void => {
    void animate(y, goal, reduced ? { duration: 0.2 } : { duration: 0.36 - speed * 0.18, ease: [0.3, 0.1, 0.6, 0.9] });
  };
  const launch = (speed: number): void => {
    if (!inHand) return;
    fire(speed);
    fly(speed);
  };
  // The scanner may still lie on top: a photo must not leave from under it.
  const onTop = useUi((s) => s.overlays.at(-1)?.kind === 'throw');
  useFlick(onTop && inHand && motionSensor.state === 'granted', launch);

  const was = useRef(phase);
  useEffect(() => {
    // The portal never answered: the photo comes back.
    if (was.current === 'thrown' && inHand) void animate(y, 0, reduced ? reducedTween : spring);
    // It answered after all.
    if (landed && was.current !== 'thrown') void animate(y, goal, { duration: 0.2 });
    was.current = phase;
  }, [phase, inHand, landed, y, goal, reduced]);

  // Fits between the ring and the words, whatever its shape.
  const k = Math.min(Math.min(w * 0.58, 280) / shot.w, Math.max(170, h * 0.37) / shot.h);
  const size = { width: Math.round(shot.w * k), height: Math.round(shot.h * k) };
  const scan = trouble === 'noRelay' || trouble === 'noPortal';
  // After the landing the ring comes forward, with the photo in it.
  const grown = Math.min(w * 0.8, h * 0.44) / (h * 0.185);

  return (
    <>
      <motion.div
        ref={lens}
        className={`th-lens is-${phase}`}
        initial={false}
        animate={{ scale: landed ? grown : 1 }}
        transition={reduced ? reducedTween : spring}
      >
        <svg viewBox="0 0 200 200" aria-hidden="true">
          <circle cx="100" cy="100" r="98" pathLength="1" />
        </svg>
        <PortalLens gateId={gateId}>{landed ? <ShotImage shot={shot} eager /> : null}</PortalLens>
      </motion.div>
      <p className="th-place" style={{ opacity: landed ? 0 : 1 }}>
        Portal {place}
      </p>

      <div className="th-stage">
        <motion.div
          ref={card}
          className="th-card"
          style={{ ...size, y, scale, rotateX: tilt, opacity: fade }}
          drag={inHand ? 'y' : false}
          dragMomentum={false}
          dragConstraints={{ top: 0, bottom: 0 }}
          dragElastic={{ top: 1, bottom: 0.14 }}
          onDragStart={() => setHeld(true)}
          onDragEnd={(_, info) => {
            setHeld(false);
            // The phone was flicked while a thumb held the photo: motion has just pulled it back.
            if (!inHand) {
              fly(1);
              return;
            }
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
      </div>

      <div className="th-text" aria-live="polite">
        <h1>{landed ? 'E pe portal' : phase === 'thrown' ? 'A plecat' : 'Fă un gest în sus'}</h1>
        {inHand && !trouble ? <p>Ține bine telefonul sau trage poza în sus</p> : null}
        <p className={trouble ? 'th-trouble' : 'th-status'}>
          {trouble ? TROUBLE[trouble] : statusLine(phase, place)}
          {import.meta.env.DEV && landed && took !== null ? <span className="t-num"> {took} ms</span> : null}
        </p>
      </div>

      <div className="th-foot">
        {landed ? (
          <>
            <Button variant="ghost" block onClick={() => open({ kind: 'portalLive', gateId })}>
              Vezi portalul live
            </Button>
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
    </>
  );
}
