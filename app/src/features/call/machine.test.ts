import { describe, expect, it } from 'vitest';
import type { CallSignal } from '@shared/contracts';
import { INITIAL, isBusy, signalBytes, step } from './machine';
import type { ActiveCall, CallEffect, CallEvent, MachineState } from './machine';

const ME = 'NIBI-MMMM';
const PEER = 'NIBI-PPPP';
const OTHER = 'NIBI-XXXX';
const ROOM = 'call-NIBI-MMMM_NIBI-PPPP';
const CALL = 'call-1';

function run(state: MachineState, ...events: CallEvent[]): { state: MachineState; effects: CallEffect[] } {
  let effects: CallEffect[] = [];
  for (const event of events) {
    const out = step(state, event);
    state = out.state;
    effects = out.effects;
  }
  return { state, effects };
}

function sig(signal: CallSignal, from = PEER, at = 1000): CallEvent {
  return { type: 'signal', me: ME, from, signal, at };
}

const invite = (callId = CALL, media: 'audio' | 'video' = 'audio'): CallSignal => ({
  type: 'invite',
  callId,
  room: ROOM,
  media,
});
const accept = (callId = CALL): CallSignal => ({ type: 'accept', callId });
const decline = (callId = CALL): CallSignal => ({ type: 'decline', callId });
const hangup = (callId = CALL): CallSignal => ({ type: 'hangup', callId });

const start: CallEvent = { type: 'start', callId: CALL, peerId: PEER, room: ROOM, media: 'video', at: 100 };

/** Every state a call can be in, reached the way the app reaches it. */
const states = {
  idle: (): MachineState => INITIAL,
  outRinging: (): MachineState => run(INITIAL, start).state,
  inRinging: (): MachineState => run(INITIAL, sig(invite(), PEER, 100)).state,
  outConnecting: (): MachineState => run(INITIAL, start, sig(accept())).state,
  inConnecting: (): MachineState => run(INITIAL, sig(invite(), PEER, 100), { type: 'accept', at: 200 }).state,
  live: (): MachineState =>
    run(INITIAL, start, sig(accept()), { type: 'connected', callId: CALL, at: 300 }).state,
  ended: (): MachineState =>
    run(INITIAL, start, sig(accept()), { type: 'connected', callId: CALL, at: 300 }, { type: 'hangup', at: 900 })
      .state,
};

type StateName = keyof typeof states;
const ALL = Object.keys(states) as StateName[];

function sends(effects: CallEffect[]): CallSignal[] {
  return effects.flatMap((e) => (e.type === 'send' ? [e.signal] : []));
}

function types(effects: CallEffect[]): string[] {
  return effects.map((e) => e.type);
}

function callOf(state: MachineState): ActiveCall {
  if (!state.call) throw new Error('expected a call');
  return state.call;
}

describe('starting a call', () => {
  it('rings out, sends the invite, arms the timer and opens the call screen', () => {
    const { state, effects } = step(INITIAL, start);
    expect(callOf(state)).toMatchObject({
      callId: CALL,
      peerId: PEER,
      room: ROOM,
      media: 'video',
      direction: 'out',
      phase: 'ringing',
      startedAt: 100,
    });
    expect(effects).toEqual([
      { type: 'send', to: PEER, signal: { type: 'invite', callId: CALL, room: ROOM, media: 'video' } },
      { type: 'ring_timer', callId: CALL },
      { type: 'open_overlay' },
    ]);
  });

  it.each(['outRinging', 'inRinging', 'outConnecting', 'inConnecting', 'live'] as StateName[])(
    'is a no-op while busy (%s)',
    (name) => {
      const before = states[name]();
      const out = step(before, { ...start, callId: 'call-2', peerId: OTHER });
      expect(out.state).toBe(before);
      expect(out.effects).toEqual([]);
    },
  );

  it('replaces a call that has ended and is still on screen', () => {
    const out = step(states.ended(), { ...start, callId: 'call-2' });
    expect(callOf(out.state)).toMatchObject({ callId: 'call-2', phase: 'ringing', direction: 'out' });
    expect(out.state.recent).toContain(CALL);
  });

  it('never reuses a finished callId', () => {
    const before = states.ended();
    expect(step(before, start).state).toBe(before);
  });
});

