import { describe, expect, it, vi } from 'vitest';
import { search } from './search';

vi.mock('@/lib/relay', () => ({ onRelay: () => () => {}, sendRelay: () => false, useRelay: () => null }));

describe('search', () => {
  it('finds without diacritics, nearest first', () => {
    expect(search('roata', null)[0].name).toBe('Roata Panoramică');
    const wc = search('', 'wc');
    expect(wc).toHaveLength(3);
    expect(wc.map((h) => h.metres)).toEqual(wc.map((h) => h.metres).sort((a, b) => a - b));
    expect(search('oglinda', null).map((h) => h.target)).toEqual([{ kind: 'gate', id: 'gate-mirror' }]);
  });

  it('understands the kind of place, not only names', () => {
    for (const [word, kind] of [['Mâncare', 'food'], ['baruri', 'drinks'], ['cafea', 'coffee'], ['scene', 'stage'], ['toaletă', 'wc']] as const) {
      expect(search(word, null).some((h) => h.kind === kind), word).toBe(true);
    }
  });

  it('keeps to one kind when asked', () => {
    expect(search('', 'food').every((h) => h.kind === 'food')).toBe(true);
    expect(search('arena', 'stage').map((h) => h.name)).toEqual(['NIBIRU Arena']);
    expect(search('zzz', null)).toEqual([]);
  });
});
