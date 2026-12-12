import { describe, expect, it } from 'vitest';
import { topics } from '@shared/contracts';
import {
  DEFAULT_NS,
  cleanNs,
  clientIdFor,
  decodeNudge,
  decodeSignal,
  desiredSubscriptions,
  diffSubscriptions,
  encodeNudge,
  encodeSignal,
  isStaleInvite,
  parseTopic,
  presenceTopic,
} from './topics';

describe('namespace', () => {
  it('keeps a clean namespace and makes others a single topic level', () => {
    expect(cleanNs('hackstage-42')).toBe('hackstage-42');
    expect(cleanNs(' a/b+#c d ')).toBe('a_b__c_d');
    expect(cleanNs('')).toBe(DEFAULT_NS);
    expect(cleanNs(undefined)).toBe(DEFAULT_NS);
  });
});

describe('topic layout', () => {
  const ns = 'test';

  it('builds the contract topics', () => {
    expect(topics.location(ns, 'NIBI-AAAA')).toBe('nibi/test/loc/NIBI-AAAA');
    expect(topics.signal(ns, 'NIBI-AAAA')).toBe('nibi/test/sig/NIBI-AAAA');
    expect(topics.nudge(ns, 'NIBI-AAAA')).toBe('nibi/test/nudge/NIBI-AAAA');
    expect(presenceTopic(ns, 'NIBI-AAAA')).toBe('nibi/test/pres/NIBI-AAAA');
  });

  it('parses its own topics and rejects everything else', () => {
    expect(parseTopic(ns, 'nibi/test/loc/NIBI-AAAA')).toEqual({ kind: 'loc', id: 'NIBI-AAAA' });
    expect(parseTopic(ns, 'nibi/test/sig/NIBI-B')).toEqual({ kind: 'sig', id: 'NIBI-B' });
    expect(parseTopic(ns, 'nibi/other/loc/NIBI-AAAA')).toBeNull();
    expect(parseTopic(ns, 'nibi/test/foo/NIBI-AAAA')).toBeNull();
    expect(parseTopic(ns, 'nibi/test/loc/')).toBeNull();
    expect(parseTopic(ns, 'nibi/test/loc/a/b')).toBeNull();
  });

  it('subscribes to my inboxes at QoS 1 and each friend at QoS 0, never to myself', () => {
    const subs = desiredSubscriptions(ns, 'NIBI-ME22', ['NIBI-FR33', 'NIBI-ME22']);
    expect(subs).toEqual({
      'nibi/test/sig/NIBI-ME22': 1,
      'nibi/test/nudge/NIBI-ME22': 1,
      'nibi/test/loc/NIBI-FR33': 0,
      'nibi/test/pres/NIBI-FR33': 0,
    });
  });

  it('diffs subscriptions when the friend list changes', () => {
    const before = desiredSubscriptions(ns, 'NIBI-ME22', ['NIBI-AAAA']);
    const after = desiredSubscriptions(ns, 'NIBI-ME22', ['NIBI-BBBB']);
    const diff = diffSubscriptions(Object.keys(before), after);
    expect(diff.add).toEqual({ 'nibi/test/loc/NIBI-BBBB': 0, 'nibi/test/pres/NIBI-BBBB': 0 });
    expect(diff.remove.sort()).toEqual(['nibi/test/loc/NIBI-AAAA', 'nibi/test/pres/NIBI-AAAA']);
  });

  it('derives a stable client id per user and device', () => {
    expect(clientIdFor(ns, 'NIBI-ME22', 'ab-12/cd')).toBe('nibi-test-NIBI-ME22-ab12cd');
    expect(clientIdFor(ns, 'NIBI-ME22', '')).toBe('nibi-test-NIBI-ME22-x');
  });
});

describe('envelopes', () => {
  it('round-trips call signals and rejects junk', () => {
    const text = encodeSignal('NIBI-AAAA', { type: 'invite', callId: 'c1', room: 'r', media: 'video' }, 5);
    expect(decodeSignal(text)).toEqual({
      from: 'NIBI-AAAA',
      signal: { type: 'invite', callId: 'c1', room: 'r', media: 'video' },
      ts: 5,
    });
    expect(decodeSignal('not json')).toBeNull();
    expect(decodeSignal(JSON.stringify({ from: 'x', signal: { type: 'invite', callId: 'c' } }))).toBeNull();
    expect(decodeSignal(JSON.stringify({ from: 'x', signal: { type: 'boom', callId: 'c' } }))).toBeNull();
  });

  it('round-trips nudges', () => {
    expect(decodeNudge(encodeNudge('NIBI-AAAA', { k: 'friends' }))).toEqual({
      from: 'NIBI-AAAA',
      nudge: { k: 'friends' },
    });
    expect(decodeNudge(encodeNudge('NIBI-AAAA', { k: 'msg', c: 'dm-x', i: 'm1' }))?.nudge).toEqual({
      k: 'msg',
      c: 'dm-x',
      i: 'm1',
    });
    expect(decodeNudge('{"k":"msg","f":"x"}')).toBeNull();
  });

  it('drops only old invites replayed right after reconnecting', () => {
    const invite = { from: 'a', signal: { type: 'invite' as const, callId: 'c', room: 'r', media: 'audio' as const }, ts: 0 };
    expect(isStaleInvite(invite, 60_000, 59_000)).toBe(true);
    expect(isStaleInvite(invite, 60_000, 10_000)).toBe(false); // live delivery, wrong clock
    expect(isStaleInvite({ ...invite, ts: 55_000 }, 60_000, 59_000)).toBe(false);
    expect(isStaleInvite({ ...invite, signal: { type: 'hangup', callId: 'c' } }, 60_000, 59_000)).toBe(false);
  });
});
