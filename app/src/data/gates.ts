import { CUSTOM_GATE_ID, rooms } from '@shared/contracts';
import type { Gate, GateKind, GateRole, Pov } from '@shared/contracts';
import { metresToLngLat } from '@/lib/geo';
import { HACKSTAGE_ID, NIBIRU_ID, activeVenueId, registerRebuilder, venueOrigin } from './venues';

interface GateSpec {
  id: string;
  venueId: string;
  kind: GateKind;
  role: GateRole;
  name: string;
  subtitle: string;
  color: string;
  /** Metres from the venue centre. */
  east: number;
  north: number;
}

// Sponsor names are invented on purpose (no real brands).
// The custom gate exists once per venue under the same id: look it up with
// `gateById(CUSTOM_GATE_ID)` (prefers the venue on screen) or `customGate(venueId)`.
// Every Nibiru gate sits on a node of the walkway graph (data/walkways.ts).
const specs: GateSpec[] = [
  // Nibiru — entrances at the two real access gates.
  { id: 'gate-tokyo', venueId: NIBIRU_ID, kind: 'city', role: 'entrance', name: 'Tokyo', subtitle: 'Main entrance · North-west', color: '#F2A133', east: -145, north: 183 },
  { id: 'gate-rio', venueId: NIBIRU_ID, kind: 'city', role: 'entrance', name: 'Rio', subtitle: 'South entrance · Costinești', color: '#30D158', east: 77, north: -207 },
  // Nibiru — meeting points inside.
  { id: 'gate-berlin', venueId: NIBIRU_ID, kind: 'city', role: 'meeting', name: 'Berlin', subtitle: 'Meeting point · Central plaza', color: '#64D2FF', east: 26, north: 16 },
  { id: 'gate-lagos', venueId: NIBIRU_ID, kind: 'city', role: 'meeting', name: 'Lagos', subtitle: 'Meeting point · Ferris wheel', color: '#FF9F0A', east: -132, north: 100 },
  { id: 'gate-atlanta', venueId: NIBIRU_ID, kind: 'city', role: 'meeting', name: 'Atlanta', subtitle: 'Meeting point · Food row', color: '#7D7AFF', east: 25, north: 100 },
  { id: 'gate-seoul', venueId: NIBIRU_ID, kind: 'city', role: 'meeting', name: 'Seoul', subtitle: 'Meeting point · Beach walk', color: '#FF6FB5', east: 150, north: -100 },
  { id: 'gate-lumo', venueId: NIBIRU_ID, kind: 'sponsor', role: 'meeting', name: 'Lumo', subtitle: 'Meeting point · By The Essence', color: '#BF5AF2', east: 128, north: 48 },
  { id: 'gate-vantor', venueId: NIBIRU_ID, kind: 'sponsor', role: 'meeting', name: 'Vantor', subtitle: 'Meeting point · Arena entrance', color: '#FFD60A', east: -89, north: -52 },
  { id: 'gate-orbita', venueId: NIBIRU_ID, kind: 'sponsor', role: 'meeting', name: 'Orbita', subtitle: 'Meeting point · Beer Garden', color: '#34C8A0', east: -156, north: 140 },
  { id: CUSTOM_GATE_ID, venueId: NIBIRU_ID, kind: 'custom', role: 'meeting', name: 'Your Gate', subtitle: 'Call it from your phone · Central lawn', color: '#FF5A2A', east: -12, north: -22 },
  // Hackstage — 20–60 m around the event hall.
  { id: CUSTOM_GATE_ID, venueId: HACKSTAGE_ID, kind: 'custom', role: 'meeting', name: 'Your Gate', subtitle: 'Call it from your phone · Demo booth', color: '#FF5A2A', east: 8, north: -22 },
  { id: 'hs-gate-tokyo', venueId: HACKSTAGE_ID, kind: 'city', role: 'entrance', name: 'Tokyo', subtitle: 'Main entrance', color: '#F2A133', east: 52, north: -18 },
  { id: 'hs-gate-lumo', venueId: HACKSTAGE_ID, kind: 'sponsor', role: 'meeting', name: 'Lumo', subtitle: 'Meeting point · Coffee corner', color: '#BF5AF2', east: -34, north: -42 },
];

function povsFor(spec: GateSpec): [Pov, Pov] {
  if (spec.kind === 'custom') {
    return [
      // The Portal kiosk (portal/) publishes its filtered, moderated canvas here.
      { id: 'portal', label: 'Portal', kind: 'live', room: rooms.portal(CUSTOM_GATE_ID) },
      // No far-side footage is bundled; GateSheet draws the generated FarSideVisual scene.
      { id: 'far', label: 'Far side', kind: 'recording' },
    ];
  }
  // Ordinary gates have no cameras in the hackathon build: both points of view are
  // recordings without a file, and GateSheet draws the generated scene for each.
  return [
    { id: 'here', label: 'This side', kind: 'recording' },
    { id: 'far', label: spec.kind === 'city' ? spec.name : 'Far side', kind: 'recording' },
  ];
}

function build(spec: GateSpec): Gate {
  return {
    id: spec.id,
    venueId: spec.venueId,
    kind: spec.kind,
    role: spec.role,
    name: spec.name,
    subtitle: spec.subtitle,
    color: spec.color,
    position: metresToLngLat(venueOrigin(spec.venueId), spec.east, spec.north),
    povs: povsFor(spec),
    callable: spec.kind === 'custom',
  };
}

export const gates: Gate[] = specs.map(build);

registerRebuilder(() => {
  specs.forEach((spec, i) => {
    if (spec.venueId !== HACKSTAGE_ID) return;
    gates[i].position = build(spec).position;
  });
});

/**
 * Gate ids are unique within a venue. The custom gate shares one id across
 * venues, so the lookup prefers `venueId` (default: the venue on screen).
 */
export function gateById(id: string, venueId: string = activeVenueId()): Gate | undefined {
  return gates.find((g) => g.id === id && g.venueId === venueId) ?? gates.find((g) => g.id === id);
}

export function gatesOf(venueId: string = activeVenueId()): Gate[] {
  return gates.filter((g) => g.venueId === venueId);
}

/** The one gate phones can call, as placed in the given venue. */
export function customGate(venueId: string = activeVenueId()): Gate | undefined {
  return gates.find((g) => g.kind === 'custom' && g.venueId === venueId);
}

/** Ways in from outside the fence; routes for someone who is not on site start at one. */
export function entrancesOf(venueId: string = activeVenueId()): Gate[] {
  return gates.filter((g) => g.venueId === venueId && g.role === 'entrance');
}
