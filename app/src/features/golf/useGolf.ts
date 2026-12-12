/** This phone's side of the game: whose turn it is, and what the portal says happened. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { GolfPhoneEvent, GolfState } from '@shared/v2';
import { onRelay, sendRelay, useRelay } from '@/lib/relay';
import { useGuest } from '@/state/guest';
import { HOLES, START, complete, heard, joined } from './turn';
import type { Turn } from './turn';

export type GolfTrouble = 'noRelay' | 'noPortal' | null;

export interface GolfView {
  state: GolfState | null;
  mine: boolean;
  result: Turn['result'];
  scores: number[];
  /** I play or stand in the line; false once my turn was given away. */
  queued: boolean;
  trouble: GolfTrouble;
  send(ev: GolfPhoneEvent): void;
  again(): void;
}

export function useGolf(gateId: string): GolfView {
  const me = useGuest((s) => s.me.id);
  const online = useRelay((s) => s.status === 'online');
  const here = useRelay((s) => s.portals.includes(gateId));
  const [turn, setTurn] = useState(START);
  /** The same, at once: two messages can come before React draws. */
  const now = useRef(START);
  const change = useCallback((t: Turn) => {
    now.current = t;
    setTurn(t);
  }, []);
  const [settled, setSettled] = useState(false);

  const send = useCallback((ev: GolfPhoneEvent) => void sendRelay({ t: 'golf', gateId, ev }), [gateId]);

  useEffect(
    () =>
      onRelay((m) => {
        if (m.t === 'golf.state' && m.gateId === gateId) change(heard(now.current, m.state, me));
      }),
    [gateId, me, change],
  );

  // Join when the portal is there, and again if it or the relay came back, between two holes too.
  useEffect(() => {
    // Not from the final result or after my turn was given away: a phone left on a table would pull
    // the portal back to golf. There a button starts the game.
    if (!online || !here || complete(now.current) || !now.current.queued) return;
    change(joined(now.current));
    send({ e: 'join' });
  }, [online, here, send, change]);
  useEffect(() => () => send({ e: 'leave' }), [send]);

  // A connection in progress is not trouble yet.
  useEffect(() => {
    const id = setTimeout(() => setSettled(true), 2500);
    return () => clearTimeout(id);
  }, []);

  return {
    state: turn.state,
    mine: turn.state !== null && turn.state.playerId === me,
    result: turn.result,
    scores: turn.scores,
    queued: turn.queued,
    trouble: !settled ? null : !online ? 'noRelay' : !here ? 'noPortal' : null,
    send,
    again: () => {
      const t = now.current;
      change({ ...joined(t), result: null, scores: t.scores.length >= HOLES || t.state?.playerId !== me ? [] : t.scores });
      send({ e: 'join' });
    },
  };
}
