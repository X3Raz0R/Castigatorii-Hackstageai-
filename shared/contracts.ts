/**
 * Nibi — shared contracts.
 *
 * Single source of truth for every type that crosses a module boundary:
 * the phone app (`app/`), the Portal kiosk (`portal/`) and the cloud schema
 * (`supabase/`). Change this file first, then the code that uses it.
 *
 * Rules: types and constants only. No runtime dependencies, no DOM access.
 * `erasableSyntaxOnly` is on, so no enums and no parameter properties.
 */

// ───────────────────────────── identity ─────────────────────────────

/** Public unique id shown to users and encoded in QR codes, e.g. "NIBI-7K3F". */
export type UserId = string;

export const USER_ID_PREFIX = 'NIBI-';
/** No 0/O/1/I/L so the code can be read out loud over festival noise. */
export const USER_ID_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const USER_ID_LENGTH = 4;

/** Payload of a friend QR: `nibi://u/NIBI-7K3F`. */
export const QR_USER_PREFIX = 'nibi://u/';
/** Payload of a ticket QR: `nibi://t/BP26-GA-8F3K2M`. */
export const QR_TICKET_PREFIX = 'nibi://t/';
/** Payload of the QR shown on a Portal screen: `nibi://g/gate-custom`. */
export const QR_GATE_PREFIX = 'nibi://g/';

/** Demo tickets match this; anything well-formed is accepted in the hackathon build. */
export const TICKET_CODE_PATTERN = /^BP26-(GA|VIP|BACKSTAGE)-[A-Z0-9]{6}$/;

/**
 * The one gate phones can call. The Portal kiosk (`portal/`) publishes to
 * `rooms.portal(CUSTOM_GATE_ID)`; every Gate entry that represents the custom
 * gate (one per venue) points its live Pov at that room.
 */
export const CUSTOM_GATE_ID = 'gate-custom';

export type TicketTier = 'GA' | 'VIP' | 'BACKSTAGE';

export interface Ticket {
  /** e.g. "BP26-GA-8F3K2M" */
  code: string;
  tier: TicketTier;
  festival: string;
  /** Human label, e.g. "4-day pass". */
  label: string;
  /** ISO dates, inclusive. */
  validFrom: string;
  validTo: string;
  /** Gate the holder should enter through (a Gate id). */
  gateId?: string;
  /** Set once a profile has claimed it. */
  ownerId?: UserId;
}

export interface Profile {
  id: UserId;
  name: string;
  /**
   * Small square JPEG as a data URL (≤ 6 KB, 96 px) so avatars render with
   * zero extra requests on a weak link. Empty string = use initials.
   */
  photo: string;
  /** Hue 0–359 used for the avatar ring and initials fallback. */
  hue: number;
  ticketCode: string;
  /** sha256(E.164 phone) hex, only if the user opted into contact matching. */
  phoneHash?: string;
  createdAt: number;
}

export type NewProfile = Pick<Profile, 'name' | 'photo' | 'ticketCode'> & {
  phoneHash?: string;
};

export type FriendStatus = 'pending_out' | 'pending_in' | 'accepted';

export interface Friend {
  profile: Profile;
  status: FriendStatus;
  since: number;
}

/** How a friendship was initiated. QR scans are accepted on the spot. */
export type FriendVia = 'qr' | 'id' | 'contacts';

// ───────────────────────────── location ─────────────────────────────

export interface LocationFix {
  userId: UserId;
  lat: number;
  lng: number;
  /** Horizontal accuracy in metres. */
  acc: number;
  /** Degrees clockwise from north, if known. */
  heading?: number;
  /** Unix ms. */
  ts: number;
  /** True when sent by the background 60 s ping rather than the open app. */
  background?: boolean;
  /** Battery 0–100 if known. */
  battery?: number;
}

/** Foreground cadence while moving / standing still, and the background ping. */
export const LOCATION_INTERVAL_MOVING_MS = 5_000;
export const LOCATION_INTERVAL_IDLE_MS = 20_000;
export const LOCATION_INTERVAL_BACKGROUND_MS = 60_000;
/** A friend whose last fix is older than this is drawn as "last seen". */
export const LOCATION_STALE_MS = 3 * 60_000;

// ─────────────────────────────── chat ───────────────────────────────

export type ConversationKind = 'dm' | 'group';

export interface Conversation {
  id: string;
  kind: ConversationKind;
  /** Group name; empty for DMs (UI shows the other member). */
  name: string;
  memberIds: UserId[];
  createdAt: number;
  lastMessage?: Message;
}

export type MessageBody =
  | { kind: 'text'; text: string }
  | { kind: 'photo'; url: string; w: number; h: number; /** tiny blurred data URL */ thumb: string }
  | { kind: 'voice'; url: string; durationMs: number; /** 32 peaks, 0–1 */ waveform: number[] }
  | { kind: 'pin'; lat: number; lng: number; label: string; venueId: string; poiId?: string };