describe('invite', () => {
  it('idle → incoming call ringing, timer armed, no overlay yet (the banner announces it)', () => {
    const { state, effects } = step(INITIAL, sig(invite(CALL, 'video'), PEER, 500));
    expect(callOf(state)).toMatchObject({
      callId: CALL,
      peerId: PEER,
      room: ROOM,
      media: 'video',
      direction: 'in',
      phase: 'ringing',
      startedAt: 500,
    });
    expect(effects).toEqual([{ type: 'ring_timer', callId: CALL }]);
  });

  it('ended → the new call replaces the summary and closes the old call screen', () => {
    const { state, effects } = step(states.ended(), sig(invite('call-2')));
    expect(callOf(state)).toMatchObject({ callId: 'call-2', direction: 'in', phase: 'ringing' });
    expect(types(effects)).toEqual(['close_overlay', 'ring_timer']);
  });

  it.each(ALL)('a duplicate of the current invite changes nothing (%s)', (name) => {
    const before = states[name]();
    if (!before.call) return;
    const out = step(before, sig(invite(before.call.callId)));
    expect(out.state).toBe(before);
    expect(out.effects).toEqual([]);
  });

  it('a redelivered invite for a finished call does not ring again', () => {
    const cleared = run(states.ended(), { type: 'clear', callId: CALL }).state;
    expect(cleared.call).toBeNull();
    const out = step(cleared, sig(invite(CALL)));
    expect(out.state).toBe(cleared);
    expect(out.effects).toEqual([]);
  });

  it.each(['outRinging', 'inRinging', 'outConnecting', 'inConnecting', 'live'] as StateName[])(
    'from someone else while busy is declined and the call is untouched (%s)',
    (name) => {
      const before = states[name]();
      const out = step(before, sig(invite('call-9'), OTHER));
      expect(out.state).toBe(before);
      expect(out.effects).toEqual([{ type: 'send', to: OTHER, signal: { type: 'decline', callId: 'call-9' } }]);
    },
  );

  it.each(['inRinging', 'outConnecting', 'inConnecting', 'live'] as StateName[])(
    'a second invite from the same peer while busy is declined (%s)',
    (name) => {
      const before = states[name]();
      const out = step(before, sig(invite('call-9')));
      expect(out.state).toBe(before);
      expect(sends(out.effects)).toEqual([{ type: 'decline', callId: 'call-9' }]);
    },
  );

  it('ignores an invite from myself', () => {
    const out = step(INITIAL, sig(invite(), ME));
    expect(out.state).toBe(INITIAL);
    expect(out.effects).toEqual([]);
  });

  describe('glare: both sides call each other at once', () => {
    it('the larger id adopts the invite of the smaller id and answers it', () => {
      // ME ("NIBI-MMMM") > "NIBI-AAAA", so their invite wins.
      const low = 'NIBI-AAAA';
      const ringing = run(INITIAL, { ...start, peerId: low, media: 'audio' }).state;
      const { state, effects } = step(ringing, sig(invite('theirs', 'video'), low, 150));
      expect(callOf(state)).toMatchObject({
        callId: 'theirs',
        peerId: low,
        direction: 'in',
        phase: 'connecting',
        media: 'video',
        startedAt: 100,
      });
      expect(state.recent).toContain(CALL);
      expect(effects).toEqual([
        { type: 'send', to: low, signal: { type: 'accept', callId: 'theirs' } },
        { type: 'stop_ring_timer' },
        { type: 'open_overlay' },
      ]);
      // A late answer to the invite we dropped must not confuse the adopted call.
      const late = step(state, sig(accept(CALL), low));
      expect(late.state).toBe(state);
    });

    it('the smaller id keeps ringing and is then answered', () => {
      // ME < PEER, so our invite wins and theirs is ignored.
      const ringing = states.outRinging();
      const ignored = step(ringing, sig(invite('theirs')));
      expect(ignored.state).toBe(ringing);
      expect(ignored.effects).toEqual([]);
      const answered = step(ringing, sig(accept(CALL)));
      expect(callOf(answered.state).phase).toBe('connecting');
    });
  });
});

