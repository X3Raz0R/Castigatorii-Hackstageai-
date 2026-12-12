import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { LinkStatus, Message } from '@shared/contracts';
import { backend, mockBackend, simBots, startSim, stopSim } from '@/lib/backend';
import {
  MAX_ATTEMPTS,
  MEDIA_OFFLINE_LIMIT,
  PARKED,
  backoffMs,
  nextOfflineAt,
  nextSendable,
  nextWakeAt,
  offlineDelayMs,
  outboxSnapshot,
  useChat,
  wireChat,
} from './chat';
import type { OutboxItem } from './chat';
import { useLink, wireLink } from './link';
import { useSession } from './session';

let seq = 0;

function item(
  convId: string,
  opts: Partial<Omit<OutboxItem, 'media'>> & { media?: boolean } = {},
): OutboxItem {
  seq += 1;
  const { media, ...rest } = opts;
  const message: Message = {
    id: `m${seq}`,
    convId,
    senderId: 'NIBI-AAAA',
    body: media
      ? { kind: 'photo', url: 'blob:x', w: 1, h: 1, thumb: '' }
      : { kind: 'text', text: `t${seq}` },
    sentAt: seq,
    status: 'queued',
  };
  return {
    message,
    attempts: 0,
    nextAt: 0,
    ...(media ? { media: { kind: 'photo' as const, blob: new Blob(['x']) } } : {}),
    ...rest,
  };
}

/** Sends everything the link allows, in the order the flush loop would. */
function drain(items: OutboxItem[], link: LinkStatus, now = 1000): string[] {
  const left = [...items];
  const order: string[] = [];
  for (;;) {
    const next = nextSendable(left, link, now);
    if (!next) return order;
    order.push(next.message.id);
    left.splice(left.indexOf(next), 1);
  }
}

describe('network-failure backoff', () => {
  it('grows from 4 s to a 60 s cap', () => {
    expect([1, 2, 3, 4, 5, 9].map(offlineDelayMs)).toEqual([4000, 8000, 16_000, 32_000, 60_000, 60_000]);
  });

  it('parks media after repeated network failures, and the wake timer ignores parked items', () => {
    const media = { kind: 'photo' as const, blob: new Blob(['x']) };
    expect(nextOfflineAt({ media, offlineTries: MEDIA_OFFLINE_LIMIT - 1 }, 1000)).toBeLessThan(PARKED);
    expect(nextOfflineAt({ media, offlineTries: MEDIA_OFFLINE_LIMIT }, 1000)).toBe(PARKED);
    // Text never parks: it only backs off.
    expect(nextOfflineAt({ offlineTries: 50 }, 1000)).toBe(61_000);
    const parked = { message: {} as Message, media, attempts: 0, nextAt: PARKED } satisfies OutboxItem;
    expect(nextWakeAt([parked], 0)).toBeNull();
  });
});

describe('outbox ordering', () => {
  it('sends nothing while offline', () => {
    expect(nextSendable([item('a'), item('a', { media: true })], 'offline', 1000)).toBeNull();
  });

  it('is first-in first-out when the link is good', () => {
    const items = [item('a'), item('b', { media: true }), item('a'), item('b')];
    expect(drain(items, 'online')).toEqual(items.map((i) => i.message.id));
  });

  it('lets text overtake media on a weak link, and holds all media back', () => {
    const photo = item('a', { media: true });
    const text1 = item('a');
    const voice = item('b', { media: true });
    const text2 = item('b');
    const text3 = item('a');
    expect(drain([photo, text1, voice, text2, text3], 'weak')).toEqual([
      text1.message.id,
      text2.message.id,
      text3.message.id,
    ]);
  });

  it('a text that is backing off blocks later texts of its conversation only', () => {
    const waiting = item('a', { attempts: 1, nextAt: 5000 });
    const later = item('a');
    const other = item('b');
    expect(drain([waiting, later, other], 'online', 1000)).toEqual([other.message.id]);
    expect(drain([waiting, later, other], 'online', 5000)).toEqual([
      waiting.message.id,
      later.message.id,
      other.message.id,
    ]);
  });

  it('media that is backing off blocks later media, not text', () => {
    const photo1 = item('a', { media: true, attempts: 2, nextAt: 9000 });
    const photo2 = item('a', { media: true });
    const text = item('a');
    expect(drain([photo1, photo2, text], 'online', 1000)).toEqual([text.message.id]);
  });

  it('parked failures never block the queue', () => {
    const failed = item('a', { failed: true, attempts: MAX_ATTEMPTS });
    const next = item('a');
    expect(drain([failed, next], 'weak')).toEqual([next.message.id]);
  });

  it('backs off exponentially with a cap, and wakes for the earliest retry', () => {
    expect([1, 2, 3, 4, 5, 9].map(backoffMs)).toEqual([2000, 4000, 8000, 16_000, 30_000, 30_000]);
    const items = [
      item('a', { nextAt: 7000 }),
      item('b', { nextAt: 3000 }),
      item('c', { nextAt: 2000, failed: true }),
      item('d'),
    ];
    expect(nextWakeAt(items, 1000)).toBe(3000);
    expect(nextWakeAt([item('a')], 1000)).toBeNull();
  });
});

