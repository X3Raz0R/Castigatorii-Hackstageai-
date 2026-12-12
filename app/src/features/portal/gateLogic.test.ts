import { describe, expect, it } from 'vitest';
import { LOCATION_STALE_MS } from '@shared/contracts';
import type { Conversation, Friend, FriendStatus, Gate, LngLat, LocationFix, Pov } from '@shared/contracts';
import { metresToLngLat } from '@/lib/geo';
import {
  callStatus,
  formatClock,
  friendsNear,
  gatePin,
  generatedSeed,
  generatedVariant,
  initialLargePov,
  meetTargets,
  nameList,
  onPortal,
  povSource,
} from './gateLogic';

const NOW = 1_800_000_000_000;
const GATE: LngLat = [28.61, 43.85];

function friend(id: string, name: string, status: FriendStatus = 'accepted'): Friend {
  return {
    profile: { id, name, photo: '', hue: 10, ticketCode: 'BP26-GA-AAAAAA', createdAt: 0 },
    status,
    since: 0,
  };
}

function fixAt(userId: string, east: number, north: number, age = 0): LocationFix {
  const [lng, lat] = metresToLngLat(GATE, east, north);
  return { userId, lat, lng, acc: 5, ts: NOW - age };
}

describe('friendsNear', () => {
  const friends = [friend('A', 'Ana'), friend('B', 'Bogdan'), friend('C', 'Carmen'), friend('D', 'Dan', 'pending_out')];

  it('counts accepted friends within 40 m, closest first', () => {
    const fixes = {
      A: fixAt('A', 30, 0),
      B: fixAt('B', 5, 5),
      C: fixAt('C', 41, 0),
      D: fixAt('D', 1, 1),
    };
    expect(friendsNear(GATE, friends, fixes, NOW).map((f) => f.profile.id)).toEqual(['B', 'A']);
  });

  it('ignores stale fixes and friends without a fix', () => {
    const fixes = { A: fixAt('A', 3, 0, LOCATION_STALE_MS + 1), B: fixAt('B', 3, 0, LOCATION_STALE_MS - 1) };
    expect(friendsNear(GATE, friends, fixes, NOW).map((f) => f.profile.id)).toEqual(['B']);
  });

  it('honours a custom radius', () => {
    expect(friendsNear(GATE, friends, { C: fixAt('C', 41, 0) }, NOW, 50)).toHaveLength(1);
  });
});

describe('nameList', () => {
  it('shortens long lists', () => {
    expect(nameList(['Ana'])).toBe('Ana');
    expect(nameList(['Ana', 'Mihai'])).toBe('Ana, Mihai');
    expect(nameList(['Ana', 'Mihai', 'Ioana', 'Radu'])).toBe('Ana, Mihai +2');
  });
});

const here: Pov = { id: 'here', label: 'This side', kind: 'recording' };
const far: Pov = { id: 'far', label: 'Far side', kind: 'recording' };
const live: Pov = { id: 'portal', label: 'Portal', kind: 'live', room: 'portal-gate-custom' };

function gate(kind: Gate['kind'], povs: [Pov, Pov]): Gate {
  return {
    id: `gate-${kind}`,
    venueId: 'nibiru',
    kind,
    role: 'meeting',
    name: kind === 'city' ? 'Tokyo' : 'Lumo',
    subtitle: '',
    color: '#F2A133',
    position: GATE,
    povs,
    callable: kind === 'custom',
  };
}

describe('povSource', () => {
  it('shows live rooms as live', () => {
    expect(povSource(live, 'weak')).toBe('live');
    expect(povSource({ ...live, room: undefined }, 'online')).toBe('generated');
  });

  it('falls back to the generated scene without footage', () => {
    expect(povSource(far, 'online')).toBe('generated');
  });

  it('plays bundled recordings on any link but never pulls remote ones on a weak link', () => {
    expect(povSource({ ...far, src: '/povs/tokyo.mp4' }, 'offline')).toBe('recording');
    expect(povSource({ ...far, src: 'https://cdn.example/tokyo.mp4' }, 'online')).toBe('recording');
    expect(povSource({ ...far, src: 'https://cdn.example/tokyo.mp4' }, 'weak')).toBe('generated');
    expect(povSource({ ...far, src: '//cdn.example/tokyo.mp4' }, 'offline')).toBe('generated');
  });
});