describe('accept signal', () => {
  it('out + ringing → connecting, ring timer stopped', () => {
    const { state, effects } = step(states.outRinging(), sig(accept()));
    expect(callOf(state)).toMatchObject({ phase: 'connecting', direction: 'out' });
    expect(effects).toEqual([{ type: 'stop_ring_timer' }]);
  });

  it.each(['idle', 'inRinging', 'outConnecting', 'inConnecting', 'live'] as StateName[])(
    'is ignored in %s',
    (name) => {
      const before = states[name]();
      const out = step(before, sig(accept()));
      expect(out.state).toBe(before);
      expect(out.effects).toEqual([]);
    },
  );

  it('for a call that already ended is answered with hangup, so the peer stops waiting', () => {
    const before = states.ended();
    const out = step(before, sig(accept()));
    expect(out.state).toBe(before);
    expect(out.effects).toEqual([{ type: 'send', to: PEER, signal: { type: 'hangup', callId: CALL } }]);
    // …also after the summary has gone.
    const cleared = run(before, { type: 'clear', callId: CALL }).state;
    expect(sends(step(cleared, sig(accept())).effects)).toEqual([{ type: 'hangup', callId: CALL }]);
  });

  it('for another callId or from another user is ignored', () => {
    const before = states.outRinging();
    expect(step(before, sig(accept('nope'))).state).toBe(before);
    expect(step(before, sig(accept(), OTHER)).state).toBe(before);
  });
});

describe('decline signal', () => {
  it('out + ringing → ended (remote_declined)', () => {
    const { state, effects } = step(states.outRinging(), sig(decline(), PEER, 700));
    expect(callOf(state)).toMatchObject({ phase: 'ended', endReason: 'remote_declined', endedAt: 700 });
    expect(effects).toEqual([{ type: 'stop_ring_timer' }, { type: 'linger', callId: CALL }]);
    expect(state.recent).toContain(CALL);
  });

  it('in + ringing → ended (missed)', () => {
    const { state } = step(states.inRinging(), sig(decline()));
    expect(callOf(state)).toMatchObject({ phase: 'ended', endReason: 'missed' });
  });

  // The demo crowd's late "decline" lands here: it must not cut an answered call.
  it.each(['idle', 'outConnecting', 'inConnecting', 'live', 'ended'] as StateName[])('is ignored in %s', (name) => {
    const before = states[name]();
    const out = step(before, sig(decline()));
    expect(out.state).toBe(before);
    expect(out.effects).toEqual([]);
  });

  it('for another callId or from another user is ignored', () => {
    const before = states.outRinging();
    expect(step(before, sig(decline('nope'))).state).toBe(before);
    expect(step(before, sig(decline(), OTHER)).state).toBe(before);
  });
});

describe('hangup signal', () => {
  it.each([
    ['outRinging', 'remote_declined'],
    ['inRinging', 'missed'],
    ['outConnecting', 'remote_hangup'],
    ['inConnecting', 'remote_hangup'],
    ['live', 'remote_hangup'],
  ] as [StateName, string][])('%s → ended (%s) without answering back', (name, reason) => {
    const { state, effects } = step(states[name](), sig(hangup(), PEER, 800));
    expect(callOf(state)).toMatchObject({ phase: 'ended', endReason: reason, endedAt: 800 });
    expect(sends(effects)).toEqual([]);
    expect(types(effects)).toEqual(['stop_ring_timer', 'linger']);
  });

  it.each(['idle', 'ended'] as StateName[])('is ignored in %s', (name) => {
    const before = states[name]();
    const out = step(before, sig(hangup()));
    expect(out.state).toBe(before);
    expect(out.effects).toEqual([]);
  });

  it('a duplicate hangup changes nothing', () => {
    const once = step(states.live(), sig(hangup())).state;
    const twice = step(once, sig(hangup()));
    expect(twice.state).toBe(once);
    expect(twice.effects).toEqual([]);
  });

  it('for another callId or from another user is ignored', () => {
    const before = states.live();
    expect(step(before, sig(hangup('nope'))).state).toBe(before);
    expect(step(before, sig(hangup(), OTHER)).state).toBe(before);
  });
});

