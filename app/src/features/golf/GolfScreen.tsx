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
import { HOLES } from './turn';
import { useGolf } from './useGolf';
import '@/features/throw/throw.css';
import './golf.css';

/** How far a finger pulls for a full shot. */
const REACH = 150;

/** The phone is the club: hold the button, swing, and the portal's ball goes. */
export function GolfScreen({ gateId }: { gateId: string }) {
  const { close, open } = useUi.getState();
  const { state, mine, result, scores, queued, trouble, send, again } = useGolf(gateId);
  const sensor = useMotionPermission();
  const [holding, setHolding] = useState(false);
  /** The button was let go without a swing. */
  const [missed, setMissed] = useState(false);
  /** Strength of the last swing, 0..1, shown until the next turn. */
  const [felt, setFelt] = useState<number | null>(null);
  /** Motion events with a gyroscope really arrive; a laptop or a cheap phone has none. */
  const [moves, setMoves] = useState(false);
  const canHit = mine && state?.phase === 'aim' && !result && !trouble;

  // The button can vanish under the finger (the Wi-Fi blinks, the turn ends): then nobody holds the club.
  useEffect(() => {
    if (canHit) return;
    setHolding(false);
    endCharge(false);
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

  useEffect(() => {
    const onMotion = (e: DeviceMotionEvent): void => {
      if (!readMotion(e, isIos)) return;
      setMoves(true);
      window.removeEventListener('devicemotion', onMotion);
    };
    window.addEventListener('devicemotion', onMotion);
    return () => window.removeEventListener('devicemotion', onMotion);
  }, [sensor.state]);

  const hit = (p: number, y: number): void => {
    haptic('heavy');
    setFelt(p);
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
    setFelt(null);
  }, [turnKey, state?.phase, power, yaw]);

  // My turn: a tap on the hand, for someone who looks at the portal.
  const myTurn = canHit;
  useEffect(() => {
    if (myTurn) haptic('medium');
  }, [myTurn]);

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

  // ── the button, when there is no sensor: held it fills and empties, let go it hits ──
  const charge = useRef<{ x: number; at: number; frame: number } | null>(null);
  const startCharge = (e: ReactPointerEvent): void => {
    e.currentTarget.setPointerCapture(e.pointerId);
    haptic('medium');
    const c = { x: e.clientX, at: performance.now(), frame: 0 };
    const tick = (now: number): void => {
      const k = (Math.max(0, now - c.at) / 1300) % 2;
      power.set(k > 1 ? 2 - k : k);
      c.frame = requestAnimationFrame(tick);
    };
    c.frame = requestAnimationFrame(tick);
    charge.current = c;
  };
  const endCharge = (fire: boolean): void => {
    if (!charge.current) return;
    cancelAnimationFrame(charge.current.frame);
    charge.current = null;
    if (fire && canHit) hit(Math.max(0.04, power.get()), yaw.get());
    else power.set(0);
  };
  useEffect(
    () => () => {
      if (charge.current) cancelAnimationFrame(charge.current.frame);
    },
    [],
  );

  const shots = state?.shots ?? 3;
  const shot = state?.shot ?? 1;
  const total = scores.reduce((a, b) => a + b, 0);
  const club = sensor.state === 'granted' && moves;
  const text = words();

  function words(): { title: string; line: string; warn?: boolean } {
    if (trouble === 'noRelay') return { title: 'Golf', line: 'Nu găsesc portalul. Intră pe același Wi-Fi sau scanează codul de pe el.', warn: true };
    if (trouble === 'noPortal') return { title: 'Golf', line: 'Portalul e oprit acum.', warn: true };
    if (result && scores.length >= HOLES) return { title: `Total ${total}`, line: `${scores.join(' + ')} lovituri. Locul tău e pe portal.` };
    if (result?.sunk) return { title: result.shot === 1 ? 'Din prima!' : `Din ${result.shot} lovituri!`, line: 'Mingea e în gaură' };
    if (result) return { title: 'Aproape', line: 'Gaura asta n-a vrut. Urmează alta.' };
    if (!state) return { title: 'Golf', line: 'Caut portalul' };
    if (!mine) {
      if (state.phase === 'waiting') return { title: 'Golf', line: 'Terenul e liber' };
      return { title: queued ? 'Urmezi tu' : 'Ți-a trecut rândul', line: state.playerName ? `Acum joacă ${state.playerName}` : 'Acum joacă altcineva' };
    }
    if (state.phase === 'rolling')
      return { title: felt === null ? 'Uită-te la minge' : `Putere ${Math.round(felt * 100)}%`, line: felt === null ? 'E pe ecranul mare' : `${felt > 0.75 ? 'Tare!' : felt < 0.25 ? 'Ușor.' : 'Bună lovitură.'} Uită-te la portal.` };
    const title = shot === 1 ? `E rândul tău, gaura ${Math.min(HOLES, scores.length + 1)}` : `Lovitura ${shot} din ${shots}`;
    if (missed) return { title, line: 'Ține apăsat cât lovești, nu da drumul butonului' };
    if (holding) return { title, line: 'Rotește-te spre steag și lovește' };
    return { title, line: club ? 'Telefonul e crosa. Încet sau tare, portalul simte.' : 'Ține butonul, mișcă degetul ca să țintești, apoi dă-i drumul' };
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
              {scores.length >= HOLES || !mine ? 'Încă un joc' : 'Gaura următoare'}
            </Button>
          </>
        ) : state && !mine && (state.phase === 'waiting' || !queued) ? (
          <Button block size="lg" onClick={again}>
            Joacă
          </Button>
        ) : mine && sensor.state === 'ask' ? (
          <Button block size="lg" onClick={() => void sensor.ask()}>
            Pornește crosa
          </Button>
        ) : mine && club ? (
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
        ) : mine ? (
          <button
            type="button"
            className="gf-hold"
            disabled={!canHit}
            onPointerDown={startCharge}
            onPointerMove={(e) => {
              if (charge.current) yaw.set(Math.max(-70, Math.min(70, (e.clientX - charge.current.x) * 0.35)));
            }}
            onPointerUp={() => endCharge(true)}
            onPointerCancel={() => endCharge(false)}
            onContextMenu={(e) => e.preventDefault()}
          >
            Ține pentru putere
          </button>
        ) : null}
      </div>
    </FullBleed>
  );
}
