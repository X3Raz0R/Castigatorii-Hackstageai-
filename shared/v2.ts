/**
 * Nibi v2 contracts: what the phone app (`app/`), the portal page and the local
 * relay (`portal/`) agree on. No runtime dependencies. Product: docs/BRIEF-V2.md.
 *
 * Transport (one relay process on the portal laptop, default port 5180):
 *   PUT  /media/:shotId/:part     raw bytes, Content-Type = the blob's type
 *   GET  /media/:shotId/:part     the same bytes
 *   GET  /health                  { ok: true }
 *   WS   /ws                      JSON, ClientMsg up, ServerMsg down. Binary: one JPEG of the
 *                                 portal's circle, portal → relay → phones that watch it.
 */

export const RELAY_PORT = 5180;
/**
 * QR codes are plain links, because phone cameras ignore an app's own scheme:
 * `http://<laptop>:5180/p/<gateId>` and `http://<laptop>:5180/j/<CODE>`. The relay
 * answers with a page that opens the app through the links below, adding `?r=` with
 * its own address. The app reads both forms.
 */
export const QR_PORTAL_PREFIX = 'nibi://p/';
export const QR_GROUP_PREFIX = 'nibi://j/';
/** A person's own code: `http://<laptop>:5180/u/<guestId>`. Whoever scans it becomes their friend, both ways. */
export const QR_FRIEND_PREFIX = 'nibi://u/';
/** The gate the laptop plays in the demo: the city gate "Tokyo". */
export const DEMO_GATE_ID = 'gate-tokyo';

/** What a portal shows when nobody touches it. */
export type PortalShow = 'tokyo' | 'golf' | 'boulevard' | 'festival' | 'mirror' | 'planet' | 'logo';

export interface PortalSpot {
  gateId: string;
  /** Its own address on the portal laptop: http://localhost:<port>. All of them are the same relay. */
  port: number;
  name: string;
  show: PortalShow;
}

/** Every portal of the demo. The first one keeps all the operator's keys; the others do one thing only. */
export const PORTALS: readonly PortalSpot[] = [
  { gateId: DEMO_GATE_ID, port: RELAY_PORT, name: 'Tokyo', show: 'tokyo' },
  { gateId: 'gate-golf', port: 5181, name: 'Golf', show: 'golf' },
  { gateId: 'gate-boulevard', port: 5182, name: 'Bulevard', show: 'boulevard' },
  { gateId: 'gate-festival', port: 5183, name: 'Festival', show: 'festival' },
  { gateId: 'gate-mirror', port: 5184, name: 'Oglinda', show: 'mirror' },
  { gateId: 'gate-kepra', port: 5185, name: 'Planeta Kepra', show: 'planet' },
  { gateId: 'gate-logo', port: 5186, name: 'Brand', show: 'logo' },
];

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

/** Largest view, and the small square second camera of a Double. */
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
  /** Where its square lies: 0..1 of the free area, from the top left. Absent: top left. */
  insetAt?: { x: number; y: number };
  target: Target;
  /**
   * Id of my own shot this one repeats for another target (sent later, from "Nevăzute").
   * Such a copy shows in its target's album only, never a second time in "Ale mele".
   */
  copyOf?: string;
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

/** Where a portal really stands, as measured by a phone that scanned its code. */
export interface PortalAnchor {
  gateId: string;
  lng: number;
  lat: number;
  at: number;
}

/** What the portal's screen shows, in words; the picture travels as binary frames. */
export interface PortalNow {
  mode: 'throw' | 'moment' | 'golf' | 'mirror';
  /** Author of the photo on screen, or of the last one thrown. Null: nothing yet. */
  author: string | null;
  /** A photo fills the ring right now. */
  showing: boolean;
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
  /** `key`: a secret of this phone. The first one seen with a guest id owns that id from then on. */
  | { t: 'hello'; role: 'phone'; guest: Guest; key?: string }
  | { t: 'hello'; role: 'portal'; gateId: string }
  | { t: 'guest'; guest: Guest }
  /** Media must already be uploaded. */
  | { t: 'shot'; shot: Shot }
  | { t: 'group.create'; group: Group }
  | { t: 'group.join'; code: string }
  /** A member puts people they already know (friends or co-members) into one of their groups. */
  | { t: 'group.add'; groupId: string; ids: string[] }
  /** I scanned this guest's own code: we are friends from now on, both ways, without asking. */
  | { t: 'friend.add'; id: string }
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
  /** Phone: start or stop receiving the portal's live picture. Needs no `hello`; phones use a second
   *  socket for it, so pictures never stand in front of a throw's confirmation. */
  | { t: 'portal.watch'; gateId: string; on: boolean }
  /** Phone: one live frame was received. The relay never has more than a few on the way. */
  | { t: 'portal.seen' }
  | { t: 'portal.anchor'; gateId: string; lng: number; lat: number; accuracy: number }
  /** Portal: its screen changed. */
  | { t: 'portal.now'; gateId: string; now: PortalNow }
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
      /** Measured positions, where they differ from the map's (phone role only). */
      anchors?: PortalAnchor[];
    }
  | { t: 'guest'; guest: Guest; online: boolean }
  | { t: 'shot'; shot: Shot }
  | { t: 'group'; group: Group }
  | { t: 'group.notFound'; code: string }
  /** A new friend, told to both sides. `by`: 'me' when this phone scanned, 'them' when it was scanned. */
  | { t: 'friend'; guest: Guest; online: boolean; by: 'me' | 'them' }
  | { t: 'friend.notFound'; id: string }
  | { t: 'loc'; loc: GuestLocation }
  | { t: 'portals'; gateIds: string[] }
  | { t: 'portal.arm'; gateId: string; shot: Shot }
  | { t: 'portal.throw'; gateId: string; shot: Shot; speed: number }
  | { t: 'portal.landed'; gateId: string; shotId: string }
  | { t: 'portal.remove'; gateId: string; shotId: string }
  | { t: 'golf'; gateId: string; guest: Guest; ev: GolfPhoneEvent }
  | { t: 'golf.state'; gateId: string; state: GolfState }
  /** To the portal and to everyone who watches it. The portal films only while count > 0. */
  | { t: 'portal.watchers'; gateId: string; count: number }
  | { t: 'portal.anchor'; anchor: PortalAnchor }
  | { t: 'portal.now'; gateId: string; now: PortalNow }
  | { t: 'pong'; at: number };

export function mediaPath(shotId: string, part: MediaPart): string {
  return `/media/${encodeURIComponent(shotId)}/${part}`;
}

export function targetKey(t: Target): string {
  return t.kind === 'me' ? 'me' : `${t.kind}:${t.id}`;
}
