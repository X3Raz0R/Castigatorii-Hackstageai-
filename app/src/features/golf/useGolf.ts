/** This phone's side of the game: whose turn it is, and what the portal says happened. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { GolfPhoneEvent, GolfState } from '@shared/v2';
import { onRelay, sendRelay, useRelay } from '@/lib/relay';
import { useGuest } from '@/state/guest';

export type GolfTrouble = 'noRelay' | 'noPortal' | null;

export interface GolfView {
  state: GolfState | null;
  mine: boolean;
  /** My last game, until I play again; the portal has long moved on by then. */
  result: { sunk: boolean; shot: number } | null;
  trouble: GolfTrouble;
  send(ev: GolfPhoneEvent): void;
  again(): void;
}

export function useGolf(gateId: string): GolfView {
  const me = useGuest((s) => s.me.id);
  const online = useRelay((s) => s.status === 'online');
  const here = useRelay((s) => s.portals.includes(gateId));
  const [state, setState] = useState<GolfState | null>(null);
  const [result, setResult] = useState<GolfView['result']>(null);
  const [settled, setSettled] = useState(false);
  const finished = useRef(false);
  finished.current = result !== null;
  /** Last thing heard from the game; null before the first. */
  const lastPhase = useRef<GolfState['phase'] | null>(null);

  const send = useCallback((ev: GolfPhoneEvent) => void sendRelay({ t: 'golf', gateId, ev }), [gateId]);

  useEffect(
    () =>
      onRelay((m) => {
        if (m.t !== 'golf.state' || m.gateId !== gateId) return;
        setState(m.state);
        lastPhase.current = m.state.phase;
        const { phase, playerId, shot } = m.state;
        if (playerId === me && (phase === 'sunk' || phase === 'over')) setResult({ sunk: phase === 'sunk', shot });
      }),
    [gateId, me],
  );

  // Join when the portal is there, and again if it or the relay came back.
  useEffect(() => {
    // Not from the result page or an empty course: a phone left on a table would pull the
    // portal back to golf. There a button starts the game.
    if (online && here && !finished.current && lastPhase.current !== 'waiting') send({ e: 'join' });
  }, [online, here, send]);
  useEffect(() => () => send({ e: 'leave' }), [send]);

  // A connection in progress is not trouble yet.
  useEffect(() => {
    const id = setTimeout(() => setSettled(true), 2500);
    return () => clearTimeout(id);
  }, []);

  return {
    state,
    mine: state !== null && state.playerId === me,
    result,
    trouble: !settled ? null : !online ? 'noRelay' : !here ? 'noPortal' : null,
    send,
    again: () => {
      setResult(null);
      send({ e: 'join' });
    },
  };
}