describe('my own buttons', () => {
  it('accept: in + ringing → connecting, tells the peer, opens the call screen', () => {
    const { state, effects } = step(states.inRinging(), { type: 'accept', at: 200 });
    expect(callOf(state)).toMatchObject({ phase: 'connecting', direction: 'in' });
    expect(effects).toEqual([
      { type: 'send', to: PEER, signal: { type: 'accept', callId: CALL } },
      { type: 'stop_ring_timer' },
      { type: 'open_overlay' },
    ]);
  });

  it.each(['idle', 'outRinging', 'outConnecting', 'inConnecting', 'live', 'ended'] as StateName[])(
    'accept is a no-op in %s (double taps, outgoing calls)',
    (name) => {
      const before = states[name]();
      const out = step(before, { type: 'accept', at: 200 });
      expect(out.state).toBe(before);
      expect(out.effects).toEqual([]);
    },
  );

  it.each([
    ['outRinging', 'cancelled', 'hangup'],
    ['inRinging', 'declined', 'decline'],
    ['outConnecting', 'hangup', 'hangup'],
    ['inConnecting', 'hangup', 'hangup'],
    ['live', 'hangup', 'hangup'],
  ] as [StateName, string, string][])('hangup in %s → ended (%s), sends %s', (name, reason, sent) => {
    for (const type of ['hangup', 'decline'] as const) {
      const { state, effects } = step(states[name](), { type, at: 900 });
      expect(callOf(state)).toMatchObject({ phase: 'ended', endReason: reason, endedAt: 900 });
      expect(sends(effects)).toEqual([{ type: sent, callId: CALL }]);
      expect(types(effects)).toEqual(['send', 'stop_ring_timer', 'linger']);
    }
  });

  it.each(['idle', 'ended'] as StateName[])('hangup and decline are no-ops in %s', (name) => {
    const before = states[name]();
    for (const type of ['hangup', 'decline'] as const) {
      const out = step(before, { type, at: 900 });
      expect(out.state).toBe(before);
      expect(out.effects).toEqual([]);
    }
  });
});

describe('timers and media', () => {
  it('ring timeout: an outgoing call hangs up as no_answer', () => {
    const { state, effects } = step(states.outRinging(), { type: 'timeout', callId: CALL, at: 30_100 });
    expect(callOf(state)).toMatchObject({ phase: 'ended', endReason: 'no_answer' });
    expect(sends(effects)).toEqual([{ type: 'hangup', callId: CALL }]);
  });

  it('ring timeout: an incoming call becomes missed, silently', () => {
    const { state, effects } = step(states.inRinging(), { type: 'timeout', callId: CALL, at: 30_100 });
    expect(callOf(state)).toMatchObject({ phase: 'ended', endReason: 'missed' });
    expect(sends(effects)).toEqual([]);
  });

  it.each(['idle', 'outConnecting', 'inConnecting', 'live', 'ended'] as StateName[])(
    'a stale ring timeout is ignored in %s',
    (name) => {
      const before = states[name]();
      expect(step(before, { type: 'timeout', callId: CALL, at: 1 }).state).toBe(before);
    },
  );

  it('a ring timeout for another call is ignored', () => {
    const before = states.outRinging();
    expect(step(before, { type: 'timeout', callId: 'old', at: 1 }).state).toBe(before);
  });

  it.each(['outConnecting', 'inConnecting'] as StateName[])('connected: %s → live with a start time', (name) => {
    const { state, effects } = step(states[name](), { type: 'connected', callId: CALL, at: 4242 });
    expect(callOf(state)).toMatchObject({ phase: 'live', liveAt: 4242 });
    expect(effects).toEqual([]);
  });

  it.each(['idle', 'outRinging', 'inRinging', 'live', 'ended'] as StateName[])(
    'connected is ignored in %s (the timer never restarts)',
    (name) => {
      const before = states[name]();
      expect(step(before, { type: 'connected', callId: CALL, at: 9999 }).state).toBe(before);
    },
  );

  it('an invite that could not be sent ends the call as failed, without signalling', () => {
    const { state, effects } = step(states.outRinging(), { type: 'failed', callId: CALL, at: 120 });
    expect(callOf(state)).toMatchObject({ phase: 'ended', endReason: 'failed' });
    expect(sends(effects)).toEqual([]);
    for (const name of ['idle', 'inRinging', 'outConnecting', 'live', 'ended'] as StateName[]) {
      const before = states[name]();
      expect(step(before, { type: 'failed', callId: CALL, at: 120 }).state).toBe(before);
    }
  });

  it('set_media switches a running call and is idempotent', () => {
    const live = states.live();
    const audio = step(live, { type: 'set_media', media: 'audio' }).state;
    expect(callOf(audio).media).toBe('audio');
    expect(step(audio, { type: 'set_media', media: 'audio' }).state).toBe(audio);
    const ended = states.ended();
    expect(step(ended, { type: 'set_media', media: 'audio' }).state).toBe(ended);
    expect(step(INITIAL, { type: 'set_media', media: 'audio' }).state).toBe(INITIAL);
  });

  it('clear removes only the ended call it was scheduled for', () => {
    const ended = states.ended();
    const { state, effects } = step(ended, { type: 'clear', callId: CALL });
    expect(state.call).toBeNull();
    expect(effects).toEqual([{ type: 'close_overlay' }]);
    expect(step(ended, { type: 'clear', callId: 'other' }).state).toBe(ended);
    const live = states.live();
    expect(step(live, { type: 'clear', callId: CALL }).state).toBe(live);
    expect(step(INITIAL, { type: 'clear', callId: CALL }).state).toBe(INITIAL);
  });

  it('reset (sign-out) tells the peer and drops everything', () => {
    const { state, effects } = step(states.live(), { type: 'reset', at: 5 });
    expect(state.call).toBeNull();
    expect(state.recent).toContain(CALL);
    expect(effects).toEqual([
      { type: 'send', to: PEER, signal: { type: 'hangup', callId: CALL } },
      { type: 'stop_ring_timer' },
      { type: 'close_overlay' },
    ]);
    expect(sends(step(states.ended(), { type: 'reset', at: 5 }).effects)).toEqual([]);
    expect(step(INITIAL, { type: 'reset', at: 5 }).state).toBe(INITIAL);
  });
});

