/**
 * Static data shipped inside the app: venues, stages, gates, paths, programme.
 * Nothing here touches the network.
 */
import { useSyncExternalStore } from 'react';
import type { LngLat, PoiRef, UserId } from '@shared/contracts';
import { gateById, gatesOf } from './gates';
import { stageById, stagesOf } from './stages';
import { activeVenueId, onVenuesChanged, venuesRevision } from './venues';

export {
  HACKSTAGE_ID,
  NIBIRU_CENTER,
  NIBIRU_ID,
  activeVenueId,
  getHackstageAnchor,
  maybeAnchorHackstage,
  onVenuesChanged,
  setActiveVenueResolver,
  setHackstageAnchor,
  venueAt,
  venueById,
  venueOrigin,
  venues,
  venuesRevision,
} from './venues';
export { stageById, stageFacing, stageFront, stages, stagesOf } from './stages';
export { customGate, entrancesOf, gateById, gates, gatesOf } from './gates';
export { pathLength, routeBetween, walkGraphOf, walkways, walkwaysOf } from './walkways';
export type { WalkGraph, Walkway } from './walkways';
export {
  SNIPPET_SECONDS,
  artistById,
  artists,
  nowPlaying,
  scheduleFor,
  slots,
  upNext,
} from './lineup';

export interface ResolvedPoi {
  position: LngLat;
  label: string;
}

type FriendResolver = (id: UserId) => ResolvedPoi | null;
let friendResolver: FriendResolver = () => null;

/**
 * Friends move, so their position lives in `state/friends.ts`, which registers
 * itself here on load. Keeps this folder free of store imports.
 */
export function setFriendResolver(fn: FriendResolver): void {
  friendResolver = fn;
}

/** Where a PoiRef is right now and what to call it; null when unknown. */
export function resolvePoi(ref: PoiRef): ResolvedPoi | null {
  switch (ref.kind) {
    case 'stage': {
      const stage = stageById(ref.id);
      return stage ? { position: stage.position, label: stage.name } : null;
    }
    case 'gate': {
      const gate = gateById(ref.id);
      return gate ? { position: gate.position, label: gate.name } : null;
    }
    case 'friend':
      return friendResolver(ref.id);
    case 'pin':
      return { position: [ref.lng, ref.lat], label: ref.label };
  }
}

/** Everything fixed that a venue offers as a destination. */
export function poisOf(venueId: string = activeVenueId()): { ref: PoiRef; position: LngLat; label: string }[] {
  return [
    ...stagesOf(venueId).map((s) => ({
      ref: { kind: 'stage', id: s.id } as PoiRef,
      position: s.position,
      label: s.name,
    })),
    ...gatesOf(venueId).map((g) => ({
      ref: { kind: 'gate', id: g.id } as PoiRef,
      position: g.position,
      label: g.name,
    })),
  ];
}

/**
 * Re-renders the caller when venue geometry changes (the hackstage anchor
 * arriving with the first GPS fix). Stage/gate objects are updated in place.
 */
export function useVenuesRevision(): number {
  return useSyncExternalStore(onVenuesChanged, venuesRevision, venuesRevision);
}
