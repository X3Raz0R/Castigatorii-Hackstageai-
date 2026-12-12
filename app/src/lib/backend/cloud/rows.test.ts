import { describe, expect, it } from 'vitest';
import type { LocationFix } from '@shared/contracts';
import { extensionFor, mediaPath } from './media';
import {
  conversationFromRow,
  dmId,
  friendFromListRow,
  friendFromRow,
  friendStatus,
  locationFromRow,
  locationToRow,
  messageFromRow,
  normaliseTicketCode,
  pairOf,
  parseBody,
  planFriendRequest,
  profileFromRow,
} from './rows';
import type { FriendListRow, FriendshipRow } from './rows';

const ME = 'NIBI-MMMM';
const YOU = 'NIBI-BBBB';

describe('friendship rows ↔ Friend', () => {
  it('stores each pair once, smaller id first', () => {
    expect(pairOf(ME, YOU)).toEqual({ a: YOU, b: ME });
    expect(pairOf(YOU, ME)).toEqual({ a: YOU, b: ME });
  });

  it('maps status from each side', () => {
    expect(friendStatus({ status: 'pending', requested_by: ME }, ME)).toBe('pending_out');
    expect(friendStatus({ status: 'pending', requested_by: ME }, YOU)).toBe('pending_in');
    expect(friendStatus({ status: 'accepted', requested_by: ME }, YOU)).toBe('accepted');
  });

  it('maps a friendship row with a profile', () => {
    const row: FriendshipRow = {
      ...pairOf(ME, YOU),
      status: 'accepted',
      via: 'qr',
      requested_by: YOU,
      created_at: '2027-07-07T10:00:00Z',
      accepted_at: '2027-07-07T10:00:05Z',
    };
    const profile = profileFromRow({ id: YOU, name: 'Bea', photo: null, hue: 200, created_at: null });
    const friend = friendFromRow(row, ME, profile);
    expect(friend).toEqual({
      profile: { id: YOU, name: 'Bea', photo: '', hue: 200, ticketCode: '', createdAt: 0 },
      status: 'accepted',
      since: Date.parse('2027-07-07T10:00:05Z'),
    });
  });

  it('maps the friend-list RPC row and never exposes a ticket code', () => {
    const row: FriendListRow = {
      other_id: YOU,
      status: 'pending',
      via: 'id',
      requested_by: YOU,
      since: '2027-07-07T10:00:00Z',
      name: 'Bea',
      hue: null,
      created_at: '2027-07-01T00:00:00Z',
      rev: '2027-07-07T09:00:00Z',
    };
    const friend = friendFromListRow(row, ME, 'data:image/jpeg;base64,xx');
    expect(friend.status).toBe('pending_in');
    expect(friend.profile.ticketCode).toBe('');
    expect(friend.profile.photo).toBe('data:image/jpeg;base64,xx');
    expect(friend.profile.hue).toBe(0);
    expect(friend.since).toBe(Date.parse('2027-07-07T10:00:00Z'));
  });

  it('plans friend requests', () => {
    const qr = planFriendRequest(null, ME, YOU, 'qr');
    expect(qr.op).toBe('insert');
    if (qr.op === 'insert') {
      expect(qr.row).toMatchObject({ a: YOU, b: ME, status: 'accepted', via: 'qr', requested_by: ME });
    }
    const byId = planFriendRequest(null, ME, YOU, 'id');
    expect(byId.op === 'insert' && byId.row.status).toBe('pending');

    const theirs: FriendshipRow = { ...pairOf(ME, YOU), status: 'pending', via: 'id', requested_by: YOU };
    expect(planFriendRequest(theirs, ME, YOU, 'id').op).toBe('accept');
    const mine: FriendshipRow = { ...theirs, requested_by: ME };
    expect(planFriendRequest(mine, ME, YOU, 'id').op).toBe('keep');
    expect(planFriendRequest(mine, ME, YOU, 'qr').op).toBe('accept');
    expect(planFriendRequest({ ...mine, status: 'accepted' }, ME, YOU, 'qr').op).toBe('keep');
  });
});

describe('other rows', () => {
  it('normalises ticket codes and QR payloads', () => {
    expect(normaliseTicketCode(' nibi://t/bp26-ga-8f3k2m ')).toBe('BP26-GA-8F3K2M');
    expect(normaliseTicketCode('BP26-XX-8F3K2M')).toBeNull();
  });

  it('validates message bodies written by other phones', () => {
    expect(parseBody({ kind: 'text', text: 'hi' })).toEqual({ kind: 'text', text: 'hi' });
    expect(parseBody({ kind: 'text', text: 3 })).toBeNull();
    expect(parseBody({ kind: 'pin', lat: 1, lng: 2 })).toEqual({ kind: 'pin', lat: 1, lng: 2, label: '', venueId: '' });
    expect(parseBody({ kind: 'voice', url: 'u', durationMs: 900, waveform: [0.1, 'x'] })).toEqual({
      kind: 'voice',
      url: 'u',
      durationMs: 900,
      waveform: [0.1],
    });
    expect(parseBody(null)).toBeNull();
  });

  it('maps conversations with their newest message', () => {
    const conv = conversationFromRow({
      id: dmId(ME, YOU),
      kind: 'dm',
      name: null,
      created_at: '2027-07-07T10:00:00Z',
      member_ids: [ME, YOU],
      last_message: { id: 'm1', conv_id: dmId(ME, YOU), sender_id: YOU, body: { kind: 'text', text: 'yo' }, sent_at: '2027-07-07T10:01:00Z' },
    });
    expect(conv.id).toBe(`dm-${YOU}_${ME}`);
    expect(conv.memberIds).toEqual([YOU, ME]);
    expect(conv.lastMessage?.status).toBe('sent');
    expect(messageFromRow({ id: 'x', conv_id: 'c', sender_id: ME, body: { kind: 'nope' }, sent_at: '' })).toBeNull();
  });

  it('round-trips the durable location row', () => {
    const fix: LocationFix = { userId: ME, lat: 44.1, lng: 28.6, acc: 7.6, heading: 90, ts: 1_700_000_000_123, battery: 54.2 };
    const row = locationToRow(fix);
    expect(row.acc).toBe(8);
    expect(locationFromRow({ ...row, ts: String(row.ts) })).toEqual({ ...fix, acc: 8, battery: 54 });
    expect(locationFromRow({ ...row, lat: 120 })).toBeNull();
  });

  it('builds media paths', () => {
    expect(extensionFor('audio/webm;codecs=opus', 'voice')).toBe('webm');
    expect(extensionFor('', 'photo')).toBe('jpg');
    expect(mediaPath('ns', ME, 'photo', 'image/png', 'u1')).toBe(`ns/${ME}/photo/u1.png`);
  });
});
