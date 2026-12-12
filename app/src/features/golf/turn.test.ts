import { describe, expect, it } from 'vitest';
import type { GolfState } from '@shared/v2';
import { START, complete, heard, joined } from './turn';
import type { Turn } from './turn';

const said = (phase: GolfState['phase'], playerId: string | null, shot = 1, shots = 5): GolfState => ({ phase, playerId, playerName: playerId ?? '', shot, shots });
const hear = (t: Turn, ...all: GolfState[]): Turn => all.reduce((v, s) => heard(v, s, 'me'), t);
const first = said('aim', 'me', 1, 4);
const firstIn = said('sunk', 'me', 2, 4);

describe('my turn at golf', () => {
  it('counts three holes, and only then is the game complete', () => {
    let t = hear(joined(START), first, firstIn, firstIn);
    expect(t.scores).toEqual([2]);
    expect(complete(t)).toBe(false);
    t = hear(t, said('aim', 'me'), said('over', 'me', 5), said('aim', 'me'), said('sunk', 'me', 3));
    expect(t.scores).toEqual([2, 6, 3]);
    expect(complete(t)).toBe(true);
    // The total stays while others play.
    expect(hear(t, said('waiting', null), said('aim', 'ana', 1, 4)).scores).toEqual([2, 6, 3]);
  });

  it('goes on after a blink between holes, and counts anew when the portal started anew', () => {
    const blinked = joined(hear(joined(START), first, firstIn));
    expect(hear(blinked, said('aim', 'me')).scores).toEqual([2]);
    expect(hear(blinked, first)).toMatchObject({ scores: [], result: null });
  });

  it('knows that the turn was given away, until it asks again', () => {
    const waits = hear(joined(START), said('aim', 'ana', 1, 4));
    expect(waits.queued).toBe(true);
    const dropped = hear(waits, first, said('aim', 'ana', 1, 4));
    expect(dropped.queued).toBe(false);
    expect(hear(dropped, said('rolling', 'ana', 1, 4)).queued).toBe(false);
    expect(hear(joined(dropped), said('aim', 'ana', 1, 4)).queued).toBe(true);
    // Dropped with nobody waiting; somebody comes later.
    expect(hear(waits, first, said('waiting', null), said('aim', 'ana', 1, 4)).queued).toBe(false);
  });

  it('stands in the line after a blink that cost the turn', () => {
    expect(hear(joined(hear(joined(START), first)), said('aim', 'ana', 1, 4)).queued).toBe(true);
  });
});
