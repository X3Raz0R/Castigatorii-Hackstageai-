/**
 * Map state shared between the map screen and every sheet that says
 * "take me there".
 *
 * What is on screen (venue, selection, route) is React state. Camera moves are
 * not: they go through `mapCamera`, a tiny event emitter, so flying the camera
 * never re-renders anything.
 */
import { create } from 'zustand';
import type { PoiRef, Unsub } from '@shared/contracts';
import { stageById } from '@/data/stages';
import { NIBIRU_ID, setActiveVenueResolver, venueById } from '@/data/venues';
import { readJson, writeJson } from '@/lib/storage';

/** Live numbers of the active route, written by the map's route controller. */
export interface RouteInfo {
  /** Target name, e.g. "Main Stage" or a friend's name. */
  label: string;
  /** CSS colour of the line (stage / gate colour, friend hue, ember for pins). */
  color: string;
  /** Metres along the walkways; null while the target has no known position. */
  distance: number | null;
  /** Walking minutes; null together with `distance`. */
  minutes: number | null;
  /** Set when the route starts at an entrance because the user is not on site (or has no GPS yet). */
  fromGate: string | null;
  /** How far the user is from the venue when they are not on site, in metres. */
  awayM: number | null;
}

export type CameraCommand =
  /** Fly to a stage, gate, friend or pin. */
  | { type: 'focus'; ref: PoiRef }
  /** Fly to the user's own position. */
  | { type: 'me' }
  /** Rotate back to north-up (keeps the pitch). */
  | { type: 'north' }
  /** Back to the venue's opening view. */
  | { type: 'overview' };

type CameraListener = (command: CameraCommand) => void;
const cameraListeners = new Set<CameraListener>();
let pendingCamera: CameraCommand | null = null;

/**
 * Camera commands for the map screen. A command sent before the map is
 * listening (e.g. "take me there" during start-up) is kept and delivered to the
 * first subscriber.
 */
export const mapCamera = {
  send(command: CameraCommand): void {
    if (cameraListeners.size === 0) {
      pendingCamera = command;
      return;
    }
    for (const listener of cameraListeners) listener(command);
  },
  subscribe(listener: CameraListener): Unsub {
    cameraListeners.add(listener);
    if (pendingCamera) {
      const command = pendingCamera;
      pendingCamera = null;
      listener(command);
    }
    return () => {
      cameraListeners.delete(listener);
    };
  },
};

export function samePoi(a: PoiRef | null, b: PoiRef | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.kind !== b.kind) return false;
  if (a.kind === 'pin' && b.kind === 'pin') return a.lat === b.lat && a.lng === b.lng && a.label === b.label;
  if (a.kind !== 'pin' && b.kind !== 'pin') return a.id === b.id;
  return false;
}

export interface MapState {
  venueId: string;
  selected: PoiRef | null;
  route: { target: PoiRef } | null;
  /** Null when there is no route, or before the map has measured it. */
  routeInfo: RouteInfo | null;
  /** Bumped by `focus()` and `routeTo()`; kept for code that prefers state over `mapCamera`. */
  focusRequest: { ref: PoiRef; nonce: number } | null;
  setVenue(id: string): void;
  select(ref: PoiRef | null): void;
  /** Draws the walking route to `target` (switching venue first when the target lives in the other one). */
  routeTo(target: PoiRef): void;
  clearRoute(): void;
  /** Flies the camera to `ref` without selecting or routing. */
  focus(ref: PoiRef): void;
  /** Map-internal: the route controller reports distance and time here. */
  setRouteInfo(info: RouteInfo | null): void;
}

const VENUE_KEY = 'nibi:venue';

function initialVenue(): string {
  const saved = readJson<string>(VENUE_KEY, NIBIRU_ID);
  return venueById(saved) ? saved : NIBIRU_ID;
}

let focusNonce = 0;

export const useMap = create<MapState>()((set, get) => ({
  venueId: initialVenue(),
  selected: null,
  route: null,
  routeInfo: null,
  focusRequest: null,

  setVenue(id) {
    if (!venueById(id) || id === get().venueId) return;
    writeJson(VENUE_KEY, id);
    // Selection and route belong to the venue that was on screen.
    set({ venueId: id, selected: null, route: null, routeInfo: null, focusRequest: null });
  },

  select(ref) {
    if (!samePoi(get().selected, ref)) set({ selected: ref });
  },

  routeTo(target) {
    // Stage ids are unique across venues, so a stage tells us where to look.
    // (The custom gate exists in both; it resolves to the venue on screen.)
    if (target.kind === 'stage') {
      const venueId = stageById(target.id)?.venueId;
      if (venueId && venueId !== get().venueId) get().setVenue(venueId);
    }
    focusNonce += 1;
    // The route controller frames the whole path once it has measured it,
    // so no camera command is sent here.
    set({
      route: { target },
      routeInfo: null,
      selected: target,
      focusRequest: { ref: target, nonce: focusNonce },
    });
  },

  clearRoute() {
    if (get().route || get().routeInfo) set({ route: null, routeInfo: null });
  },

  focus(ref) {
    focusNonce += 1;
    set({ focusRequest: { ref, nonce: focusNonce } });
    mapCamera.send({ type: 'focus', ref });
  },

  setRouteInfo(info) {
    // A late measurement must not resurrect a cancelled route.
    if (info && !get().route) return;
    set({ routeInfo: info });
  },
}));

// Lets `gateById` / `stagesOf` in @/data default to the venue on screen.
setActiveVenueResolver(() => useMap.getState().venueId);
