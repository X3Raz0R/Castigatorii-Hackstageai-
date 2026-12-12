/**
 * Static data shipped inside the app: venue, stages, portals, paths, programme.
 * Nothing here touches the network.
 */
export { NIBIRU, NIBIRU_CENTER, NIBIRU_ID, venues } from './venues';
export { stageById, stageFacing, stageFront, stages, stagesOf } from './stages';
export { gateById, gates, gatesOf } from './gates';
export type { PortalGate, PortalWorld } from './gates';
export { pathLength, routeBetween, walkGraphOf, walkways, walkwaysOf } from './walkways';
export type { WalkGraph, Walkway } from './walkways';
export {
  artistById,
  artists,
  nowPlaying,
  scheduleFor,
  slots,
  upNext,
} from './lineup';
export type { Artist } from './lineup';
