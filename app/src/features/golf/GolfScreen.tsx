import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { X } from 'lucide-react';
import { motion, useMotionTemplate, useMotionValue, useMotionValueEvent, useSpring, useTransform } from 'motion/react';
import { FullBleed } from '@/features/albums/FullBleed';
import { useMotionPermission } from '@/features/throw/useFlick';
import { useUi } from '@/state/ui';
import { Button, haptic } from '@/ui';
import { isIos, readMotion } from './motionSensor';
import { createSwing, slingshot } from './swing';
import { useGolf } from './useGolf';
import '@/features/throw/throw.css';
import './golf.css';

/** How far a finger pulls for a full shot. */
const REACH = 150;

/** The phone is the club: hold the button, swing, and the portal's ball goes. */
export function GolfScreen({ gateId }: { gateId: string }) {
  const { close, open } = useUi.getState();
  const { state, mine, result, trouble, send, again } = useGolf(gateId);
  const sensor = useMotionPermission();
  const [holding, setHolding] = useState(false);
  /** The button was let go without a swing. */
  const [missed, setMissed] = useState(false);
  const canHit = mine && state?.phase === 'aim' && !result && !trouble;

  // The button can vanish under the finger (the Wi-Fi blinks, the turn ends): then nobody holds the club.
  useEffect(() => {
    if (!canHit) setHolding(false);
  }, [canHit]);

  // Drawn straight from motion values: sixty updates a second, no React renders.
  const power = useMotionValue(0);
  const shown = useSpring(power, { stiffness: 900, damping: 60 });
  const yaw = useMotionValue(0);
  const back = useTransform(shown, [0, 1], [34, 96]);
  const turn = useMotionTemplate`rotate(${yaw}deg)`;
  const dash = useTransform(shown, (p) => `${Math.max(0.0001, p)} 1`);
  const faint = useTransform(shown, [0, 0.02], [0, 1]);

  const lastAim = useRef(0);
  useMotionValueEvent(yaw, 'change', (v) => {
    const now = performance.now();
    if (!canHit || now - lastAim.current < 50) return;
    lastAim.current = now;
    send({ e: 'aim', yaw: v });
  });

  const hit = (p: number, y: number): void => {
    haptic('heavy');
    power.set(p);
    send({ e: 'swing', power: p, yaw: y });
    setHolding(false);
    setMissed(false);
  };
  const hitRef = useRef(hit);
  hitRef.current = hit;

  // While the button is held the phone's motion is the club's.
  useEffect(() => {
    if (!holding) return;
    const swing = createSwing();
    let best = 0;
    const onMotion = (e: DeviceMotionEvent): void => {
      const sample = readMotion(e, isIos);
      if (!sample) return;
      const r = swing(sample);
      yaw.set(Math.max(-70, Math.min(70, r.yaw)));
      // The ring remembers the fastest moment, sinking slowly.
      best = Math.max(r.speed, best * 0.96);
      power.set(best);
      if (r.hit) hitRef.current(r.hit.power, r.hit.yaw);
    };
    window.addEventListener('devicemotion', onMotion);
    return () => window.removeEventListener('devicemotion', onMotion);
  }, [holding, power, yaw]);

  // A new shot starts from zero.
  const turnKey = `${state?.phase}:${state?.shot}:${mine}`;
  useEffect(() => {
    if (state?.phase !== 'aim') return;
    power.set(0);
    yaw.set(0);
  }, [turnKey, state?.phase, power, yaw]);

  useEffect(() => {
    if (result) haptic(result.sunk ? 'success' : 'warning');
  }, [result]);

  // ── the finger way ──
  const pull = useRef<{ id: number; x: number; y: number } | null>(null);
  const onPull = (e: ReactPointerEvent): void => {
    if (pull.current?.id !== e.pointerId) return;
    const s = slingshot(e.clientX - pull.current.x, e.clientY - pull.current.y, REACH);
    power.set(s?.power ?? 0);
    if (s) yaw.set(s.yaw);
  };
  const endPull = (e: ReactPointerEvent): void => {
    if (pull.current?.id !== e.pointerId) return;
    const s = e.type === 'pointerup' ? slingshot(e.clientX - pull.current.x, e.clientY - pull.current.y, REACH) : null;
    pull.current = null;
    if (s && canHit) hit(s.power, s.yaw);
    else power.set(0);
  };

  const shots = state?.shots ?? 3;
  const shot = state?.shot ?? 1;
  const text = words();

  function words(): { title: string; line: string; warn?: boolean } {
    if (trouble === 'noRelay') return { title: 'Golf', line: 'Nu găsesc portalul. Intră pe același Wi-Fi sau scanează codul de pe el.', warn: true };
    if (trouble === 'noPortal') return { title: 'Golf', line: 'Portalul e oprit acum.', warn: true };
    if (result?.sunk) return { title: result.shot === 1 ? 'Din prima!' : `Din ${result.shot} lovituri!`, line: 'Mingea e în gaură' };
    if (result) return { title: 'Aproape', line: 'Trei lovituri s-au dus. Mai încearcă una bună.' };
    if (!state) return { title: 'Golf', line: 'Caut portalul' };
    if (!mine) {
      if (state.phase === 'waiting') return { title: 'Golf', line: 'Terenul e liber' };
      return { title: 'Urmezi tu', line: state.playerName ? `Acum joacă ${state.playerName}` : 'Acum joacă altcineva' };
    }
    if (state.phase === 'rolling') return { title: 'Uită-te la minge', line: 'E pe ecranul mare' };
    const title = `Lovitura ${shot} din ${shots}`;
    if (missed) return { title, line: 'Ține apăsat cât lovești, nu da drumul butonului' };
    if (holding) return { title, line: 'Rotește-te spre steag și lovește' };
    return { title, line: sensor.state === 'granted' ? 'Telefonul e crosa. Poți și să tragi mingea înapoi.' : 'Trage mingea înapoi și dă-i drumul' };
  }

  return (
    <FullBleed onBack={close} label="Golf pe portal" className="th gf">
      <button type="button" className="th-close" aria-label="Închide" onClick={close}>
        <X size={28} strokeWidth={1.5} />
      </button>

      <div
        className={`gf-field${canHit ? ' is-live' : ''}${result ? ' is-done' : ''}`}
        onPointerDown={(e) => {
          if (!canHit || holding) return;
          pull.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={onPull}
        onPointerUp={endPull}
        onPointerCancel={endPull}
      >
        <div className="gf-ring" aria-hidden="true">
          <svg viewBox="0 0 200 200">
            <circle className="gf-track" cx="100" cy="100" r="94" />
            <motion.circle className="gf-power" cx="100" cy="100" r="94" pathLength="1" style={{ strokeDasharray: dash, opacity: faint }} />
          </svg>
          <motion.div className="gf-aim" style={{ transform: turn }}>
            <i />
            <i />
            <i />
            <i />
            <motion.b style={{ y: back }} />
          </motion.div>
          <div className={`gf-ball${mine && state?.phase === 'rolling' ? ' is-gone' : ''}${result?.sunk ? ' is-in' : ''}`} />
        </div>
        <ol className="gf-shots" aria-label={`Lovitura ${shot} din ${shots}`}>
          {Array.from({ length: shots }, (_, i) => (
            <li key={i} className={mine && (i + 1 < shot || state?.phase === 'rolling' || result) && i < shot ? 'is-used' : ''} />
          ))}
        </ol>
      </div>

      <div className="th-text" aria-live="polite">
        <h1>{text.title}</h1>
        <p className={text.warn ? 'th-trouble' : undefined}>{text.line}</p>
      </div>

      <div className="th-foot">
        {trouble ? (
          <Button block size="lg" onClick={() => open({ kind: 'scan' })}>
            Scanează portalul
          </Button>
        ) : result ? (
          <>
            <Button variant="secondary" size="lg" onClick={close}>
              Gata
            </Button>
            <Button size="lg" className="th-grow" onClick={again}>
              Încă un joc
            </Button>
          </>
        ) : state && !mine && state.phase === 'waiting' ? (
          <Button block size="lg" onClick={again}>
            Joacă
          </Button>
        ) : mine && sensor.state === 'ask' ? (
          <Button block size="lg" onClick={() => void sensor.ask()}>
            Pornește crosa
          </Button>
        ) : mine && sensor.state === 'granted' ? (
          <button
            type="button"
            className={`gf-hold${holding ? ' is-held' : ''}`}
            disabled={!canHit}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              haptic('medium');
              setMissed(false);
              setHolding(true);
            }}
            onPointerUp={() => {
              if (holding) setMissed(true);
              setHolding(false);
              if (holding) power.set(0);
            }}
            onPointerCancel={() => setHolding(false)}
            onContextMenu={(e) => e.preventDefault()}
          >
            Ține apăsat și lovește
          </button>
        ) : null}
      </div>
    </FullBleed>
  );
}
