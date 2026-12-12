import { describe, expect, it } from 'vitest';
import { liveViewState } from './viewState';

const publishing = { hasVideo: true, hasTrack: true };

describe('liveViewState', () => {
  it('passes room states through until connected', () => {
    for (const room of ['idle', 'connecting', 'reconnecting', 'error', 'not_configured'] as const) {
      expect(liveViewState({ room, videoPaused: false, publisher: publishing })).toBe(room);
    }
  });

  it('waits when nobody is publishing video', () => {
    expect(liveViewState({ room: 'connected', videoPaused: false })).toBe('waiting');
    expect(
      liveViewState({
        room: 'connected',
        videoPaused: false,
        publisher: { hasVideo: false, hasTrack: false },
      }),
    ).toBe('waiting');
  });

  it('is live once the track is subscribed', () => {
    expect(liveViewState({ room: 'connected', videoPaused: false, publisher: publishing })).toBe('live');
  });

  it('shows connecting while the subscription is still in flight', () => {
    expect(
      liveViewState({
        room: 'connected',
        videoPaused: false,
        publisher: { hasVideo: true, hasTrack: false },
      }),
    ).toBe('connecting');
  });

  it('never goes live on a weak link without the user asking', () => {
    expect(
      liveViewState({
        room: 'connected',
        videoPaused: true,
        publisher: { hasVideo: true, hasTrack: false },
      }),
    ).toBe('paused');
    // Even if a stale track is still attached while the unsubscribe is in flight.
    expect(liveViewState({ room: 'connected', videoPaused: true, publisher: publishing })).toBe('paused');
  });

  it('prefers "waiting" over "paused" when there is nothing to load anyway', () => {
    expect(liveViewState({ room: 'connected', videoPaused: true })).toBe('waiting');
  });
});
