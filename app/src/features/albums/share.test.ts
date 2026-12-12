import { beforeEach, expect, test, vi } from 'vitest';
import type { Shot } from '@shared/v2';

const fake = vi.hoisted(() => {
  vi.stubGlobal('location', new URL('http://localhost:5173/'));
  return { files: new Map<string, unknown>(), sent: [] as string[], unconfirmed: 0, upload: vi.fn<(id: string) => Promise<void>>() };
});

vi.mock('@/lib/relay', async () => {
  const { create } = await import('zustand');
  return {
    useRelay: create(() => ({ status: 'online' })),
    onRelay: () => () => {},
    remoteMediaUrl: () => null,
    uploadMedia: (id: string) => fake.upload(id),
    sendRelay: () => true,
    sendConfirmed: async (m: { shot: Shot }) => {
      if (fake.unconfirmed-- > 0) throw new Error('relay did not confirm');
      fake.sent.push(m.shot.id);
    },
  };
});

vi.mock('@/lib/storage', async (original) => ({
  ...(await original<typeof import('@/lib/storage')>()),
  idbMustGet: async (key: string) => [...fake.files].find(([id]) => key.includes(id))?.[1],
  idbSet: async () => {},
  idbDel: async () => {},
}));

const { useShots } = await import('@/state/shots');
const { useGuest } = await import('@/state/guest');

const shot = (id: string): Shot => ({
  id,
  authorId: useGuest.getState().me.id,
  authorName: 'Edy',
  takenAt: 1,
  media: 'photo',
  w: 1,
  h: 1,
  double: false,
  target: { kind: 'group', id: 'g' },
  zoneId: null,
});

beforeEach(() => {
  vi.useFakeTimers();
  fake.sent.length = 0;
  fake.unconfirmed = 0;
  fake.files = new Map([['aa', {}], ['bb', {}]]);
  fake.upload.mockReset().mockResolvedValue();
  useShots.setState({ shots: [shot('aa'), shot('bb')], outbox: [], uploaded: [] });
});

test('a photo shared while another is uploading leaves too', async () => {
  let finish = () => {};
  fake.upload.mockImplementationOnce(() => new Promise<void>((r) => (finish = r)));
  useShots.getState().share('aa');
  await vi.advanceTimersByTimeAsync(10);
  useShots.getState().share('bb');
  finish();
  await vi.advanceTimersByTimeAsync(10);
  expect(fake.sent).toEqual(['aa', 'bb']);
  expect(useShots.getState().outbox).toEqual([]);
});

test('a failed upload lets the others pass and is tried again', async () => {
  fake.upload.mockRejectedValueOnce(new Error('upload 500'));
  useShots.setState({ outbox: ['aa'] });
  useShots.getState().share('bb');
  await vi.advanceTimersByTimeAsync(10);
  expect(fake.sent).toEqual(['bb']);
  await vi.advanceTimersByTimeAsync(3100);
  expect(fake.sent).toEqual(['bb', 'aa']);
});

test('a photo whose file is gone does not block the queue', async () => {
  fake.files.delete('aa');
  useShots.setState({ outbox: ['aa'] });
  useShots.getState().share('bb');
  await vi.advanceTimersByTimeAsync(10);
  expect(fake.sent).toEqual(['bb']);
  expect(useShots.getState().outbox).toEqual([]);
});

test('a photo the relay did not confirm stays in line and is sent again', async () => {
  fake.unconfirmed = 1;
  useShots.getState().share('aa');
  await vi.advanceTimersByTimeAsync(10);
  expect(useShots.getState().outbox).toEqual(['aa']);
  await vi.advanceTimersByTimeAsync(3100);
  expect(fake.sent).toEqual(['aa']);
  expect(useShots.getState().outbox).toEqual([]);
});
