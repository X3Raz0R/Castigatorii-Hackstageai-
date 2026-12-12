/**
 * The two points of view every stage offers in the stage sheet:
 *   "Stage cam"  — live, published by a phone running the stage-camera screen;
 *   "Crowd cam"  — a recording bundled in the app, or a generated visual when
 *                  no file has been dropped into public/povs/.
 *
 * Derived here rather than read from `stage.povs` so the viewer and the
 * stage-camera screen always agree on the room, whatever the map data says.
 */
import { rooms } from '@shared/contracts';
import type { Stage } from '@shared/contracts';

export const STAGE_CAM_POV = 'cam1';
export const CROWD_POV = 'crowd';

export interface StagePov {
  id: string;
  kind: 'live' | 'recording';
  /** Which label in strings.ts names it. */
  label: 'stageCam' | 'crowdCam';
  /** LiveKit room, for `kind: 'live'`. */
  room?: string;
  /** Candidate video URLs for `kind: 'recording'`, tried in order; may all be missing. */
  sources: string[];
}

function withBase(base: string, path: string): string {
  if (/^(https?:|blob:|data:)/.test(path)) return path;
  return `${base.endsWith('/') ? base : `${base}/`}${path.replace(/^\//, '')}`;
}

export function stageCamRoom(stageId: string): string {
  return rooms.stagePov(stageId, STAGE_CAM_POV);
}

/**
 * Recording candidates: a `src` set in the stage data, then
 * `povs/<stageId>.mp4`, then one shared `povs/crowd.mp4` for every stage.
 */
export function recordingSources(stage: Pick<Stage, 'id' | 'povs'>, base = '/'): string[] {
  const fromData = stage.povs.filter((p) => p.kind === 'recording' && p.src).map((p) => p.src as string);
  const all = [...fromData, `povs/${stage.id}.mp4`, 'povs/crowd.mp4'].map((p) => withBase(base, p));
  return [...new Set(all)];
}

export function stagePovs(stage: Pick<Stage, 'id' | 'povs'>, base = '/'): StagePov[] {
  return [
    { id: STAGE_CAM_POV, kind: 'live', label: 'stageCam', room: stageCamRoom(stage.id), sources: [] },
    { id: CROWD_POV, kind: 'recording', label: 'crowdCam', sources: recordingSources(stage, base) },
  ];
}

export type LiveState = 'idle' | 'connecting' | 'waiting' | 'live' | 'paused' | 'reconnecting' | 'not_configured' | 'error';

/**
 * Which view is large. The recording leads (it always shows something); the
 * live camera takes over the first time it is really on air, unless the user
 * has already chosen for themselves.
 */
export function nextActivePov(input: {
  active: string;
  userPicked: boolean;
  liveId: string;
  liveState: LiveState;
  promoted: boolean;
}): { active: string; promoted: boolean } {
  if (input.liveState === 'live' && !input.userPicked && !input.promoted) {
    return { active: input.liveId, promoted: true };
  }
  return { active: input.active, promoted: input.promoted };
}
