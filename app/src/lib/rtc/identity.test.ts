import { describe, expect, it } from 'vitest';
import { identities } from '@shared/contracts';
import { parseIdentity, pickPublisher, userIdOf } from './identity';

describe('parseIdentity', () => {
  it('round-trips the identities from shared/contracts', () => {
    expect(parseIdentity(identities.user('NIBI-7K3F'))).toEqual({ role: 'user', userId: 'NIBI-7K3F' });
    expect(parseIdentity(identities.stageCam('main', 'pov-crowd'))).toEqual({
      role: 'stagecam',
      stageId: 'main',
      povId: 'pov-crowd',
    });
    expect(parseIdentity(identities.portal('gate-custom'))).toEqual({
      role: 'portal',
      gateId: 'gate-custom',
    });
  });

  it('marks anything else as unknown', () => {
    expect(parseIdentity('')).toEqual({ role: 'unknown', raw: '' });
    expect(parseIdentity('NIBI-7K3F')).toEqual({ role: 'unknown', raw: 'NIBI-7K3F' });
    expect(parseIdentity('user:')).toEqual({ role: 'unknown', raw: 'user:' });
    expect(parseIdentity('stagecam:main')).toEqual({ role: 'unknown', raw: 'stagecam:main' });
    expect(parseIdentity('stagecam:main:')).toEqual({ role: 'unknown', raw: 'stagecam:main:' });
    expect(parseIdentity('agent:x')).toEqual({ role: 'unknown', raw: 'agent:x' });
  });

  it('keeps extra separators inside the pov id', () => {
    expect(parseIdentity('stagecam:main:a:b')).toEqual({ role: 'stagecam', stageId: 'main', povId: 'a:b' });
  });
});

describe('userIdOf', () => {
  it('returns the user id only for users', () => {
    expect(userIdOf('user:NIBI-AB23')).toBe('NIBI-AB23');
    expect(userIdOf('portal:gate-custom')).toBeNull();
    expect(userIdOf('whatever')).toBeNull();
  });
});

describe('pickPublisher', () => {
  const viewer = { identity: 'user:NIBI-AAAA', hasVideo: false };
  const caller = { identity: 'user:NIBI-BBBB', hasVideo: true };
  const kiosk = { identity: 'portal:gate-custom', hasVideo: true };
  const cam = { identity: 'stagecam:main:front', hasVideo: true };

  it('returns nothing for an empty or video-less room', () => {
    expect(pickPublisher([])).toBeUndefined();
    expect(pickPublisher([viewer])).toBeUndefined();
  });

  it('prefers a dedicated camera over a user with video', () => {
    expect(pickPublisher([caller, viewer, cam])).toBe(cam);
    expect(pickPublisher([caller, kiosk])).toBe(kiosk);
  });

  it('falls back to a phone publishing as a user', () => {
    expect(pickPublisher([viewer, caller])).toBe(caller);
  });

  it('is strict when a prefix is given', () => {
    expect(pickPublisher([caller, kiosk], 'portal:')).toBe(kiosk);
    expect(pickPublisher([caller], 'portal:')).toBeUndefined();
  });

  it('returns a matching publisher that has no video yet so the view can wait for it', () => {
    const idle = { identity: 'portal:gate-custom', hasVideo: false };
    expect(pickPublisher([caller, idle], 'portal:')).toBe(idle);
  });
});