export type MessageStatus = 'queued' | 'sending' | 'sent' | 'failed';

export interface Message {
  /** Client-generated UUID so retries are idempotent. */
  id: string;
  convId: string;
  senderId: UserId;
  body: MessageBody;
  sentAt: number;
  status: MessageStatus;
}

export type MessageDraft = Pick<Message, 'id' | 'convId' | 'body'>;

// ─────────────────────────────── calls ──────────────────────────────

export type CallMedia = 'audio' | 'video';

export type CallSignal =
  | { type: 'invite'; callId: string; room: string; media: CallMedia }
  | { type: 'accept'; callId: string }
  | { type: 'decline'; callId: string }
  | { type: 'hangup'; callId: string };

/** What the client needs to join a LiveKit room. */
export interface RtcGrant {
  url: string;
  token: string;
  room: string;
}

// ───────────────────────── venue / programme ────────────────────────

/** GeoJSON order everywhere: [longitude, latitude]. */
export type LngLat = [number, number];

export interface Venue {
  id: 'nibiru' | 'hackstage' | (string & {});
  name: string;
  /**
   * `stylized`: our own low-poly 3D map drawn from bundled data, works offline.
   * `street`: real-world vector tiles with 3D buildings (needs network once).
   */
  mapKind: 'stylized' | 'street';
  center: LngLat;
  zoom: number;
  pitch: number;
  bearing: number;
  /** [west, south, east, north] */
  bounds: [number, number, number, number];
}

export type PovKind = 'live' | 'recording';

/** One camera angle of a stage or portal. */
export interface Pov {
  id: string;
  label: string;
  kind: PovKind;
  /** LiveKit room to subscribe to when `kind === 'live'`. */
  room?: string;
  /** Bundled or remote video URL when `kind === 'recording'`. */
  src?: string;
}

export interface Stage {
  id: string;
  venueId: string;
  name: string;
  /** CSS colour used for the stage glow, icon ring and route line. */
  color: string;
  position: LngLat;
  /** Ground footprint polygon, closed ring. */
  footprint: LngLat[];
  /** Extrusion height in metres for the 3D map. */
  height: number;
  povs: Pov[];
}

export interface Artist {
  id: string;
  name: string;
  genre: string;
  /** Bundled square image path, or '' for a generated monogram. */
  image: string;
  snippet: {
    /** Path under `app/public/snippets/`, pre-downloaded — never streamed at the festival. */
    file: string;
    title: string;
    durationSec: number;
  };
}

export interface Slot {
  id: string;
  stageId: string;
  artistId: string;
  /** ISO start/end. Demo data is re-based so something is always playing "now". */
  start: string;
  end: string;
}

export type GateKind = 'city' | 'sponsor' | 'custom';
export type GateRole = 'entrance' | 'meeting';

export interface Gate {
  id: string;
  venueId: string;
  kind: GateKind;
  role: GateRole;
  /** "Tokyo", a sponsor name, or the custom gate's name. */
  name: string;
  /** Short line under the name, e.g. "Main entrance · East". */
  subtitle: string;
  color: string;
  position: LngLat;
  /**
   * Every gate is a Portal with two points of view (this side / far side);
   * the user picks which one is large. Only the custom gate is `callable`.
   */
  povs: [Pov, Pov];
  callable: boolean;
}

/** Anything the user can route to or pin as a meeting point. */
export type PoiRef =
  | { kind: 'stage'; id: string }
  | { kind: 'gate'; id: string }
  | { kind: 'friend'; id: UserId }
  | { kind: 'pin'; lat: number; lng: number; label: string };

// ───────────────────────────── transport ────────────────────────────

/** Coarse link quality the UI adapts to. */
export type LinkStatus = 'online' | 'weak' | 'offline';

export interface DataUsage {
  bytesUp: number;
  bytesDown: number;
  /** Unix ms the counters started. */
  since: number;
}

export type Unsub = () => void;

export type NibiErrorCode =
  | 'ticket_invalid'
  | 'ticket_used'
  | 'user_not_found'
  | 'offline'
  | 'not_configured'
  | 'unknown';

export class NibiError extends Error {
  code: NibiErrorCode;
  constructor(code: NibiErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'NibiError';
    this.code = code;
  }
}

/**
 * The one seam between UI and network. Two implementations:
 *  - `mock`: in-memory + localStorage + simulated friends; used when no cloud
 *    keys are configured, in tests, and as the demo safety net.
 *  - `cloud`: Supabase (profiles, friends, chat, media) + MQTT (locations,
 *    call signalling) + LiveKit (audio/video).
 *
 * Everything is scoped to the signed-in user passed to `connect`.
 */
export interface Backend {
  readonly kind: 'mock' | 'cloud';

  /** (Re)connect realtime channels as this user; `null` before onboarding. */
  connect(me: UserId | null): Promise<void>;
  onStatus(cb: (status: LinkStatus) => void): Unsub;
  usage(): DataUsage;

