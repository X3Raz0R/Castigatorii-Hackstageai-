import { describe, expect, it, vi } from 'vitest';
import { parseLink } from '@/lib/deepLinks';
import { inviteLink, readTyped } from './links';

// lib/relay reads the page address when it loads; Node has none.
vi.hoisted(() => vi.stubGlobal('location', { hostname: 'localhost' }));

describe('inviteLink', () => {
  it('round-trips through the scanner, with the relay when others can reach it', () => {
    expect(parseLink(inviteLink('PLAJA7', 'http://192.168.137.1:5180'))).toEqual({ kind: 'group', code: 'PLAJA7', relay: 'http://192.168.137.1:5180' });
    expect(parseLink(inviteLink('PLAJA7', 'http://localhost:5180'))).toEqual({ kind: 'group', code: 'PLAJA7', relay: null });
  });
});

describe('readTyped', () => {
  it('tells codes, addresses and links apart', () => {
    expect(readTyped(' plaja 7 ')).toEqual({ kind: 'link', link: 'nibi://j/PLAJA7' });
    expect(readTyped('192.168.137.1')).toEqual({ kind: 'relay', address: '192.168.137.1' });
    expect(readTyped('http://portal.local:5180')).toEqual({ kind: 'relay', address: 'http://portal.local:5180' });
    expect(readTyped('nibi://p/gate-tokyo?r=x')).toEqual({ kind: 'link', link: 'nibi://p/gate-tokyo?r=x' });
    expect(readTyped('bună seara')).toBeNull();
    expect(readTyped('')).toBeNull();
  });
});
