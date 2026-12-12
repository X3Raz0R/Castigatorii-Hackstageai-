import { describe, expect, it, vi } from 'vitest';
import { parseLink } from '@/lib/deepLinks';
import { friendLink, inviteLink, readTyped } from './links';

// lib/relay reads the page address when it loads; Node has none.
vi.hoisted(() => vi.stubGlobal('location', { hostname: 'localhost' }));

describe('links', () => {
  it('an invite is a plain link other phones can reach', () => {
    expect(inviteLink('PLAJA7', 'http://192.168.137.1:5180')).toBe('http://192.168.137.1:5180/j/PLAJA7');
    expect(parseLink('http://192.168.137.1:5180/j/plaja7')).toEqual({ kind: 'group', code: 'PLAJA7', relay: 'http://192.168.137.1:5180' });
    // Nobody else can reach this phone's "localhost": the code alone still works.
    expect(parseLink(inviteLink('PLAJA7', 'http://localhost:5180'))).toEqual({ kind: 'group', code: 'PLAJA7', relay: null });
  });

  it('reads the portal code, printed either way', () => {
    const portal = { kind: 'portal', gateId: 'gate-tokyo', relay: 'http://172.20.10.2:5180' };
    expect(parseLink('http://172.20.10.2:5180/p/gate-tokyo')).toEqual(portal);
    expect(parseLink(' HTTP://172.20.10.2:5180/p/gate-tokyo/?x=1 ')).toEqual(portal);
    expect(parseLink(`nibi://p/gate-tokyo?r=${encodeURIComponent('http://172.20.10.2:5180')}`)).toEqual(portal);
  });

  it('a friend link keeps the id as it is', () => {
    const id = 'aB3e5f9c-4091-47Ec-8466-71dfe2d383b8';
    expect(friendLink(id, 'http://192.168.137.1:5180')).toBe(`http://192.168.137.1:5180/u/${id}`);
    // Other sites have /u/<name> pages too: only the shape of a guest id is ours.
    expect(parseLink('http://localhost:3000/u/john')).toBeNull();
    expect(parseLink(friendLink(id, 'http://192.168.137.1:5180'))).toEqual({ kind: 'friend', id, relay: 'http://192.168.137.1:5180' });
    expect(parseLink(friendLink(id, 'http://localhost:5180'))).toEqual({ kind: 'friend', id, relay: null });
    expect(parseLink(`nibi://u/${id}?r=${encodeURIComponent('http://172.20.10.2:5180')}`)).toEqual({ kind: 'friend', id, relay: 'http://172.20.10.2:5180' });
  });

  it('refuses what is not ours', () => {
    for (const x of ['https://www.instagram.com/p/C1a2b3/', 'http://example.com/p/x', 'http://172.20.10.2:5180/', 'WIFI:S:Hotspot;;', 'http://1.2.3.4:5180/p/%E0%A4%A', '']) {
      expect(parseLink(x)).toBeNull();
    }
  });
});

describe('readTyped', () => {
  it('tells codes, addresses and links apart', () => {
    expect(readTyped(' plaja 7 ')).toEqual({ kind: 'link', link: 'nibi://j/PLAJA7' });
    expect(readTyped('192.168.137.1')).toEqual({ kind: 'relay', address: '192.168.137.1' });
    expect(readTyped('http://portal.local:5180')).toEqual({ kind: 'relay', address: 'http://portal.local:5180' });
    expect(readTyped('nibi://p/gate-tokyo?r=x')).toEqual({ kind: 'link', link: 'nibi://p/gate-tokyo?r=x' });
    expect(readTyped('http://172.20.10.2:5180/j/PLAJA7')).toEqual({ kind: 'link', link: 'http://172.20.10.2:5180/j/PLAJA7' });
    expect(readTyped('http://172.20.10.2:5180/u/aB3-x9')).toEqual({ kind: 'link', link: 'http://172.20.10.2:5180/u/aB3-x9' });
    expect(readTyped('bună seara')).toBeNull();
    expect(readTyped('')).toBeNull();
  });
});