  // identity
  /**
   * Validates a scanned ticket. Throws NibiError('ticket_invalid') for a malformed code.
   * If the returned ticket already has an `ownerId`, the app restores that profile
   * (re-install / second login) instead of creating a new one.
   */
  redeemTicket(code: string): Promise<Ticket>;
  /** Allocates a unique UserId and claims the ticket. */
  createProfile(input: NewProfile): Promise<Profile>;
  updateProfile(patch: Partial<Pick<Profile, 'name' | 'photo' | 'phoneHash'>>): Promise<Profile>;
  getProfile(id: UserId): Promise<Profile | null>;
  /** Contact matching: returns profiles whose phoneHash is in the list. */
  matchContacts(phoneHashes: string[]): Promise<Profile[]>;

  // friends
  listFriends(): Promise<Friend[]>;
  /** `via: 'qr'` is accepted immediately on both sides. Throws 'user_not_found'. */
  requestFriend(other: UserId, via: FriendVia): Promise<Friend>;
  respondFriend(other: UserId, accept: boolean): Promise<void>;
  removeFriend(other: UserId): Promise<void>;
  /** Fires with the full list whenever it changes. */
  onFriends(cb: (friends: Friend[]) => void): Unsub;

  // location
  /** Fire-and-forget. While offline only the newest fix is kept and sent on reconnect. */
  publishLocation(fix: LocationFix): void;
  /** Fixes of accepted friends, including the last known one on subscribe. */
  onLocation(cb: (fix: LocationFix) => void): Unsub;

  // chat
  listConversations(): Promise<Conversation[]>;
  openDm(other: UserId): Promise<Conversation>;
  createGroup(name: string, memberIds: UserId[]): Promise<Conversation>;
  listMessages(convId: string, opts?: { before?: number; limit?: number }): Promise<Message[]>;
  /** Resolves once the server has it. Throws NibiError('offline') if it can't be sent now. */
  sendMessage(draft: MessageDraft): Promise<Message>;
  /** Incoming messages for any of my conversations (not my own echoes). */
  onMessage(cb: (message: Message) => void): Unsub;
  /** Uploads a photo or voice note, returns its public URL. */
  uploadMedia(blob: Blob, kind: 'photo' | 'voice'): Promise<string>;

  // call signalling
  sendSignal(to: UserId, signal: CallSignal): Promise<void>;
  onSignal(cb: (from: UserId, signal: CallSignal) => void): Unsub;

  // realtime media
  /** Throws NibiError('not_configured') when LiveKit keys are missing. */
  /**
   * `identity` lets a phone join as a device role (e.g. `identities.stageCam(...)`) instead of
   * as its user; `name` overrides the display name. Both default to the signed-in user.
   */
  rtcToken(room: string, opts: { canPublish: boolean; identity?: string; name?: string }): Promise<RtcGrant>;
}

// ────────────────────────── rooms and topics ────────────────────────

/** LiveKit room names. Keep app and portal in sync by only using these. */
export const rooms = {
  /** Stage camera feed: one publisher (a "stage cam" phone), many viewers. */
  stagePov: (stageId: string, povId: string) => `stage-${stageId}-${povId}`,
  /** Portal kiosk feed: the kiosk publishes its filtered, moderated canvas. */
  portal: (gateId: string) => `portal-${gateId}`,
  /** 1:1 call between friends; order-independent. */
  call: (a: UserId, b: UserId) => `call-${[a, b].sort().join('_')}`,
} as const;

/** LiveKit participant identities with a role prefix. */
export const identities = {
  user: (id: UserId) => `user:${id}`,
  stageCam: (stageId: string, povId: string) => `stagecam:${stageId}:${povId}`,
  portal: (gateId: string) => `portal:${gateId}`,
} as const;

/** MQTT topics. `ns` isolates this deployment on a shared broker. */
export const topics = {
  /** Retained, binary (see wire.ts), one per user. */
  location: (ns: string, id: UserId) => `nibi/${ns}/loc/${id}`,
  /** QoS 1 JSON CallSignal envelopes addressed to one user. */
  signal: (ns: string, id: UserId) => `nibi/${ns}/sig/${id}`,
  /** QoS 1 JSON "something changed, refetch" nudges (friends, messages). */
  nudge: (ns: string, id: UserId) => `nibi/${ns}/nudge/${id}`,
} as const;

/** Environment variables read by both Vite apps (one `.env.local` at the repo root). */
export interface NibiEnv {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
  VITE_LIVEKIT_URL?: string;
  /** Demo only: the key pair is bundled so the client can mint its own tokens. */
  VITE_LIVEKIT_API_KEY?: string;
  VITE_LIVEKIT_API_SECRET?: string;
  /** wss:// MQTT-over-WebSocket endpoint. */
  VITE_MQTT_URL?: string;
  VITE_MQTT_USERNAME?: string;
  VITE_MQTT_PASSWORD?: string;
  /** Namespace for MQTT topics and LiveKit rooms; pick something unguessable. */
  VITE_NIBI_NS?: string;
}
