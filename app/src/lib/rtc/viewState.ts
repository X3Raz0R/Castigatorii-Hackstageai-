/** What a one-publisher viewer (<LiveView>) should show. Pure, unit-tested. */

export type LiveViewState =
  | 'idle'
  | 'connecting'
  /** Connected, but the camera is not publishing (yet). */
  | 'waiting'
  | 'live'
  /** Weak link: video is held back until the user taps "load anyway". */
  | 'paused'
  | 'reconnecting'
  | 'not_configured'
  | 'error';

export interface LiveViewInput {
  /** `LiveRoom['state']` */
  room: 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error' | 'not_configured';
  videoPaused: boolean;
  /** The picked publisher, if any is in the room. */
  publisher?: { hasVideo: boolean; hasTrack: boolean };
}

export function liveViewState(input: LiveViewInput): LiveViewState {
  if (input.room !== 'connected') return input.room;
  if (!input.publisher?.hasVideo) return 'waiting';
  // Checked before `hasTrack`: on a weak link there is deliberately no track.
  if (input.videoPaused) return 'paused';
  // Publishing, link is fine, subscription still in flight.
  return input.publisher.hasTrack ? 'live' : 'connecting';
}
