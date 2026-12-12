import { afterEach, describe, expect, it } from 'vitest';
import { NibiError } from '@shared/contracts';
import type { CallSignal, Friend, LocationFix, Message, Profile } from '@shared/contracts';
import { memoryKV } from '@/lib/storage';
import { createMemoryHub, createMockBackend, slimBody } from './mock';
import type { MockBackend } from './mock';

const open: MockBackend[] = [];

/** Two (or more) phones sharing one mock "server". */
function world() {
  const storage = memoryKV();
  const hub = createMemoryHub();
  const phone = (): MockBackend => {
    const backend = createMockBackend({ storage, bus: hub.endpoint(), latencyMs: 0 });
    open.push(backend);
    return backend;
  };
  return { storage, phone };
}

async function signUp(backend: MockBackend, code: string, name: string): Promise<Profile> {
  const ticket = await backend.redeemTicket(code);
  const profile = await backend.createProfile({ name, photo: '', ticketCode: ticket.code });
  await backend.connect(profile.id);
  return profile;
}

function fix(userId: string, lat = 43.9646, lng = 28.6439): LocationFix {
  return { userId, lat, lng, acc: 8, ts: 1_800_000_000_000 };
}

afterEach(() => {
  while (open.length > 0) open.pop()?.dispose();
});

describe('mock backend: identity', () => {
  it('validates tickets and restores the owner', async () => {
    const { phone } = world();
    const a = phone();
    await expect(a.redeemTicket('not-a-ticket')).rejects.toMatchObject({ code: 'ticket_invalid' });
    const ticket = await a.redeemTicket('nibi://t/bp26-vip-8f3k2m');
    expect(ticket).toMatchObject({ code: 'BP26-VIP-8F3K2M', tier: 'VIP' });
    expect(ticket.ownerId).toBeUndefined();

    const ana = await a.createProfile({ name: ' Ana ', photo: '', ticketCode: ticket.code });
    expect(ana.name).toBe('Ana');
    expect(ana.id).toMatch(/^NIBI-[2-9A-HJKMNP-Z]{4}$/);

    // A second phone scanning the same ticket gets the owner back instead of a new profile.
    const b = phone();
    const again = await b.redeemTicket('BP26-VIP-8F3K2M');
    expect(again.ownerId).toBe(ana.id);
    expect(await b.getProfile(ana.id)).toMatchObject({ name: 'Ana' });
    await expect(b.createProfile({ name: 'Eve', photo: '', ticketCode: ticket.code })).rejects.toMatchObject({
      code: 'ticket_used',
    });
  });

  it('matches contacts by phone hash', async () => {
    const { phone } = world();
    const a = phone();
    const b = phone();
    const ana = await signUp(a, 'BP26-GA-AAAAAA', 'Ana');
    await a.updateProfile({ phoneHash: 'hash-ana' });
    await signUp(b, 'BP26-GA-BBBBBB', 'Bogdan');
    const found = await b.matchContacts(['hash-nobody', 'hash-ana']);
    expect(found.map((p) => p.id)).toEqual([ana.id]);
  });

  it('refuses rtc tokens without LiveKit keys', async () => {
    const { phone } = world();
    await expect(phone().rtcToken('room', { canPublish: true })).rejects.toMatchObject({ code: 'not_configured' });
  });
});