function waitFor(check: () => boolean, ms = 8000): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const poll = (): void => {
      if (check()) resolve();
      else if (Date.now() - started > ms) reject(new Error('timed out waiting for the outbox'));
      else setTimeout(poll, 20);
    };
    poll();
  });
}

// End to end against the mock backend and one simulated friend. Skipped when
// the repo's .env.local selects the cloud backend.
describe.skipIf(!mockBackend)('chat store with the mock backend', () => {
  let convId = '';
  let unwire: (() => void)[] = [];

  beforeAll(async () => {
    const ticket = await backend.redeemTicket('BP26-GA-TEST01');
    const me = await backend.createProfile({ name: 'Test', photo: '', ticketCode: ticket.code });
    useSession.getState().signIn(me, ticket);
    unwire = [wireLink(), wireChat()];
    await backend.connect(me.id);
    startSim();
    await useChat.getState().load();
    convId = (await useChat.getState().openDm(simBots()[1].id)).id;
  });

  afterAll(() => {
    stopSim();
    for (const off of unwire) off();
    useLink.getState().setOverride(null);
  });

  const list = (): Message[] => useChat.getState().messages[convId] ?? [];
  const mine = (): Message[] => list().filter((m) => m.senderId === useSession.getState().me?.id);

  it('shows messages at once and delivers them in order', async () => {
    const { send } = useChat.getState();
    send(convId, { kind: 'text', text: 'one' });
    send(convId, { kind: 'text', text: 'two' });
    send(convId, { kind: 'pin', lat: 43.96, lng: 28.64, label: 'Portal', venueId: 'nibiru' });
    expect(mine()).toHaveLength(3);
    expect(mine().every((m) => m.status === 'queued' || m.status === 'sending')).toBe(true);

    await waitFor(() => mine().every((m) => m.status === 'sent'));
    expect(outboxSnapshot()).toHaveLength(0);
    const server = await backend.listMessages(convId);
    expect(server.map((m) => m.body.kind)).toEqual(['text', 'text', 'pin']);
    expect(server.map((m) => m.id)).toEqual(mine().map((m) => m.id));
    expect(useChat.getState().conversations[0].id).toBe(convId);
  });

  it('holds everything while offline, then text on weak and media on online', async () => {
    const setLink = (status: LinkStatus | null): void => useLink.getState().setOverride(status);
    const { send, sendMedia } = useChat.getState();
    const sentBefore = mine().length;

    setLink('offline');
    sendMedia(convId, 'photo', new Blob([new Uint8Array(64)], { type: 'image/jpeg' }), { w: 2, h: 2, thumb: 'data:,' });
    send(convId, { kind: 'text', text: 'after the photo' });
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(mine().slice(sentBefore).map((m) => m.status)).toEqual(['queued', 'queued']);
    expect(outboxSnapshot()).toHaveLength(2);

    setLink('weak');
    await waitFor(() => mine().at(-1)?.status === 'sent');
    expect(mine().at(-2)?.status).toBe('queued');
    expect(outboxSnapshot().map((o) => o.message.body.kind)).toEqual(['photo']);

    setLink('online');
    await waitFor(() => outboxSnapshot().length === 0);
    expect(mine().at(-2)?.status).toBe('sent');
    const server = await backend.listMessages(convId);
    const photo = server.find((m) => m.body.kind === 'photo');
    expect(photo?.body).toMatchObject({ kind: 'photo', w: 2, h: 2 });
    expect(photo?.body.kind === 'photo' && photo.body.url.startsWith('data:image/jpeg')).toBe(true);
  });

  it('counts unread replies from the bot and clears them', async () => {
    await waitFor(() => list().some((m) => m.senderId === simBots()[1].id), 12_000);
    expect(useChat.getState().unread[convId]).toBeGreaterThan(0);
    useChat.getState().markRead(convId);
    expect(useChat.getState().unread[convId]).toBeUndefined();
    expect(useChat.getState().totalUnread()).toBe(0);
  }, 15_000);
});
