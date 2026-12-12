/**
 * The 1:1 call state machine, as a pure function: `step(state, event)` returns
 * the next state plus the side effects to run (signals to send, timers, the
 * call overlay). No imports at runtime, no clock, no I/O — `state/call.ts`
 * wires it to the backend, and the tests drive every signal in every phase.
 *
 * Rules that keep two phones in step on a lossy link:
 *  - every transition is idempotent; a repeated signal or tap changes nothing;
 *  - signals are only honoured from the peer of the current call, for its callId;
 *  - a finished callId is remembered, so a redelivered invite never rings again
 *    and a late `accept` for it is answered with `hangup`.
 */
import type { CallMedia, CallSignal, UserId } from '@shared/contracts';

export type CallPhase = 'ringing' | 'connecting' | 'live' | 'ended';

export type CallEndReason =
  /** I ended an answered call. */
  | 'hangup'
  /** The other side ended an answered call. */
  | 'remote_hangup'
  /** I gave up before they answered. */
  | 'cancelled'
  /** I declined an incoming call. */
  | 'declined'
  /** They declined, or were on another call. */
  | 'remote_declined'
  /** My outgoing call rang out. */
  | 'no_answer'
  /** An incoming call stopped before I answered. */
  | 'missed'
  /** The invite could not be sent (offline). */
  | 'failed';

export interface ActiveCall {
  callId: string;
  peerId: UserId;
  room: string;
  media: CallMedia;
  direction: 'in' | 'out';
  phase: CallPhase;
  /** Unix ms the call started ringing. */
  startedAt: number;
  /** Unix ms it went live; the call timer counts from here. */
  liveAt?: number;
  endedAt?: number;
  endReason?: CallEndReason;
  /** Bytes of signalling this call cost, both directions. */
  signalBytes: number;
}

export interface MachineState {
  call: ActiveCall | null;
  /** Recently finished callIds, newest last. */
  recent: readonly string[];
}

export type CallEvent =
  | { type: 'start'; callId: string; peerId: UserId; room: string; media: CallMedia; at: number }
  | { type: 'signal'; me: UserId; from: UserId; signal: CallSignal; at: number }
  | { type: 'accept'; at: number }
  | { type: 'decline'; at: number }
  | { type: 'hangup'; at: number }
  /** Media is up (or the call runs as signalling only). */
  | { type: 'connected'; callId: string; at: number }
  /** The ring timer fired. */
  | { type: 'timeout'; callId: string; at: number }
  /** The invite never left the phone. */
  | { type: 'failed'; callId: string; at: number }
  | { type: 'set_media'; media: CallMedia }
  /** The "call ended" state has been on screen long enough. */
  | { type: 'clear'; callId: string }
  /** Sign-out: drop whatever is going on. */
  | { type: 'reset'; at: number };

export type CallEffect =
  | { type: 'send'; to: UserId; signal: CallSignal }
  /** (Re)arm the ring timeout for this call. */
  | { type: 'ring_timer'; callId: string }
  | { type: 'stop_ring_timer' }
  /** Keep the ended call on screen briefly, then dispatch `clear`. */
  | { type: 'linger'; callId: string }
  | { type: 'open_overlay' }
  | { type: 'close_overlay' };

export interface StepResult {
  state: MachineState;
  effects: CallEffect[];
}

export const INITIAL: MachineState = { call: null, recent: [] };

const RECENT_MAX = 12;

/** UTF-8 size of a signal as it goes over the wire (JSON). */
export function signalBytes(signal: CallSignal): number {
  const json = JSON.stringify(signal);
  let bytes = 0;
  for (let i = 0; i < json.length; i++) {
    const code = json.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      // Surrogate pair: 4 bytes for the two code units together.
      bytes += 4;
      i += 1;
    } else bytes += 3;
  }
  return bytes;
}

/** A call that is ringing, connecting or live. An ended one lingering on screen does not count. */
export function isBusy(call: ActiveCall | null): boolean {
  return call !== null && call.phase !== 'ended';
}

