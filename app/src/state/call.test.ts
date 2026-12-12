/**
 * The call store wired to a fake backend: timers, signals out, the call
 * overlay. The transition table itself is covered in features/call/machine.test.ts.
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { rooms } from '@shared/contracts';
import type { CallSignal, Profile } from '@shared/contracts';

const net = vi.hoisted(() => ({
  listeners: new Set<(from: string, signal: unknown) => void>(),
  sent: [] as { to: string; signal: unknown }[],
  fail: false,
}));

vi.mock('@/lib/backend', () => ({
  backend: {
    kind: 'mock',
    sendSignal: async (to: string, signal: unknown) => {
      if (net.fail) throw new Error('offline');
      net.sent.push({ to, signal });
    },
    onSignal: (cb: (from: string, signal: unknown) => void) => {
      net.listeners.add(cb);
      return () => {
        net.listeners.delete(cb);
      };
    },
  },
  isBotId: (id: string) => id.startsWith('NIBI-BT'),
}));

import { ENDED_LINGER_MS, RING_TIMEOUT_MS, closeCallScreen, useCall, wireCalls } from './call';
import { useSession } from './session';
import { useUi } from './ui';

const ME = 'NIBI-MMMM';
const PEER = 'NIBI-PPPP';
const OTHER = 'NIBI-XXXX';

const me: Profile = { id: ME, name: 'Me', photo: '', hue: 10, ticketCode: 'BP26-GA-TEST01', createdAt: 0 };

function emit(from: string, signal: CallSignal): void {
  for (const cb of [...net.listeners]) cb(from, signal);
}

function sentSignals(): CallSignal[] {
  return net.sent.map((s) => s.signal as CallSignal);
}

function overlayKinds(): string[] {
  return useUi.getState().overlays.map((o) => o.kind);
}

const call = () => useCall.getState().call;

let unwire: () => void = () => {};

beforeAll(() => {
  vi.useFakeTimers();
  useSession.setState({ me });
  unwire = wireCalls();
});

afterAll(() => {
  unwire();
  vi.useRealTimers();
});

beforeEach(() => {
  net.sent.length = 0;
  net.fail = false;
});

afterEach(async () => {
  // Whatever a test left behind: end it and let the summary time out.
  useCall.getState().hangup();
  await vi.advanceTimersByTimeAsync(ENDED_LINGER_MS + 100);
  useUi.getState().closeAll();
  expect(call()).toBeNull();
});

describe('outgoing call', () => {
  it('rings, invites the friend and opens the call screen', () => {
    useCall.getState().start(PEER, 'video');
    expect(call()).toMatchObject({
      peerId: PEER,
      room: rooms.call(ME, PEER),
      media: 'video',
      direction: 'out',
      phase: 'ringing',
    });
    expect(net.sent).toEqual([
      { to: PEER, signal: { type: 'invite', callId: call()?.callId, room: rooms.call(ME, PEER), media: 'video' } },
    ]);
    expect(overlayKinds()).toEqual(['call']);

    // A double tap must not start a second call or stack a second screen.
    useCall.getState().start(PEER, 'video');
    useCall.getState().start(OTHER, 'audio');
    expect(net.sent).toHaveLength(1);
    expect(overlayKinds()).toEqual(['call']);
  });

  it('does not call myself', () => {
    useCall.getState().start(ME, 'audio');
    expect(call()).toBeNull();
    expect(net.sent).toEqual([]);
  });

  it('is answered, goes live, and is ended by the other side', async () => {
    useCall.getState().start(PEER, 'audio');
    const id = call()?.callId ?? '';
    emit(PEER, { type: 'accept', callId: id });
    emit(PEER, { type: 'accept', callId: id });
    expect(call()?.phase).toBe('connecting');

    // Answered calls have no ring timeout.
    await vi.advanceTimersByTimeAsync(RING_TIMEOUT_MS + 1000);
    expect(call()?.phase).toBe('connecting');

    useCall.getState().setPhase('live');
    expect(call()?.phase).toBe('live');
    expect(call()?.liveAt).toBeTypeOf('number');

    await vi.advanceTimersByTimeAsync(5000);
    emit(PEER, { type: 'hangup', callId: id });
    expect(call()).toMatchObject({ phase: 'ended', endReason: 'remote_hangup' });
    expect(overlayKinds()).toEqual(['call']);

    await vi.advanceTimersByTimeAsync(ENDED_LINGER_MS + 10);
    expect(call()).toBeNull();
    expect(overlayKinds()).toEqual([]);
  });

  it('rings out after 30 s and tells the friend to stop ringing', async () => {
    useCall.getState().start(PEER, 'audio');
    const id = call()?.callId ?? '';
    await vi.advanceTimersByTimeAsync(RING_TIMEOUT_MS - 100);
    expect(call()?.phase).toBe('ringing');
    await vi.advanceTimersByTimeAsync(200);
    expect(call()).toMatchObject({ phase: 'ended', endReason: 'no_answer' });
    expect(sentSignals().at(-1)).toEqual({ type: 'hangup', callId: id });
  });

  it('ends as failed when the invite cannot be sent', async () => {
    net.fail = true;
    useCall.getState().start(PEER, 'audio');
    await vi.advanceTimersByTimeAsync(0);
    expect(call()).toMatchObject({ phase: 'ended', endReason: 'failed' });
  });

  it('hangup cancels, and the summary can be dismissed early', () => {
    useCall.getState().start(PEER, 'audio');
    const id = call()?.callId ?? '';
    useCall.getState().hangup();
    useCall.getState().hangup();
    expect(call()).toMatchObject({ phase: 'ended', endReason: 'cancelled' });
    expect(sentSignals().filter((s) => s.type === 'hangup')).toEqual([{ type: 'hangup', callId: id }]);
    useCall.getState().dismiss();
    expect(call()).toBeNull();
    expect(overlayKinds()).toEqual([]);
  });

  it('closes its own screen even with another overlay stacked on top', async () => {
    useCall.getState().start(PEER, 'audio');
    useUi.getState().open({ kind: 'settings' });
    expect(overlayKinds()).toEqual(['call', 'settings']);
    useCall.getState().hangup();
    await vi.advanceTimersByTimeAsync(ENDED_LINGER_MS + 10);
    expect(overlayKinds()).toEqual(['settings']);
  });

  it('keeps running while the call screen is hidden', async () => {
    useCall.getState().start(PEER, 'audio');
    closeCallScreen();
    expect(overlayKinds()).toEqual([]);
    expect(call()?.phase).toBe('ringing');
    emit(PEER, { type: 'accept', callId: call()?.callId ?? '' });
    expect(call()?.phase).toBe('connecting');
    // Answering does not force the screen back up.
    expect(overlayKinds()).toEqual([]);
  });
});

describe('incoming call', () => {
  const invite = (callId: string, media: 'audio' | 'video' = 'audio'): CallSignal => ({
    type: 'invite',
    callId,
    room: rooms.call(ME, PEER),
    media,
  });

  it('rings without opening the call screen; accepting opens it and tells the caller', () => {
    emit(PEER, invite('in-1', 'video'));
    emit(PEER, invite('in-1', 'video'));
    expect(call()).toMatchObject({ callId: 'in-1', peerId: PEER, direction: 'in', phase: 'ringing', media: 'video' });
    expect(overlayKinds()).toEqual([]);

    useCall.getState().accept();
    useCall.getState().accept();
    expect(call()?.phase).toBe('connecting');
    expect(sentSignals()).toEqual([{ type: 'accept', callId: 'in-1' }]);
    expect(net.sent[0].to).toBe(PEER);
    expect(overlayKinds()).toEqual(['call']);
  });

  it('declining tells the caller and never opens the screen', async () => {
    emit(PEER, invite('in-2'));
    useCall.getState().decline();
    expect(call()).toMatchObject({ phase: 'ended', endReason: 'declined' });
    expect(sentSignals()).toEqual([{ type: 'decline', callId: 'in-2' }]);
    expect(overlayKinds()).toEqual([]);
    // With nothing on screen the ended state clears quickly.
    await vi.advanceTimersByTimeAsync(500);
    expect(call()).toBeNull();
    // A redelivered invite for that call stays dead.
    emit(PEER, invite('in-2'));
    expect(call()).toBeNull();
  });

  it('becomes a missed call after 30 s, silently', async () => {
    emit(PEER, invite('in-3'));
    await vi.advanceTimersByTimeAsync(RING_TIMEOUT_MS + 10);
    expect(call()).toMatchObject({ phase: 'ended', endReason: 'missed' });
    expect(net.sent).toEqual([]);
  });

  it('is missed when the caller gives up', () => {
    emit(PEER, invite('in-4'));
    emit(PEER, { type: 'hangup', callId: 'in-4' });
    expect(call()).toMatchObject({ phase: 'ended', endReason: 'missed' });
  });

  it('a second caller is told we are busy and the first call is untouched', () => {
    emit(PEER, invite('in-5'));
    emit(OTHER, { type: 'invite', callId: 'in-6', room: rooms.call(ME, OTHER), media: 'audio' });
    expect(call()).toMatchObject({ callId: 'in-5', phase: 'ringing' });
    expect(net.sent).toEqual([{ to: OTHER, signal: { type: 'decline', callId: 'in-6' } }]);
  });

  it('signals from anyone but the peer are ignored', () => {
    emit(PEER, invite('in-7'));
    emit(OTHER, { type: 'hangup', callId: 'in-7' });
    expect(call()?.phase).toBe('ringing');
  });
});

describe('wiring', () => {
  it('shares one backend subscription between boot and CallHost', () => {
    expect(net.listeners.size).toBe(1);
    const second = wireCalls();
    expect(net.listeners.size).toBe(1);
    second();
    second();
    expect(net.listeners.size).toBe(1);
  });

  it('signing out drops the call, tells the peer and closes the screen', () => {
    useCall.getState().start(PEER, 'audio');
    const id = call()?.callId ?? '';
    useSession.setState({ me: null });
    expect(call()).toBeNull();
    expect(overlayKinds()).toEqual([]);
    expect(sentSignals().at(-1)).toEqual({ type: 'hangup', callId: id });
    useSession.setState({ me });
  });

  it('ignores signals while signed out', () => {
    useSession.setState({ me: null });
    emit(PEER, { type: 'invite', callId: 'in-9', room: 'call-x', media: 'audio' });
    expect(call()).toBeNull();
    useSession.setState({ me });
  });
});
