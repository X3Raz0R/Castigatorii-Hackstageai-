/**
 * 1:1 calls between friends: the store around the pure machine in
 * `features/call/machine.ts`. It owns the timers, sends the signals and opens
 * or closes the `call` overlay. Media is not joined here — `CallHost` holds the
 * LiveKit room and calls `setPhase('live')` once it is up.
 */
import { create } from 'zustand';
import { rooms } from '@shared/contracts';
import type { CallMedia, CallSignal, Unsub, UserId } from '@shared/contracts';
import { INITIAL, step } from '@/features/call/machine';
import type { ActiveCall, CallEffect, CallEvent, CallPhase } from '@/features/call/machine';
import { backend } from '@/lib/backend';
import { uuid } from '@/lib/ids';
import { usePlayer } from './player';
import { useSession } from './session';
import { useUi } from './ui';

export type { ActiveCall, CallEndReason, CallPhase } from '@/features/call/machine';

export interface CallState {
  call: ActiveCall | null;
  /** Rings a friend. A no-op while another call is in progress. */
  start(friendId: UserId, media: CallMedia): void;
  accept(): void;
  decline(): void;
  hangup(): void;
  /** `'live'` once media is up (or the call runs as signalling only); `'ended'` hangs up. */
  setPhase(phase: CallPhase): void;
  setMedia(media: CallMedia): void;
  /** Leaves the "call ended" state now instead of waiting for it to fade. */
  dismiss(): void;
}

export const RING_TIMEOUT_MS = 30_000;
/** How long the end-of-call summary stays on the call screen. */
export const ENDED_LINGER_MS = 2800;
/** With no call screen open there is nothing to read; just let the banner animate out. */
const ENDED_LINGER_HIDDEN_MS = 400;

const CAPTURE_OVERLAYS = new Set<string>(['camera', 'stageCam', 'addFriend', 'portalCall']);

let recent = INITIAL.recent;
let ringTimer: ReturnType<typeof setTimeout> | null = null;
let lingerTimer: ReturnType<typeof setTimeout> | null = null;

function clearTimer(handle: ReturnType<typeof setTimeout> | null): null {
  if (handle) clearTimeout(handle);
  return null;
}

export function callScreenOpen(): boolean {
  return useUi.getState().overlays.some((o) => o.kind === 'call');
}

/** Brings the call screen up (again) for the current call. */
export function openCallScreen(): void {
  if (!callScreenOpen()) useUi.getState().open({ kind: 'call' });
}

/** Hides the call screen wherever it sits in the overlay stack; the call itself goes on. */
export function closeCallScreen(): void {
  if (callScreenOpen()) {
    useUi.setState((s) => ({ overlays: s.overlays.filter((o) => o.kind !== 'call') }));
  }
}

function run(effect: CallEffect): void {
  switch (effect.type) {
    case 'send': {
      const { to, signal } = effect;
      backend.sendSignal(to, signal).catch((err: unknown) => {
        console.warn('[nibi] call signal not delivered', signal.type, err);
        // An invite that never left the phone would ring into the void for 30 s.
        if (signal.type === 'invite') dispatch({ type: 'failed', callId: signal.callId, at: Date.now() });
      });
      return;
    }
    case 'ring_timer': {
      const { callId } = effect;
      ringTimer = clearTimer(ringTimer);
      lingerTimer = clearTimer(lingerTimer);
      ringTimer = setTimeout(() => {
        ringTimer = null;
        dispatch({ type: 'timeout', callId, at: Date.now() });
      }, RING_TIMEOUT_MS);
      return;
    }
    case 'stop_ring_timer':
      ringTimer = clearTimer(ringTimer);
      return;
    case 'linger': {
      const { callId } = effect;
      lingerTimer = clearTimer(lingerTimer);
      lingerTimer = setTimeout(
        () => {
          lingerTimer = null;
          dispatch({ type: 'clear', callId });
        },
        callScreenOpen() ? ENDED_LINGER_MS : ENDED_LINGER_HIDDEN_MS,
      );
      return;
    }
    case 'open_overlay':
      // A stage snippet must not keep playing into the microphone.
      usePlayer.getState().stop();
      // Most Android WebViews cannot open a second camera while one is held,
      // so screens that capture (snap camera, QR scanner, stage cam, portal
      // call) close before the call joins with its own camera and mic.
      useUi.setState((s) => {
        const overlays = s.overlays.filter((o) => !CAPTURE_OVERLAYS.has(o.kind));
        return overlays.length === s.overlays.length ? s : { overlays };
      });
      openCallScreen();
      return;
    case 'close_overlay':
      closeCallScreen();
      return;
  }
}

function dispatch(event: CallEvent): void {
  const before = useCall.getState().call;
  const { state, effects } = step({ call: before, recent }, event);
  recent = state.recent;
  if (state.call !== before) useCall.setState({ call: state.call });
  for (const effect of effects) run(effect);
}

function receive(from: UserId, signal: CallSignal): void {
  const me = useSession.getState().me?.id;
  if (!me) return;
  dispatch({ type: 'signal', me, from, signal, at: Date.now() });
}

export const useCall = create<CallState>()((_set, get) => ({
  call: null,

  start(friendId, media) {
    const me = useSession.getState().me?.id;
    if (!me || !friendId || friendId === me) return;
    dispatch({
      type: 'start',
      callId: uuid(),
      peerId: friendId,
      room: rooms.call(me, friendId),
      media,
      at: Date.now(),
    });
  },

  accept: () => dispatch({ type: 'accept', at: Date.now() }),
  decline: () => dispatch({ type: 'decline', at: Date.now() }),
  hangup: () => dispatch({ type: 'hangup', at: Date.now() }),

  setPhase(phase) {
    const call = get().call;
    if (!call) return;
    if (phase === 'live') dispatch({ type: 'connected', callId: call.callId, at: Date.now() });
    else if (phase === 'ended') dispatch({ type: 'hangup', at: Date.now() });
    // 'ringing' and 'connecting' are only ever reached through signals.
  },

  setMedia: (media) => dispatch({ type: 'set_media', media }),

  dismiss() {
    const call = get().call;
    if (call?.phase === 'ended') {
      lingerTimer = clearTimer(lingerTimer);
      dispatch({ type: 'clear', callId: call.callId });
    }
  },
}));

let wired = 0;
let unwire: Unsub | null = null;

/**
 * Subscribes the store to incoming call signals. Called from boot and again by
 * `CallHost`; however many callers there are, there is one subscription.
 */
export function wireCalls(): Unsub {
  wired += 1;
  if (!unwire) {
    const offSignal = backend.onSignal(receive);
    // Signing out (or switching profile) must not leave a call ringing for nobody.
    const offSession = useSession.subscribe((state, prev) => {
      if ((state.me?.id ?? null) !== (prev.me?.id ?? null)) dispatch({ type: 'reset', at: Date.now() });
    });
    unwire = () => {
      offSignal();
      offSession();
    };
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    wired -= 1;
    if (wired === 0 && unwire) {
      unwire();
      unwire = null;
    }
  };
}
