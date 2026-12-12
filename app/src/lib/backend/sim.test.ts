import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { CallSignal, Friend, LocationFix, Message } from '@shared/contracts';
import { NIBIRU_CENTER } from '@/data/venues';
import { haversine } from '@/lib/geo';
import { memoryKV } from '@/lib/storage';
import { createMemoryHub, createMockBackend } from './mock';
import type { MockBackend } from './mock';
import { BOT_ANSWER_MS, configureSim, isBotId, simActive, simBots, startSim, stopSim, withDemoCrowd } from './sim';

function waitFor(check: () => boolean, ms = 8000): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const poll = (): void => {
      if (check()) resolve();
      else if (Date.now() - started > ms) reject(new Error('timed out'));
      else setTimeout(poll, 20);
    };
    poll();
  });
}

describe('demo crowd', () => {
  let mock: MockBackend;
  let backend: ReturnType<typeof withDemoCrowd>;
  const friendLists: Friend[][] = [];
  const fixes: LocationFix[] = [];
  const incoming: Message[] = [];

  beforeAll(async () => {
    mock = createMockBackend({ storage: memoryKV(), bus: createMemoryHub().endpoint(), latencyMs: 0 });
    backend = withDemoCrowd(mock);
    configureSim({ venueId: () => 'nibiru', lang: () => 'ro' });
    backend.onFriends((list) => friendLists.push(list));
    backend.onLocation((fix) => fixes.push(fix));
    backend.onMessage((message) => incoming.push(message));
    const ticket = await backend.redeemTicket('BP26-GA-SIM001');
    const me = await backend.createProfile({ name: 'Me', photo: '', ticketCode: ticket.code });
    await backend.connect(me.id);
  });

  afterAll(() => {
    stopSim();
    mock.dispose();
  });

  it('is invisible until started', async () => {
    expect(simActive()).toBe(false);
    expect(await backend.listFriends()).toEqual([]);
    expect(await backend.listConversations()).toEqual([]);
  });

  it('adds six bots as accepted friends, standing inside the venue', async () => {
    startSim();
    const bots = simBots();
    expect(bots).toHaveLength(6);
    expect(bots.every((b) => isBotId(b.id) && b.photo.startsWith('data:image/'))).toBe(true);

    const friends = await backend.listFriends();
    expect(friends.map((f) => f.profile.id).sort()).toEqual(bots.map((b) => b.id).sort());
    expect(friends.every((f) => f.status === 'accepted')).toBe(true);
    await waitFor(() => friendLists.length > 0);
    expect(friendLists.at(-1)).toHaveLength(6);

    expect(new Set(fixes.map((f) => f.userId)).size).toBe(6);
    for (const fix of fixes) {
      expect(haversine(NIBIRU_CENTER, [fix.lng, fix.lat])).toBeLessThan(400);
    }
    expect(await backend.getProfile(bots[0].id)).toMatchObject({ name: bots[0].name });
  });

  it('keeps emitting positions and moves at walking pace', async () => {
    const seen = fixes.length;
    await waitFor(() => fixes.length > seen + 6, 9000);
    const byBot = new Map<string, LocationFix[]>();
    for (const fix of fixes) byBot.set(fix.userId, [...(byBot.get(fix.userId) ?? []), fix]);
    for (const track of byBot.values()) {
      for (let i = 1; i < track.length; i++) {
        const metres = haversine([track[i - 1].lng, track[i - 1].lat], [track[i].lng, track[i].lat]);
        const seconds = Math.max(1, (track[i].ts - track[i - 1].ts) / 1000);
        expect(metres / seconds).toBeLessThan(2.5);
      }
    }
  }, 12_000);

  it('answers a chat message in the configured language', async () => {
    const bot = simBots()[3];
    const conv = await backend.openDm(bot.id);
    expect(conv.kind).toBe('dm');
    const sent = await backend.sendMessage({ id: 'x1', convId: conv.id, body: { kind: 'pin', lat: 1, lng: 2, label: 'P', venueId: 'nibiru' } });
    expect(sent.status).toBe('sent');
    await waitFor(() => incoming.some((m) => m.convId === conv.id && m.senderId === bot.id), 6000);
    const reply = incoming.find((m) => m.convId === conv.id);
    expect(reply?.body).toEqual({ kind: 'text', text: 'Am primit pinul, vin acolo' });
    expect((await backend.listMessages(conv.id)).map((m) => m.senderId)).toEqual([sent.senderId, bot.id]);
    expect((await backend.listConversations())[0]).toMatchObject({ id: conv.id, lastMessage: { senderId: bot.id } });
  });

  it('does not pick up a call the caller hung up first', async () => {
    const bot = simBots()[3];
    const signals: [string, CallSignal][] = [];
    backend.onSignal((from, signal) => signals.push([from, signal]));
    await backend.sendSignal(bot.id, { type: 'invite', callId: 'c0', room: 'r', media: 'audio' });
    await backend.sendSignal(bot.id, { type: 'hangup', callId: 'c0' });
    await new Promise((r) => setTimeout(r, BOT_ANSWER_MS + 300));
    expect(signals).toEqual([]);
  }, 10_000);

  it('answers calls, can be removed and re-added', async () => {
    const bot = simBots()[4];
    const signals: [string, CallSignal][] = [];
    backend.onSignal((from, signal) => signals.push([from, signal]));
    await backend.sendSignal(bot.id, { type: 'invite', callId: 'c1', room: 'r', media: 'audio' });
    await waitFor(() => signals.length > 0, 7000);
    expect(signals[0]).toEqual([bot.id, { type: 'accept', callId: 'c1' }]);

    await backend.removeFriend(bot.id);
    expect((await backend.listFriends()).map((f) => f.profile.id)).not.toContain(bot.id);
    expect((await backend.requestFriend(bot.id, 'id')).status).toBe('accepted');
    expect(await backend.listFriends()).toHaveLength(6);
  }, 10_000);

  it('disappears when stopped', async () => {
    stopSim();
    expect(await backend.listFriends()).toEqual([]);
    expect(await backend.listConversations()).toEqual([]);
    await waitFor(() => friendLists.at(-1)?.length === 0);
  });
});
