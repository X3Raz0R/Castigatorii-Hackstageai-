/**
 * The media side of the current call, shared between `CallHost` (which owns
 * the LiveKit room so audio survives hiding the call screen) and `CallScreen`
 * (which draws it). Only `CallHost` writes here.
 */
import { create } from 'zustand';
import type { LiveRoom } from '@/lib/rtc';
import { NO_MEDIA } from './summary';
import type { MediaSeconds } from './summary';

/** Why video is being held back: the app-wide link is weak, or LiveKit measures a poor connection. */
export type VideoHold = 'link' | 'quality' | null;

export interface CallSession {
  live: LiveRoom;
  videoHold: VideoHold;
  /** The user's override: bring video back on a weak signal (lowest layer). */
  resumeVideo(): void;
  /** The other side was in the room and dropped out; the call ends if they stay away. */
  peerGone: boolean;
  /** Media seconds of the call `secondsFor` names — kept after it ends for the summary. */
  seconds: MediaSeconds;
  secondsFor: string | null;
}

const noop = async (): Promise<void> => {};

/** What the screen draws before the room exists and after it is gone. */
export const IDLE_ROOM: LiveRoom = {
  state: 'idle',
  error: null,
  errorCode: null,
  mediaError: null,
  remote: [],
  local: { micEnabled: false, camEnabled: false, facing: 'user', connectionQuality: 'unknown' },
  videoPaused: false,
  setMic: noop,
  setCam: noop,
  flip: noop,
  disconnect: () => {},
  loadVideo: () => {},
  retry: () => {},
};

export const useCallSession = create<CallSession>()(() => ({
  live: IDLE_ROOM,
  videoHold: null,
  resumeVideo: () => {},
  peerGone: false,
  seconds: NO_MEDIA,
  secondsFor: null,
}));