describe('mock backend: friends across two phones', () => {
  it('request by id, then accept', async () => {
    const { phone } = world();
    const a = phone();
    const b = phone();
    const ana = await signUp(a, 'BP26-GA-AAAAAA', 'Ana');
    const bogdan = await signUp(b, 'BP26-GA-BBBBBB', 'Bogdan');

    const seenByAna: Friend[][] = [];
    const seenByBogdan: Friend[][] = [];
    a.onFriends((list) => seenByAna.push(list));
    b.onFriends((list) => seenByBogdan.push(list));

    await expect(b.requestFriend('NIBI-2222', 'id')).rejects.toMatchObject({ code: 'user_not_found' });

    // Typed by hand, in lower case.
    const sent = await b.requestFriend(ana.id.toLowerCase(), 'id');
    expect(sent.status).toBe('pending_out');
    expect(seenByAna.at(-1)).toMatchObject([{ status: 'pending_in', profile: { id: bogdan.id } }]);
    expect(seenByBogdan.at(-1)).toMatchObject([{ status: 'pending_out', profile: { id: ana.id } }]);

    await a.respondFriend(bogdan.id, true);
    expect(seenByBogdan.at(-1)).toMatchObject([{ status: 'accepted' }]);
    expect(await a.listFriends()).toMatchObject([{ status: 'accepted', profile: { name: 'Bogdan' } }]);

    await b.removeFriend(ana.id);
    expect(seenByAna.at(-1)).toEqual([]);
    expect(await b.listFriends()).toEqual([]);
  });

  it('a QR scan is accepted on the spot, and declining removes the request', async () => {
    const { phone } = world();
    const a = phone();
    const b = phone();
    const c = phone();
    const ana = await signUp(a, 'BP26-GA-AAAAAA', 'Ana');
    await signUp(b, 'BP26-GA-BBBBBB', 'Bogdan');
    const cris = await signUp(c, 'BP26-GA-CCCCCC', 'Cris');

    expect((await b.requestFriend(ana.id, 'qr')).status).toBe('accepted');
    expect((await a.listFriends())[0].status).toBe('accepted');

    await c.requestFriend(ana.id, 'id');
    await a.respondFriend(cris.id, false);
    expect(await c.listFriends()).toEqual([]);
  });

  it('two people asking each other become friends', async () => {
    const { phone } = world();
    const a = phone();
    const b = phone();
    const ana = await signUp(a, 'BP26-GA-AAAAAA', 'Ana');
    const bogdan = await signUp(b, 'BP26-GA-BBBBBB', 'Bogdan');
    await a.requestFriend(bogdan.id, 'id');
    expect((await b.requestFriend(ana.id, 'contacts')).status).toBe('accepted');
  });
});

