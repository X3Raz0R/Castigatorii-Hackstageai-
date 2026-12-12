import { describe, expect, it } from 'vitest';
import { rooms } from '@shared/contracts';
import type { Pov } from '@shared/contracts';
import { CROWD_POV, STAGE_CAM_POV, nextActivePov, recordingSources, stageCamRoom, stagePovs } from './povs';

const stage = (povs: Pov[] = []) => ({ id: 'main', povs });

describe('stagePovs', () => {
  it('offers a live stage cam and a recorded crowd cam', () => {
    const povs = stagePovs(stage());
    expect(povs.map((p) => [p.id, p.kind, p.label])).toEqual([
      [STAGE_CAM_POV, 'live', 'stageCam'],
      [CROWD_POV, 'recording', 'crowdCam'],
    ]);
    expect(povs[0].room).toBe(rooms.stagePov('main', 'cam1'));
    expect(stageCamRoom('main')).toBe('stage-main-cam1');
  });

  it('ignores whatever room the stage data names, so viewer and camera always match', () => {
    const povs = stagePovs(stage([{ id: 'x', label: 'X', kind: 'live', room: 'somewhere-else' }]));
    expect(povs[0].room).toBe('stage-main-cam1');
  });
});

describe('recordingSources', () => {
  it('tries the per-stage file, then the shared one', () => {
    expect(recordingSources(stage())).toEqual(['/povs/main.mp4', '/povs/crowd.mp4']);
  });

  it('puts a src from the stage data first and respects the base path', () => {
    const povs: Pov[] = [{ id: 'wide', label: 'Wide', kind: 'recording', src: 'povs/special.mp4' }];
    expect(recordingSources(stage(povs), '/app/')).toEqual([
      '/app/povs/special.mp4',
      '/app/povs/main.mp4',
      '/app/povs/crowd.mp4',
    ]);
  });

  it('keeps absolute URLs and removes duplicates', () => {
    const povs: Pov[] = [
      { id: 'a', label: 'A', kind: 'recording', src: 'https://cdn.example/clip.mp4' },
      { id: 'b', label: 'B', kind: 'recording', src: '/povs/main.mp4' },
    ];
    expect(recordingSources(stage(povs))).toEqual(['https://cdn.example/clip.mp4', '/povs/main.mp4', '/povs/crowd.mp4']);
  });
});

describe('nextActivePov', () => {
  const base = { active: CROWD_POV, userPicked: false, liveId: STAGE_CAM_POV, promoted: false } as const;

  it('promotes the live camera the first time it is on air', () => {
    expect(nextActivePov({ ...base, liveState: 'live' })).toEqual({ active: STAGE_CAM_POV, promoted: true });
  });

  it('does not promote while waiting, paused or unconfigured', () => {
    for (const liveState of ['waiting', 'paused', 'connecting', 'not_configured', 'error'] as const) {
      expect(nextActivePov({ ...base, liveState })).toEqual({ active: CROWD_POV, promoted: false });
    }
  });

  it('never overrides a choice the user made, and promotes only once', () => {
    expect(nextActivePov({ ...base, userPicked: true, liveState: 'live' }).active).toBe(CROWD_POV);
    expect(nextActivePov({ ...base, promoted: true, liveState: 'live' }).active).toBe(CROWD_POV);
  });
});
