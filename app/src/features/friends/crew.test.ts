import { describe, expect, it, vi } from 'vitest';
import { LOCATION_STALE_MS } from '@shared/contracts';
import type { Friend, LocationFix } from '@shared/contracts';

// parts.tsx pulls in the UI barrel; the pure helpers under test need none of it.
vi.mock('@/ui', () => ({ cx: (...a: unknown[]) => a.filter(Boolean).join(' ') }));
vi.mock('@/lib/i18n', () => ({ useStrings: <T,>(d: { en: T }) => d.en, useLang: () => 'en' }));
const { rowStatus } = await import('./parts');
const { crewRow } = await import('./crew');
const { strings } = await import('./strings');

const now = 1_800_000_000_000;
const friend: Friend = {
  profile: { id: 'NIBI-7K3F', name: 'Ana', photo: '', hue: 10, ticketCode: 'BP26-GA-222222', createdAt: 0 },
  status: 'accepted',
  since: 0,
};
const at = (lat: number, ts = now): LocationFix => ({ userId: 'x', lat, lng: 28, acc: 5, ts });

describe('rowStatus', () => {
  it('says there is no location yet', () => {
    expect(rowStatus(crewRow(friend, null, at(44), now), now, strings.en, 'en')).toEqual({ text: 'No location yet', tone: 'none' });
  });

  it('shows distance and walk time for a fresh fix', () => {
    const s = rowStatus(crewRow(friend, at(44.002), at(44), now), now, strings.en, 'en');
    expect(s.tone).toBe('live');
    expect(s.text).toMatch(/^2\d0 m · [34] min walk$/);
  });

  it('says right here when closer than GPS noise', () => {
    expect(rowStatus(crewRow(friend, at(44.00002), at(44), now), now, strings.en, 'en').text).toBe('Right here');
  });

  it('says last seen for a stale fix', () => {
    const old = at(44.002, now - LOCATION_STALE_MS - 120_000);
    const s = rowStatus(crewRow(friend, old, at(44), now), now, strings.en, 'en');
    expect(s.tone).toBe('stale');
    expect(s.text.startsWith('Last seen 5 min ago')).toBe(true);
  });

  it('is live without a distance when my own position is unknown', () => {
    expect(rowStatus(crewRow(friend, at(44), null, now), now, strings.en, 'en')).toEqual({ text: 'Live', tone: 'live' });
  });
});
