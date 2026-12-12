import { create } from 'zustand';
import type { Permission } from './sources';

export interface LocationStatus {
  /** `unknown` until the first permission check has answered. */
  permission: Permission | 'unknown';
  /** The foreground watcher is running. */
  tracking: boolean;
  /** The Android foreground service (60 s background ping) is running. */
  background: boolean;
  /** A permission request started by the user is in flight. */
  busy: boolean;
  /** The user closed the prompt; it stays away until the app restarts. */
  dismissed: boolean;
}

/**
 * What the location engine is doing, for the permission prompt and anything
 * else that wants to say "locating…". The position itself lives in
 * `useFriends.myFix`.
 */
export const useLocationStatus = create<LocationStatus>()(() => ({
  permission: 'unknown',
  tracking: false,
  background: false,
  busy: false,
  dismissed: false,
}));
