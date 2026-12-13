import { expect, test } from 'vitest';
import { PORTALS } from '../../shared/v2.ts';
import { landingPage } from '../server/landing.ts';
import type { Landing } from '../server/landing.ts';

const base: Landing = { kind: 'p', id: 'gate-logo', origin: 'http://172.20.10.2:5180', ios: false, apk: true, missing: false, fonts: [] };
const href = (html: string): string => /id="open" href="([^"]+)"/.exec(html)![1].replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)));

test('a portal code opens the app at that portal, and comes back without it', () => {
  const html = landingPage(base);
  expect(html).toContain('<h1>Zidul de poze</h1>');
  const link = href(html);
  expect(link).toContain('intent://p/gate-logo?r=http%3A%2F%2F172.20.10.2%3A5180#Intent;scheme=nibi;package=ro.nibi.app;');
  expect(link).toContain(`S.browser_fallback_url=${encodeURIComponent('http://172.20.10.2:5180/p/gate-logo?app=0')};end`);
});

test('a group code names the group', () => {
  const html = landingPage({ ...base, kind: 'j', id: 'PLAJA7', group: 'Gașca <3' });
  expect(html).toContain('Intră în Gașca &#60;3');
  expect(href(html)).toContain('intent://j/PLAJA7?r=');
});

test('nothing from the address becomes markup or another intent', () => {
  const id = `"><script>alert(1)</script>;S.x=1;end'`;
  const html = landingPage({ ...base, id });
  expect(html).not.toContain('<script>alert');
  expect(href(html).split('#Intent;')[0]).not.toContain(';');
});

test('offers only what can work', () => {
  expect(landingPage({ ...base, apk: false })).not.toContain('/nibi.apk');
  const ios = landingPage({ ...base, ios: true });
  expect(ios).toContain('doar pentru Android');
  expect(ios).not.toContain('intent:');
  // After a failed try it must not try again by itself.
  expect(landingPage({ ...base, missing: true })).not.toContain('<script>');
});

test('every portal of the demo has its own page, and golf says how to play', () => {
  for (const p of PORTALS) expect(landingPage({ ...base, id: p.gateId })).toContain(p.gateId === 'gate-logo' ? `<h1>${p.name}</h1>` : `<h1>Portal ${p.name}</h1>`);
  expect(landingPage({ ...base, id: 'gate-golf' })).toContain('crosa');
});