describe('mock backend: realtime', () => {
  async function friends() {
    const { phone } = world();
    const a = phone();
    const b = phone();
    const ana = await signUp(a, 'BP26-GA-AAAAAA', 'Ana');
    const bogdan = await signUp(b, 'BP26-GA-BBBBBB', 'Bogdan');
    await a.requestFriend(bogdan.id, 'qr');
    return { a, b, ana, bogdan, phone };
  }

  it('locations reach accepted friends only, as 16-byte packets', async () => {
    const { a, b, ana, phone } = await friends();
    const stranger = phone();
    await signUp(stranger, 'BP26-GA-CCCCCC', 'Cris');

    const atBogdan: LocationFix[] = [];
    const atStranger: LocationFix[] = [];
    b.onLocation((f) => atBogdan.push(f));
    stranger.onLocation((f) => atStranger.push(f));

    const before = a.usage().bytesUp;
    a.publishLocation({ ...fix(ana.id), heading: 90, battery: 50 });
    expect(a.usage().bytesUp - before).toBe(16);
    expect(atBogdan).toHaveLength(1);
    expect(atBogdan[0]).toMatchObject({ userId: ana.id, acc: 8, battery: 50 });
    expect(atBogdan[0].lat).toBeCloseTo(43.9646, 6);
    expect(atStranger).toHaveLength(0);

    // A late subscriber gets the last known fix straight away.
    const late: LocationFix[] = [];
    b.onLocation((f) => late.push(f));
    expect(late).toHaveLength(1);
  });

  it('keeps only the newest fix while offline and sends it on reconnect', async () => {
    const { a, b, ana } = await friends();
    const atBogdan: LocationFix[] = [];
    b.onLocation((f) => atBogdan.push(f));

    const statuses: string[] = [];
    a.onStatus((s) => statuses.push(s));
    a.setLink('offline');
    a.publishLocation(fix(ana.id, 43.9, 28.6));
    a.publishLocation(fix(ana.id, 43.95, 28.65));
    expect(atBogdan).toHaveLength(0);
    a.setLink(null);
    expect(statuses).toEqual(['online', 'offline', 'online']);
    expect(atBogdan).toHaveLength(1);
    expect(atBogdan[0].lat).toBeCloseTo(43.95, 6);
  });

  it('messages cross phones, are idempotent, and fail offline', async () => {
    const { a, b, ana, bogdan } = await friends();
    const atBogdan: Message[] = [];
    const atAna: Message[] = [];
    b.onMessage((m) => atBogdan.push(m));
    a.onMessage((m) => atAna.push(m));

    const conv = await a.openDm(bogdan.id);
    expect((await b.openDm(ana.id)).id).toBe(conv.id);

    const sent = await a.sendMessage({ id: 'm1', convId: conv.id, body: { kind: 'text', text: 'unde ești?' } });
    expect(sent).toMatchObject({ id: 'm1', senderId: ana.id, status: 'sent' });
    await a.sendMessage({ id: 'm1', convId: conv.id, body: { kind: 'text', text: 'unde ești?' } });

    expect(atBogdan).toHaveLength(1);
    expect(atAna).toHaveLength(0);
    expect((await b.listMessages(conv.id)).map((m) => m.id)).toEqual(['m1']);
    expect((await b.listConversations())[0].lastMessage?.id).toBe('m1');

    a.setLink('offline');
    const failure = a.sendMessage({ id: 'm2', convId: conv.id, body: { kind: 'text', text: 'hei' } });
    await expect(failure).rejects.toBeInstanceOf(NibiError);
    await expect(failure).rejects.toMatchObject({ code: 'offline' });
    a.setLink('weak');
    await a.sendMessage({ id: 'm2', convId: conv.id, body: { kind: 'text', text: 'hei' } });
    expect((await b.listMessages(conv.id)).map((m) => m.id)).toEqual(['m1', 'm2']);
  });

  it('groups and media', async () => {
    const { a, b, bogdan } = await friends();
    const group = await a.createGroup(' Gașca ', [bogdan.id]);
    expect(group).toMatchObject({ kind: 'group', name: 'Gașca' });
    expect(group.memberIds).toHaveLength(2);

    const before = a.usage().bytesUp;
    const url = await a.uploadMedia(new Blob([new Uint8Array(1200)], { type: 'image/jpeg' }), 'photo');
    expect(url.startsWith('data:image/jpeg;base64,')).toBe(true);
    expect(a.usage().bytesUp - before).toBe(1200);

    const got: Message[] = [];
    b.onMessage((m) => got.push(m));
    await a.sendMessage({ id: 'p1', convId: group.id, body: { kind: 'photo', url, w: 4, h: 3, thumb: 'data:,' } });
    expect(got[0].body).toMatchObject({ kind: 'photo', url });
    expect((await b.listConversations()).map((c) => c.id)).toContain(group.id);
  });

  it('call signals reach only the callee', async () => {
    const { a, b, ana, bogdan, phone } = await friends();
    const c = phone();
    await signUp(c, 'BP26-GA-CCCCCC', 'Cris');
    const atBogdan: [string, CallSignal][] = [];
    const atCris: [string, CallSignal][] = [];
    b.onSignal((from, signal) => atBogdan.push([from, signal]));
    c.onSignal((from, signal) => atCris.push([from, signal]));
    await a.sendSignal(bogdan.id, { type: 'invite', callId: 'c1', room: 'call-x', media: 'audio' });
    expect(atBogdan).toEqual([[ana.id, { type: 'invite', callId: 'c1', room: 'call-x', media: 'audio' }]]);
    expect(atCris).toEqual([]);
  });
});

describe('slimBody', () => {
  it('drops oversized inline media but keeps small ones', () => {
    const big = `data:image/jpeg;base64,${'A'.repeat(200_000)}`;
    expect(slimBody({ kind: 'photo', url: big, w: 1, h: 1, thumb: 'data:,t' })).toMatchObject({ url: 'data:,t' });
    expect(slimBody({ kind: 'voice', url: big, durationMs: 1, waveform: [] })).toMatchObject({ url: '' });
    const small = { kind: 'photo' as const, url: 'https://x/y.jpg', w: 1, h: 1, thumb: '' };
    expect(slimBody(small)).toBe(small);
    const text = { kind: 'text' as const, text: 'hi' };
    expect(slimBody(text)).toBe(text);
  });
});
