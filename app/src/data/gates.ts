/**
 * The portals: standing rings that each show another place. They are OUR proposal, put on
 * real free ground of the site. Six of them are the portals of the demo (`PORTALS` in
 * shared/v2.ts: same ids, same names). Every portal is a node of the walkway graph (walkways.ts).
 */
import type { Gate, GateRole } from '@shared/contracts';
import { DEMO_GATE_ID } from '@shared/v2';
import { metresToLngLat } from '@/lib/geo';
import { NIBIRU_CENTER, NIBIRU_ID, UNIT_M } from './venues';

export type PortalWorld = 'city' | 'planet' | 'mirror';

export interface PortalGate extends Gate {
  world: PortalWorld;
  /** One sentence about what is on the other side. */
  story: string;
  /** IANA zone of a city we can name, for "acolo e ora …". */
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
  { id: DEMO_GATE_ID, world: 'city', role: 'entrance', name: 'Tokyo', subtitle: 'Pe gazonul dintre cele două domuri', story: 'O trecere de pietoni sub lampioane și firme luminoase, după ploaie.', timeZone: 'Asia/Tokyo', light: '#ffb27a', facing: 346, radius: 27, east: -14, north: -38 },
  { id: 'gate-logo', world: 'city', role: 'entrance', name: 'Brand', subtitle: 'Spre plajă, lângă faleză', story: 'Un logo înconjurat de pozele voastre. Cu fiecare poză, cercul se umple.', light: '#ff9a6b', facing: 342, radius: 28, east: 166, north: -365 },
  { id: 'gate-kepra', world: 'planet', role: 'entrance', name: 'Planeta Kepra', subtitle: 'Muzeul Planetelor', story: 'Planetă imaginată: dune portocalii și arcade de piatră.', light: '#ff9a55', facing: 350, radius: 19, east: -128, north: -44 },
  { id: 'gate-mirror', world: 'mirror', role: 'meeting', name: 'Oglinda', subtitle: 'Muzeul Planetelor', story: 'Te vezi în ea, dar îmbrăcat altfel.', light: '#d6e2ea', facing: 330, radius: 9, east: -143, north: 46 },
  { id: 'gate-golf', world: 'planet', role: 'meeting', name: 'Golf', subtitle: 'Muzeul Planetelor', story: 'Minigolf pe o planetă mică. Telefonul tău e crosa.', light: '#bfe08a', facing: 345, radius: 10, east: -196, north: -66, game: 'golf' },
  { id: 'gate-boulevard', world: 'city', role: 'meeting', name: 'Bulevard', subtitle: 'Lângă Poarta Acces 1', story: 'Filmare reală de pe un bulevard. E înregistrată, nu în direct.', light: '#ffd09a', facing: 340, radius: 11, east: -222, north: 214 },
  { id: 'gate-festival', world: 'city', role: 'meeting', name: 'Festival', subtitle: 'Pe gazonul de lângă Poarta Acces 2', story: 'Filmare reală de la un festival. E înregistrată, nu în direct.', light: '#ff9ac0', facing: 325, radius: 10, east: 141, north: -128 },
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
