/** Finding something at the festival: every stage, portal and stand, nearest first. */
import { gateTitle, gates, places, stages } from '@/data';
import type { PlaceCategory } from '@/data';
import { haversine } from '@/lib/geo';
import type { MapTarget } from '@/state/map';
import { mySpot, targetSpot } from './places';
import { toLngLat } from './scene/layout';

export type Filter = PlaceCategory | 'stage' | 'gate';

export interface Hit {
  target: MapTarget;
  name: string;
  kind: Filter;
  metres: number;
}

/** What the map can show: the car parks and the station lie beyond its edge, and the Beer Garden is already a stage. */
export const listed = places.filter((p) => p.id !== 'beer-garden' && Math.hypot(p.east - 24, p.north + 104) < 480);

/** What people type when they mean a kind of place, not a name. */
const WORDS: Record<Filter, string> = {
  food: 'mancare restaurant burger pizza foame',
  drinks: 'bauturi bar baruri bere cocktail suc apa',
  coffee: 'cafea cafenea',
  fun: 'distractie jocuri',
  shop: 'magazine cumparaturi haine',
  wc: 'wc toalete toaleta baie',
  medical: 'medical ajutor doctor medic urgenta',
  topup: 'top-up topup incarcare bratara bani',
  entrance: 'intrari intrare iesire poarta',
  info: 'informatii info ajutor',
  services: 'servicii bancomat politie',
  transport: 'transport autobuz taxi',
  museum: 'muzeu planete',
  beach: 'plaja mare',
  stage: 'scene scena concert concerte muzica',
  gate: 'portaluri portal',
};

const plain = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

const all: Omit<Hit, 'metres'>[] = [
  ...stages.map((s) => ({ target: { kind: 'stage' as const, id: s.id }, name: s.name, kind: 'stage' as const })),
  ...gates.map((g) => ({ target: { kind: 'gate' as const, id: g.id }, name: gateTitle(g), kind: 'gate' as const })),
  ...listed.map((p) => ({ target: { kind: 'stage' as const, id: p.id }, name: p.name, kind: p.category })),
];

export function search(query: string, filter: Filter | null): Hit[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  const me = toLngLat(mySpot().xy);
  const named = (h: { name: string }): boolean => words.every((w) => plain(h.name).includes(w));
  return all
    .filter((h) => (!filter || h.kind === filter) && words.every((w) => `${plain(h.name)} ${WORDS[h.kind]}`.includes(w)))
    .map((h) => ({ ...h, metres: haversine(me, targetSpot(h.target)?.at ?? me) }))
    .sort((a, b) => Number(named(b)) - Number(named(a)) || a.metres - b.metres);
}
