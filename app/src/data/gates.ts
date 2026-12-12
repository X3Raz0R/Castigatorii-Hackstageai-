/**
 * The portals: standing rings that each show another place. They are OUR proposal, put on
 * real free ground of the site: four real cities, and three imagined planets at the Planets
 * Museum. Every portal is a node of the walkway graph (walkways.ts).
 */
import type { Gate, GateRole } from '@shared/contracts';
import { DEMO_GATE_ID } from '@shared/v2';
import { metresToLngLat } from '@/lib/geo';
import { NIBIRU_CENTER, NIBIRU_ID, UNIT_M } from './venues';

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
  /** Outer radius of the ring, in scene units (see UNIT_M). */
  radius: number;
  /** Games this portal can run. */
  game?: 'golf';
}

interface Spec extends Pick<PortalGate, 'id' | 'world' | 'name' | 'subtitle' | 'story' | 'timeZone' | 'light' | 'facing' | 'radius' | 'game'> {
  role: GateRole;
  /** Metres from the centre; `radius` too. */
  east: number;
  north: number;
}

const specs: Spec[] = [
  { id: DEMO_GATE_ID, world: 'city', role: 'entrance', name: 'Tokyo', subtitle: 'Pe gazonul dintre cele două domuri', story: 'O trecere de pietoni sub lampioane și firme luminoase, după ploaie.', timeZone: 'Asia/Tokyo', light: '#ffb27a', facing: 346, radius: 27, east: -14, north: -38, game: 'golf' },
  { id: 'gate-rio', world: 'city', role: 'entrance', name: 'Rio', subtitle: 'Spre plajă, lângă faleză', story: 'Golful, dealurile și plaja, în plină zi.', timeZone: 'America/Sao_Paulo', light: '#ffd9a8', facing: 342, radius: 28, east: 166, north: -365 },
  { id: 'gate-vantor', world: 'planet', role: 'entrance', name: 'Vantor', subtitle: 'Muzeul Planetelor', story: 'Planetă imaginată: dune portocalii și doi sori.', light: '#ff9a55', facing: 350, radius: 19, east: -128, north: -44 },
  { id: 'gate-lumo', world: 'planet', role: 'meeting', name: 'Lumo', subtitle: 'Muzeul Planetelor', story: 'Planetă imaginată: gheață și o noapte care nu se termină.', light: '#cfe6d8', facing: 330, radius: 9, east: -143, north: 46 },
  { id: 'gate-orbita', world: 'planet', role: 'meeting', name: 'Orbita', subtitle: 'Muzeul Planetelor', story: 'Planetă imaginată: o lună de pe care se văd inelele.', light: '#ffd9a0', facing: 345, radius: 10, east: -196, north: -66 },
  { id: 'gate-berlin', world: 'city', role: 'meeting', name: 'Berlin', subtitle: 'Lângă Poarta Acces 1', story: 'Malul râului, cu luminile orașului în apă.', timeZone: 'Europe/Berlin', light: '#ffd09a', facing: 340, radius: 11, east: -222, north: 214 },
  { id: 'gate-seoul', world: 'city', role: 'meeting', name: 'Seul', subtitle: 'Pe gazonul de lângă Poarta Acces 2', story: 'Acoperișuri vechi și felinare, sub deal.', timeZone: 'Asia/Seoul', light: '#ff9f7a', facing: 325, radius: 10, east: 141, north: -128 },
];

export const gates: PortalGate[] = specs.map(({ east, north, radius, ...s }) => ({
  ...s,
  radius: radius / UNIT_M,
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
