/**
 * Nibi v2 contracts: what the phone app (`app/`), the portal page and the local
 * relay (`portal/`) agree on. No runtime dependencies. Product: docs/BRIEF-V2.md.
 *
 * Transport (one relay process on the portal laptop, default port 5180):
 *   PUT  /media/:shotId/:part     raw bytes, Content-Type = the blob's type
 *   GET  /media/:shotId/:part     the same bytes
 *   GET  /health                  { ok: true }
 *   WS   /ws                      JSON, ClientMsg up, ServerMsg down
 */

export const RELAY_PORT = 5180;
/** Printed as a QR on the portal: `nibi://p/<gateId>?r=<encoded relay base url>`. */
export const QR_PORTAL_PREFIX = 'nibi://p/';
/** Group invite: `nibi://j/<code>?r=<encoded relay base url>`. */
export const QR_GROUP_PREFIX = 'nibi://j/';
/** The gate the laptop plays in the demo: the city gate "Tokyo". */
export const DEMO_GATE_ID = 'gate-tokyo';

/** An anonymous person on one device. `name` is '' until they first share. */
export interface Guest {
  id: string;
  name: string;
  /** 0..359, for the fallback avatar. */
  hue: number;
}

export interface Group {
  id: string;
  name: string;
  /** Short join code, e.g. "PLAJA7". */
  code: string;
  memberIds: string[];
  createdAt: number;
  /** Demo content, never a real group. */
  sample?: boolean;
}

/** "Pentru": who the next shot is for. */
export type Target = { kind: 'me' } | { kind: 'group'; id: string } | { kind: 'person'; id: string };

/** Largest view, and the small round second camera of a Double. */
export type MediaPart = 'main' | 'inset';

export interface Shot {
  id: string;
  authorId: string;
  authorName: string;
  takenAt: number;
  media: 'photo' | 'video';
  /** Pixel size of `main`. */
  w: number;
  h: number;
  /** Has an `inset` part. */
  double: boolean;
  target: Target;
  /** Map zone it was taken in (see app/src/data/zones.ts), or null when unknown. */
  zoneId: string | null;
  /** Demo content. `sampleSrc` is then a bundled path used instead of the relay/media store. */
  sample?: boolean;
  sampleSrc?: string;
}

export interface GuestLocation {
  guestId: string;
  lng: number;
  lat: number;
  at: number;
}

// ───────────────────────────── golf ──────────────────────────────

export type GolfPhoneEvent =
  | { e: 'join' }
  /** Live club angle while the button is held: yaw in degrees, 0 = straight at the flag. */
  | { e: 'aim'; yaw: number }
  /** power 0..1, yaw in degrees. */
  | { e: 'swing'; power: number; yaw: number }
  | { e: 'leave' };

export interface GolfState {
  phase: 'waiting' | 'aim' | 'rolling' | 'sunk' | 'over';
  playerName: string;
  /** Guest id of the player, so a phone knows whether it is its turn. */
  playerId?: string | null;
  /** 1-based shot about to be played. */
  shot: number;
  shots: number;
}

// ─────────────────────────── relay messages ──────────────────────

export type ClientMsg =
  | { t: 'hello'; role: 'phone'; guest: Guest }
  | { t: 'hello'; role: 'portal'; gateId: string }
  | { t: 'guest'; guest: Guest }
  /** Media must already be uploaded. */
  | { t: 'shot'; shot: Shot }
  | { t: 'group.create'; group: Group }
  | { t: 'group.join'; code: string }
  | { t: 'loc'; lng: number; lat: number }
  /** Sent when "Aruncă pe portal" opens and the upload finished: portals preload it. */
  | { t: 'portal.arm'; gateId: string; shot: Shot }
  /** The gesture. Tiny on purpose. speed 0..1. */
  | { t: 'portal.throw'; gateId: string; shotId: string; speed: number }
  /** Portal → thrower: pixels are on the screen. */
  | { t: 'portal.landed'; gateId: string; shotId: string }
  /** Portal operator pressed X. */
  | { t: 'portal.remove'; gateId: string; shotId: string }
  | { t: 'golf'; gateId: string; ev: GolfPhoneEvent }
  | { t: 'golf.state'; gateId: string; state: GolfState }
  | { t: 'ping'; at: number };

export type ServerMsg =
  | {
      t: 'welcome';
      guests: Guest[];
      online: string[];
      groups: Group[];
      /** Shots this guest may see (empty for a portal). */
      shots: Shot[];
      locations: GuestLocation[];
      /** Everything thrown at this portal and not removed (portal role only). */
      wall: Shot[];
      /** Gate ids with a live portal. */
      portals: string[];
    }
  | { t: 'guest'; guest: Guest; online: boolean }
  | { t: 'shot'; shot: Shot }
  | { t: 'group'; group: Group }
  | { t: 'group.notFound'; code: string }
  | { t: 'loc'; loc: GuestLocation }
  | { t: 'portals'; gateIds: string[] }
  | { t: 'portal.arm'; gateId: string; shot: Shot }
  | { t: 'portal.throw'; gateId: string; shot: Shot; speed: number }
  | { t: 'portal.landed'; gateId: string; shotId: string }
  | { t: 'portal.remove'; gateId: string; shotId: string }
  | { t: 'golf'; gateId: string; guest: Guest; ev: GolfPhoneEvent }
  | { t: 'golf.state'; gateId: string; state: GolfState }
  | { t: 'pong'; at: number };

export function mediaPath(shotId: string, part: MediaPart): string {
  return `/media/${encodeURIComponent(shotId)}/${part}`;
}

export function targetKey(t: Target): string {
  return t.kind === 'me' ? 'me' : `${t.kind}:${t.id}`;
}
