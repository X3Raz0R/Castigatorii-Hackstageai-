/**
 * The portals: standing rings that each show another place. They are OUR proposal, put on
 * real free ground of the site. They are the three portals of the demo (`PORTALS` in
 * shared/v2.ts: same ids, same names): the photo wall, golf and the mirror. Every portal is a node of the walkway graph (walkways.ts).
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

// The mirror is the biggest of the museum's rings: 13 m is as much as the lawn holds between
// "The Bus", Expo Reptile and the planets, which is also why it sits 9 m west of where it was.
const specs: Spec[] = [
  { id: DEMO_GATE_ID, world: 'city', role: 'entrance', name: 'Zidul de poze', subtitle: 'Spre plajă, lângă faleză', story: 'Un logo înconjurat de pozele voastre. Cu fiecare poză, cercul se umple.', light: '#ff9a6b', facing: 342, radius: 28, east: 166, north: -365 },
  { id: 'gate-mirror', world: 'mirror', role: 'meeting', name: 'Oglinda', subtitle: 'Muzeul Planetelor', story: 'Te vezi în ea, dar îmbrăcat altfel.', light: '#d6e2ea', facing: 330, radius: 13, east: -151, north: 42 },
  { id: 'gate-golf', world: 'planet', role: 'meeting', name: 'Golf', subtitle: 'Muzeul Planetelor', story: 'Minigolf pe o planetă mică. Telefonul tău e crosa.', light: '#bfe08a', facing: 345, radius: 10, east: -196, north: -66, game: 'golf' },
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

/** "Portal Golf"; the photo wall is just "Zidul de poze". */
export const gateTitle = (g: Pick<Gate, 'id' | 'name'>): string => (g.id === DEMO_GATE_ID ? g.name : `Portal ${g.name}`);

export function gateById(id: string): PortalGate | undefined {
  return gates.find((g) => g.id === id);
}

export function gatesOf(venueId: string = NIBIRU_ID): PortalGate[] {
  return gates.filter((g) => g.venueId === venueId);
}