function remember(recent: readonly string[], callId: string): readonly string[] {
  if (recent.includes(callId)) return recent;
  return [...recent, callId].slice(-RECENT_MAX);
}

function same(state: MachineState, effects: CallEffect[] = []): StepResult {
  return { state, effects };
}

function send(to: UserId, signal: CallSignal): CallEffect {
  return { type: 'send', to, signal };
}

/** Ends the current call; `tell` is the signal (if any) that lets the peer know. */
function finish(
  state: MachineState,
  call: ActiveCall,
  reason: CallEndReason,
  at: number,
  tell?: CallSignal,
): StepResult {
  const effects: CallEffect[] = [];
  let bytes = call.signalBytes;
  if (tell) {
    effects.push(send(call.peerId, tell));
    bytes += signalBytes(tell);
  }
  effects.push({ type: 'stop_ring_timer' }, { type: 'linger', callId: call.callId });
  return {
    state: {
      call: { ...call, phase: 'ended', endedAt: at, endReason: reason, signalBytes: bytes },
      recent: remember(state.recent, call.callId),
    },
    effects,
  };
}

function onInvite(
  state: MachineState,
  me: UserId,
  from: UserId,
  signal: Extract<CallSignal, { type: 'invite' }>,
  at: number,
): StepResult {
  const { call } = state;
  // Redelivered invite for the call we already have, or one that already finished.
  if (call?.callId === signal.callId || state.recent.includes(signal.callId)) return same(state);
  if (from === me) return same(state);

  if (call && call.phase !== 'ended') {
    const glare = call.direction === 'out' && call.phase === 'ringing' && call.peerId === from;
    if (!glare) return same(state, [send(from, { type: 'decline', callId: signal.callId })]);
    // Both of us pressed "call" at once. The invite of the smaller user id wins on
    // both phones: its sender keeps ringing out, the other adopts it and answers.
    if (from > me) return same(state);
    const answer: CallSignal = { type: 'accept', callId: signal.callId };
    return {
      state: {
        call: {
          callId: signal.callId,
          peerId: from,
          room: signal.room || call.room,
          media: call.media === 'video' || signal.media === 'video' ? 'video' : 'audio',
          direction: 'in',
          phase: 'connecting',
          startedAt: call.startedAt,
          signalBytes: call.signalBytes + signalBytes(signal) + signalBytes(answer),
        },
        recent: remember(state.recent, call.callId),
      },
      effects: [send(from, answer), { type: 'stop_ring_timer' }, { type: 'open_overlay' }],
    };
  }

  const effects: CallEffect[] = [];
  // An ended call may still be on screen; the new one is announced by the banner instead.
  if (call) effects.push({ type: 'close_overlay' });
  effects.push({ type: 'ring_timer', callId: signal.callId });
  return {
    state: {
      call: {
        callId: signal.callId,
        peerId: from,
        room: signal.room,
        media: signal.media,
        direction: 'in',
        phase: 'ringing',
        startedAt: at,
        signalBytes: signalBytes(signal),
      },
      recent: state.recent,
    },
    effects,
  };
}

function onSignal(
  state: MachineState,
  me: UserId,
  from: UserId,
  signal: CallSignal,
  at: number,
): StepResult {
  if (signal.type === 'invite') return onInvite(state, me, from, signal, at);

  const { call } = state;
  if (!call || call.callId !== signal.callId || call.peerId !== from || call.phase === 'ended') {
    // They answered a call we already gave up on and our hangup got lost: say it again.
    if (signal.type === 'accept' && state.recent.includes(signal.callId)) {
      return same(state, [send(from, { type: 'hangup', callId: signal.callId })]);
    }
    return same(state);
  }
  const counted: ActiveCall = { ...call, signalBytes: call.signalBytes + signalBytes(signal) };

  switch (signal.type) {
    case 'accept':
      if (call.direction !== 'out' || call.phase !== 'ringing') return same(state);
      return {
        state: { call: { ...counted, phase: 'connecting' }, recent: state.recent },
        effects: [{ type: 'stop_ring_timer' }],
      };
    case 'decline':
      // Only meaningful while it rings; after an answer the peer ends with `hangup`.
      if (call.phase !== 'ringing') return same(state);
      return finish(state, counted, call.direction === 'out' ? 'remote_declined' : 'missed', at);
    case 'hangup':
      return finish(
        state,
        counted,
        call.phase === 'ringing' ? (call.direction === 'out' ? 'remote_declined' : 'missed') : 'remote_hangup',
        at,
      );
  }
}