describe('bookkeeping', () => {
  it('counts the signalling bytes of a whole call', () => {
    const inv = invite(CALL, 'video');
    const ended = run(
      INITIAL,
      start,
      sig(accept()),
      { type: 'connected', callId: CALL, at: 300 },
      { type: 'hangup', at: 900 },
    ).state;
    expect(callOf(ended).signalBytes).toBe(signalBytes(inv) + signalBytes(accept()) + signalBytes(hangup()));
  });

  it('measures UTF-8, not UTF-16 code units', () => {
    const ascii: CallSignal = { type: 'accept', callId: 'abc' };
    expect(signalBytes(ascii)).toBe(JSON.stringify(ascii).length);
    expect(signalBytes({ type: 'accept', callId: 'ă€😀' })).toBe(JSON.stringify(ascii).length - 3 + 2 + 3 + 4);
  });

  it('remembers a bounded number of finished calls', () => {
    let state = INITIAL;
    for (let i = 0; i < 40; i++) {
      state = run(state, { ...start, callId: `c${i}` }, { type: 'hangup', at: i }).state;
    }
    expect(state.recent.length).toBeLessThanOrEqual(12);
    expect(state.recent).toContain('c39');
    expect(state.recent).not.toContain('c0');
  });

  it('isBusy is false for no call and for an ended one', () => {
    expect(isBusy(null)).toBe(false);
    expect(isBusy(states.ended().call)).toBe(false);
    expect(isBusy(states.live().call)).toBe(true);
  });

  it('a full incoming call: ring → accept → live → remote hangup → clear', () => {
    const { state } = run(
      INITIAL,
      sig(invite(CALL, 'video'), PEER, 100),
      sig(invite(CALL, 'video'), PEER, 110),
      { type: 'accept', at: 200 },
      { type: 'accept', at: 210 },
      { type: 'connected', callId: CALL, at: 300 },
      { type: 'connected', callId: CALL, at: 310 },
      sig(hangup(), PEER, 5000),
      sig(hangup(), PEER, 5010),
    );
    expect(callOf(state)).toMatchObject({
      phase: 'ended',
      endReason: 'remote_hangup',
      liveAt: 300,
      endedAt: 5000,
      direction: 'in',
    });
    expect(run(state, { type: 'clear', callId: CALL }).state.call).toBeNull();
  });
});
