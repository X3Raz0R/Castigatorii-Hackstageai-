/**
 * Static data shipped inside the app: venue, stages, portals, paths, programme.
 * Nothing here touches the network.
 */
export { NIBIRU, NIBIRU_CENTER, NIBIRU_ID, OPENING, UNIT_M, venues } from './venues';
export { stageById, stageFacing, stageFront, stages, stagesOf } from './stages';
export { gateById, gateTitle, gates, gatesOf } from './gates';
export type { PortalGate, PortalWorld } from './gates';
export { pathLength, routeBetween, walkGraphOf, walkways, walkwaysOf } from './walkways';
export type { WalkGraph, Walkway } from './walkways';
export { clockOf, festivalMinute, liveSets, onStage, setsOf, upcoming } from './programme';
export { EVENING } from './evening';
export { placeById, places } from './places';
export type { Place, PlaceCategory } from './places';