describe('generated scenes', () => {
  it('draws the festival on this side and the city on the far side', () => {
    const city = gate('city', [here, far]);
    expect(generatedVariant(city, here)).toBe('festival');
    expect(generatedVariant(city, far)).toBe('city');
    expect(generatedSeed(city, far)).toBe('Tokyo');
    expect(generatedSeed(city, here)).toBe('nibiru:gate-city');
  });

  it('draws a light pattern for sponsors and the Portal', () => {
    const sponsor = gate('sponsor', [here, far]);
    expect(generatedVariant(sponsor, here)).toBe('festival');
    expect(generatedVariant(sponsor, far)).toBe('pattern');
    expect(generatedSeed(sponsor, far)).toBe('Lumo');
    expect(generatedVariant(gate('custom', [live, far]), far)).toBe('pattern');
  });

  it('opens on the live Portal, else on the far side', () => {
    expect(initialLargePov(gate('custom', [live, far]))).toBe(0);
    expect(initialLargePov(gate('city', [here, far]))).toBe(1);
  });
});

describe('meetTargets', () => {
  const friends = [friend('A', 'Ana'), friend('B', 'Bogdan'), friend('C', 'Carmen', 'pending_in')];
  const conversations: Conversation[] = [
    { id: 'g1', kind: 'group', name: 'Crew', memberIds: ['ME', 'A', 'B'], createdAt: 1 },
    { id: 'd1', kind: 'dm', name: '', memberIds: ['ME', 'A'], createdAt: 2 },
    { id: 'd2', kind: 'dm', name: '', memberIds: ['Z', 'ME'], createdAt: 3 },
  ];

  it('lists conversations, then accepted friends without a chat', () => {
    const targets = meetTargets(conversations, friends, 'ME');
    expect(targets.map((t) => t.key)).toEqual(['c:g1', 'c:d1', 'c:d2', 'u:B']);
    expect(targets[0]).toMatchObject({ name: 'Crew', group: true, members: 3 });
    expect(targets[1]).toMatchObject({ name: 'Ana', convId: 'd1', userId: 'A', group: false });
    // A DM with someone who is not (or no longer) a friend still works, shown by id.
    expect(targets[2]).toMatchObject({ name: 'Z', userId: 'Z' });
    expect(targets[2].profile).toBeUndefined();
    expect(targets[3]).toMatchObject({ name: 'Bogdan', userId: 'B' });
    expect(targets[3].convId).toBeUndefined();
  });

  it('is empty with nobody to talk to', () => {
    expect(meetTargets([], [friend('C', 'Carmen', 'pending_out')], 'ME')).toEqual([]);
  });
});

describe('gatePin', () => {
  it('points at the gate', () => {
    expect(gatePin(gate('city', [here, far]))).toEqual({
      kind: 'pin',
      lat: GATE[1],
      lng: GATE[0],
      label: 'Tokyo',
      venueId: 'nibiru',
      poiId: 'gate-city',
    });
  });
});

describe('callStatus', () => {
  it('maps the viewer state to what the caller is told', () => {
    expect(callStatus('idle', 'online', null)).toBe('calling');
    expect(callStatus('connecting', 'online', null)).toBe('calling');
    expect(callStatus('live', 'online', null)).toBe('live');
    expect(callStatus('waiting', 'online', null)).toBe('portal_offline');
    expect(callStatus('paused', 'weak', null)).toBe('audio_only');
    expect(callStatus('not_configured', 'online', null)).toBe('not_configured');
  });

  it('tells a dead link from a reconnect, and a duplicate session from a failure', () => {
    expect(callStatus('reconnecting', 'offline', null)).toBe('no_connection');
    expect(callStatus('reconnecting', 'weak', null)).toBe('reconnecting');
    expect(callStatus('error', 'online', 'taken')).toBe('taken');
    expect(callStatus('error', 'online', 'unknown')).toBe('failed');
  });

  it('runs the timer only while the Portal is reached', () => {
    expect(onPortal('live')).toBe(true);
    expect(onPortal('audio_only')).toBe(true);
    expect(onPortal('portal_offline')).toBe(false);
    expect(onPortal('calling')).toBe(false);
  });
});

describe('formatClock', () => {
  it('formats elapsed time', () => {
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(7_900)).toBe('0:07');
    expect(formatClock(760_000)).toBe('12:40');
    expect(formatClock(3_723_000)).toBe('1:02:03');
    expect(formatClock(-5)).toBe('0:00');
  });
});