/** What my own "end" button means in each phase. */
function endByMe(state: MachineState, call: ActiveCall, at: number): StepResult {
  if (call.phase === 'ringing') {
    return call.direction === 'in'
      ? finish(state, call, 'declined', at, { type: 'decline', callId: call.callId })
      : finish(state, call, 'cancelled', at, { type: 'hangup', callId: call.callId });
  }
  return finish(state, call, 'hangup', at, { type: 'hangup', callId: call.callId });
}

export function step(state: MachineState, event: CallEvent): StepResult {
  const { call } = state;
  switch (event.type) {
    case 'start': {
      if (isBusy(call) || event.callId === call?.callId || state.recent.includes(event.callId)) {
        return same(state);
      }
      const invite: CallSignal = {
        type: 'invite',
        callId: event.callId,
        room: event.room,
        media: event.media,
      };
      return {
        state: {
          call: {
            callId: event.callId,
            peerId: event.peerId,
            room: event.room,
            media: event.media,
            direction: 'out',
            phase: 'ringing',
            startedAt: event.at,
            signalBytes: signalBytes(invite),
          },
          recent: state.recent,
        },
        effects: [
          send(event.peerId, invite),
          { type: 'ring_timer', callId: event.callId },
          { type: 'open_overlay' },
        ],
      };
    }

    case 'signal':
      return onSignal(state, event.me, event.from, event.signal, event.at);

    case 'accept': {
      if (!call || call.direction !== 'in' || call.phase !== 'ringing') return same(state);
      const answer: CallSignal = { type: 'accept', callId: call.callId };
      return {
        state: {
          call: { ...call, phase: 'connecting', signalBytes: call.signalBytes + signalBytes(answer) },
          recent: state.recent,
        },
        effects: [send(call.peerId, answer), { type: 'stop_ring_timer' }, { type: 'open_overlay' }],
      };
    }

    case 'decline':
    case 'hangup':
      return call && call.phase !== 'ended' ? endByMe(state, call, event.at) : same(state);

    case 'connected':
      if (!call || call.callId !== event.callId || call.phase !== 'connecting') return same(state);
      return { state: { call: { ...call, phase: 'live', liveAt: event.at }, recent: state.recent }, effects: [] };

    case 'timeout':
      if (!call || call.callId !== event.callId || call.phase !== 'ringing') return same(state);
      return call.direction === 'out'
        ? finish(state, call, 'no_answer', event.at, { type: 'hangup', callId: call.callId })
        : finish(state, call, 'missed', event.at);

    case 'failed':
      if (!call || call.callId !== event.callId || call.direction !== 'out' || call.phase !== 'ringing') {
        return same(state);
      }
      return finish(state, call, 'failed', event.at);

    case 'set_media':
      if (!call || call.phase === 'ended' || call.media === event.media) return same(state);
      return { state: { call: { ...call, media: event.media }, recent: state.recent }, effects: [] };

    case 'clear':
      if (!call || call.callId !== event.callId || call.phase !== 'ended') return same(state);
      return { state: { call: null, recent: state.recent }, effects: [{ type: 'close_overlay' }] };

    case 'reset': {
      if (!call) return same(state);
      const effects: CallEffect[] = [];
      let recent = state.recent;
      if (call.phase !== 'ended') {
        const ended = endByMe(state, call, event.at);
        recent = ended.state.recent;
        for (const effect of ended.effects) if (effect.type === 'send') effects.push(effect);
      }
      effects.push({ type: 'stop_ring_timer' }, { type: 'close_overlay' });
      return { state: { call: null, recent }, effects };
    }
  }
}
