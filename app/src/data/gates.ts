/**
 * The portals: standing rings that each show another place. Four real cities,
 * and three imagined planets next to the Planets Museum. Every portal stands on
 * a node of the walkway graph (walkways.ts).
 */
import type { Gate, GateRole } from '@shared/contracts';
import { DEMO_GATE_ID } from '@shared/v2';
import { metresToLngLat } from '@/lib/geo';
import { NIBIRU_CENTER, NIBIRU_ID } from './venues';

export type PortalWorld = 'city' | 'planet';

export interface PortalGate extends Gate {
  world: PortalWorld;
  /** One sentence about what is on the other side. */
  story: string;
  /** IANA zone of a real city, for "acolo e ora …". */
  timeZone?: string;
  /** The light its picture throws on the ground around it. */
  light: string;
  /** Compass bearing the ring faces. */
  facing: number;
  /** Games this portal can run. */
  game?: 'golf';
}

interface Spec extends Pick<PortalGate, 'id' | 'world' | 'name' | 'subtitle' | 'story' | 'timeZone' | 'light' | 'facing' | 'game'> {
  role: GateRole;
  east: number;
  north: number;
}

const specs: Spec[] = [
  { id: DEMO_GATE_ID, world: 'city', role: 'entrance', name: 'Tokyo', subtitle: 'Intrarea de nord-vest', story: 'O străduță cu firme luminoase, după ploaie.', timeZone: 'Asia/Tokyo', light: '#ff9a6b', facing: 84, east: -145, north: 183, game: 'golf' },
  { id: 'gate-rio', world: 'city', role: 'entrance', name: 'Rio', subtitle: 'Intrarea de sud, spre Costinești', story: 'Plaja și dealurile, la apus.', timeZone: 'America/Sao_Paulo', light: '#ffb060', facing: 46, east: 77, north: -207 },
  { id: 'gate-berlin', world: 'city', role: 'meeting', name: 'Berlin', subtitle: 'În piața centrală', story: 'Malul râului, cu luminile orașului în apă.', timeZone: 'Europe/Berlin', light: '#ffd09a', facing: 66, east: 26, north: 16 },
  { id: 'gate-seoul', world: 'city', role: 'meeting', name: 'Seul', subtitle: 'Pe drumul spre plajă', story: 'Acoperișuri vechi și felinare, sub deal.', timeZone: 'Asia/Seoul', light: '#ff9f7a', facing: 58, east: 150, north: -100 },
  { id: 'gate-vantor', world: 'planet', role: 'meeting', name: 'Vantor', subtitle: 'Muzeul Planetelor', story: 'Planetă imaginată: dune portocalii și doi sori.', light: '#ff9248', facing: 74, east: -182, north: -12 },
  { id: 'gate-lumo', world: 'planet', role: 'meeting', name: 'Lumo', subtitle: 'Muzeul Planetelor', story: 'Planetă imaginată: gheață și o noapte care nu se termină.', light: '#a9d8cf', facing: 62, east: -150, north: 42 },
  { id: 'gate-orbita', world: 'planet', role: 'meeting', name: 'Orbita', subtitle: 'Muzeul Planetelor', story: 'Planetă imaginată: o lună de pe care se văd inelele.', light: '#ffd9a0', facing: 60, east: -214, north: -64 },
];

export const gates: PortalGate[] = specs.map(({ east, north, ...s }) => ({
  ...s,
  venueId: NIBIRU_ID,
  kind: s.world === 'city' ? 'city' : 'sponsor',
  color: s.light,
  position: metresToLngLat(NIBIRU_CENTER, east, north),
  povs: [
    { id: 'here', label: 'Aici', kind: 'recording' },
    { id: 'far', label: s.name, kind: 'recording' },
  ],
  callable: false,
}));

export function gateById(id: string): PortalGate | undefined {
  return gates.find((g) => g.id === id);
}

export function gatesOf(venueId: string = NIBIRU_ID): PortalGate[] {
  return gates.filter((g) => g.venueId === venueId);
}
