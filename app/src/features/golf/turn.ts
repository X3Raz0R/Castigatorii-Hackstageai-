/** What this phone knows about its game, from what the portal tells. No React here. */
import type { GolfState } from '@shared/v2';

/** A game goes over this many holes; holes.ts on the portal has the same three. */
export const HOLES = 3;
/** Only the first hole allows this many strokes (the portal's test keeps it so): hearing it means a new game. */
const FIRST_SHOTS = 4;

export interface Turn {
  state: GolfState | null;
  /** My last hole, until the next one starts. After the third it stays: the portal has long moved on by then. */
  result: { sunk: boolean; shot: number } | null;
  /** Strokes on each hole of this game that I finished. */
  scores: number[];
  /** I play or stand in the line. False once the portal gave my turn away. */
  queued: boolean;
  /** The portal said it is my turn, and I have not asked to join since. */
  mine: boolean;
}

export const START: Turn = { state: null, result: null, scores: [], queued: true, mine: false };

export const complete = (t: Turn): boolean => t.result !== null && t.scores.length >= HOLES;

/** After sending `join`. */
export const joined = (t: Turn): Turn => ({ ...t, queued: true, mine: false });

export function heard(t: Turn, state: GolfState, me: string): Turn {
  const { phase, playerId, shot, shots } = state;
  if (playerId !== me) {
    const queued = phase !== 'waiting' && t.queued && !t.mine;
    // Somebody else plays: a game of mine that stopped half way is over.
    return t.scores.length < HOLES ? { state, result: null, scores: [], queued, mine: false } : { ...t, state, queued, mine: false };
  }
  const next: Turn = { ...t, state, queued: true, mine: true };
  // The same end is told again whenever somebody joins the line.
  if ((phase === 'sunk' || phase === 'over') && t.state?.phase !== phase) {
    next.result = { sunk: phase === 'sunk', shot };
    next.scores = [...(t.scores.length >= HOLES ? [] : t.scores), phase === 'sunk' ? shot : shots + 1];
  } else if (phase === 'aim') {
    next.result = null;
    if (shots === FIRST_SHOTS || t.scores.length >= HOLES) next.scores = [];
  }
  return next;
}
