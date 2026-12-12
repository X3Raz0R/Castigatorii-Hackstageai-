/**
 * Database rows (snake_case, see supabase/schema.sql) ↔ contract types
 * (shared/contracts.ts). Pure mapping, no network.
 */
import { QR_TICKET_PREFIX, TICKET_CODE_PATTERN } from '@shared/contracts';
import type {
  Conversation,
  ConversationKind,
  Friend,
  FriendStatus,
  FriendVia,
  LocationFix,
  Message,
  MessageBody,
  Profile,
  Ticket,
  TicketTier,
  UserId,
} from '@shared/contracts';

/** Postgres timestamptz (ISO text) → unix ms. */
export function toMs(iso: string | null | undefined, fallback = 0): number {
  if (!iso) return fallback;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : fallback;
}

// ───────────────────────────── identity ─────────────────────────────

export interface ProfileRow {
  id: string;
  name: string;
  photo?: string | null;
  hue?: number | null;
  ticket_code?: string | null;
  phone_hash?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

export function profileFromRow(row: ProfileRow): Profile {
  const profile: Profile = {
    id: row.id,
    name: row.name,
    photo: row.photo ?? '',
    hue: row.hue ?? 0,
    ticketCode: row.ticket_code ?? '',
    createdAt: toMs(row.created_at),
  };
  if (row.phone_hash) profile.phoneHash = row.phone_hash;
  return profile;
}

export interface TicketRow {
  code: string;
  tier: TicketTier;
  festival: string;
  label: string;
  valid_from: string;
  valid_to: string;
  gate_id?: string | null;
  owner_id?: string | null;
}

export function ticketFromRow(row: TicketRow): Ticket {
  const ticket: Ticket = {
    code: row.code,
    tier: row.tier,
    festival: row.festival,
    label: row.label,
    validFrom: row.valid_from,
    validTo: row.valid_to,
  };
  if (row.gate_id) ticket.gateId = row.gate_id;
  if (row.owner_id) ticket.ownerId = row.owner_id;
  return ticket;
}

/** Accepts a raw code or a scanned `nibi://t/…` payload; null when malformed. */
export function normaliseTicketCode(input: string): string | null {
  let code = input.trim();
  if (code.toLowerCase().startsWith(QR_TICKET_PREFIX)) code = code.slice(QR_TICKET_PREFIX.length);
  code = code.trim().toUpperCase();
  return TICKET_CODE_PATTERN.test(code) ? code : null;
}

// Same sample values as the mock backend, so both backends issue identical tickets.
const TICKET_LABEL: Record<TicketTier, string> = {
  GA: '5-day pass · General Access',
  VIP: '5-day pass · VIP',
  BACKSTAGE: '5-day pass · Backstage',
};

/** The row for a ticket seen for the first time (any well-formed code is valid in the demo). */
export function newTicketRow(code: string): TicketRow {
  const tier = code.split('-')[1] as TicketTier;
  return {
    code,
    tier,
    festival: 'Beach, Please! 2027',
    label: TICKET_LABEL[tier],
    valid_from: '2027-07-07',
    valid_to: '2027-07-11',
    gate_id: tier === 'GA' ? 'gate-tokyo' : 'gate-rio',
  };
}

// ────────────────────────────── friends ─────────────────────────────

export interface FriendshipRow {
  a: UserId;
  b: UserId;
  status: 'pending' | 'accepted';
  via: FriendVia;
  requested_by: UserId;
  created_at?: string | null;
  accepted_at?: string | null;
}

/** A pair is stored once, smaller id first (byte order — the table has the same check). */
export function pairOf(x: UserId, y: UserId): { a: UserId; b: UserId } {
  return x < y ? { a: x, b: y } : { a: y, b: x };
}

export function friendStatus(
  row: Pick<FriendshipRow, 'status' | 'requested_by'>,
  me: UserId,
): FriendStatus {
  if (row.status === 'accepted') return 'accepted';
  return row.requested_by === me ? 'pending_out' : 'pending_in';
}

export function friendFromRow(row: FriendshipRow, me: UserId, profile: Profile): Friend {
  return {
    profile,
    status: friendStatus(row, me),
    since: toMs(row.accepted_at ?? row.created_at, Date.now()),
  };
}

/** One row of the `nibi_friends` RPC: the friendship joined with the other profile, minus the photo. */
export interface FriendListRow {
  other_id: UserId;
  status: 'pending' | 'accepted';
  via: FriendVia;
  requested_by: UserId;
  since: string;
  name: string;
  hue: number | null;
  created_at: string | null;
  /** profiles.updated_at — the cache key for the photo. */
  rev: string | null;
}

export function friendFromListRow(row: FriendListRow, me: UserId, photo: string): Friend {
  return {
    profile: {
      id: row.other_id,
      name: row.name,
      photo,
      hue: row.hue ?? 0,
      // A friend's ticket code is never sent to other phones: it restores their account.
      ticketCode: '',
      createdAt: toMs(row.created_at),
    },
    status: friendStatus(row, me),
    since: toMs(row.since),
  };
}

export type FriendPlan =
  | { op: 'insert'; row: FriendshipRow }
  /** Flip the existing pending row to accepted. */
  | { op: 'accept' }
  /** Nothing to write: already friends, or my own request is still pending. */
  | { op: 'keep' };

/**
 * What `requestFriend` has to write. A QR scan is accepted on the spot; so are
 * two people who each asked the other.
 */
export function planFriendRequest(
  existing: FriendshipRow | null,
  me: UserId,
  other: UserId,
  via: FriendVia,
): FriendPlan {
  if (!existing) {
    return {
      op: 'insert',
      row: {
        ...pairOf(me, other),
        status: via === 'qr' ? 'accepted' : 'pending',
        via,
        requested_by: me,
        ...(via === 'qr' ? { accepted_at: new Date().toISOString() } : {}),
      },
    };
  }
  if (existing.status === 'pending' && (via === 'qr' || existing.requested_by !== me)) {
    return { op: 'accept' };
  }
  return { op: 'keep' };
}

// ─────────────────────────────── chat ───────────────────────────────

export interface MessageRow {
  id: string;
  conv_id: string;
  sender_id: UserId;
  body: unknown;
  sent_at: string;
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStr = (v: unknown): v is string => typeof v === 'string';

/** Rows are written by other phones through open policies, so the body is checked before the UI sees it. */
export function parseBody(value: unknown): MessageBody | null {
  if (typeof value !== 'object' || value === null) return null;
  const b = value as Record<string, unknown>;
  switch (b.kind) {
    case 'text':
      return isStr(b.text) ? { kind: 'text', text: b.text } : null;
    case 'photo':
      if (!isStr(b.url) || !isNum(b.w) || !isNum(b.h)) return null;
      return { kind: 'photo', url: b.url, w: b.w, h: b.h, thumb: isStr(b.thumb) ? b.thumb : '' };
    case 'voice':
      if (!isStr(b.url) || !isNum(b.durationMs)) return null;
      return {
        kind: 'voice',
        url: b.url,
        durationMs: b.durationMs,
        waveform: Array.isArray(b.waveform) ? b.waveform.filter(isNum) : [],
      };
    case 'pin': {
      if (!isNum(b.lat) || !isNum(b.lng)) return null;
      const pin: MessageBody = {
        kind: 'pin',
        lat: b.lat,
        lng: b.lng,
        label: isStr(b.label) ? b.label : '',
        venueId: isStr(b.venueId) ? b.venueId : '',
      };
      if (isStr(b.poiId)) pin.poiId = b.poiId;
      return pin;
    }
    default:
      return null;
  }
}

export function messageFromRow(row: MessageRow): Message | null {
  const body = parseBody(row.body);
  if (!body) return null;
  return {
    id: row.id,
    convId: row.conv_id,
    senderId: row.sender_id,
    body,
    sentAt: toMs(row.sent_at, Date.now()),
    status: 'sent',
  };
}

/** One row of the `nibi_conversations` RPC. */
export interface ConversationRow {
  id: string;
  kind: ConversationKind;
  name: string | null;
  created_at: string | null;
  member_ids: UserId[] | null;
  last_message: MessageRow | null;
}

export function conversationFromRow(row: ConversationRow): Conversation {
  const conv: Conversation = {
    id: row.id,
    kind: row.kind === 'group' ? 'group' : 'dm',
    name: row.name ?? '',
    memberIds: [...(row.member_ids ?? [])].sort(),
    createdAt: toMs(row.created_at),
  };
  const last = row.last_message ? messageFromRow(row.last_message) : null;
  if (last) conv.lastMessage = last;
  return conv;
}

export function dmId(x: UserId, y: UserId): string {
  return `dm-${[x, y].sort().join('_')}`;
}

/** Newest activity first — the order the chat list shows. */
export function byActivity(x: Conversation, y: Conversation): number {
  return (y.lastMessage?.sentAt ?? y.createdAt) - (x.lastMessage?.sentAt ?? x.createdAt);
}

// ───────────────────────────── location ─────────────────────────────

export interface LocationRow {
  user_id: UserId;
  lat: number;
  lng: number;
  acc: number;
  heading: number | null;
  /** Postgres bigint: arrives as a number, or as a string from some drivers. */
  ts: number | string;
  background: boolean;
  battery: number | null;
}

export function locationToRow(fix: LocationFix): LocationRow & { updated_at: string } {
  return {
    user_id: fix.userId,
    lat: fix.lat,
    lng: fix.lng,
    acc: Math.max(0, Math.round(fix.acc)),
    heading: fix.heading !== undefined && Number.isFinite(fix.heading) ? fix.heading : null,
    ts: Math.round(fix.ts),
    background: fix.background === true,
    battery:
      fix.battery !== undefined && Number.isFinite(fix.battery) ? Math.round(fix.battery) : null,
    updated_at: new Date().toISOString(),
  };
}

export function locationFromRow(row: LocationRow): LocationFix | null {
  const ts = Number(row.ts);
  if (!isNum(row.lat) || !isNum(row.lng) || !Number.isFinite(ts)) return null;
  if (Math.abs(row.lat) > 90 || Math.abs(row.lng) > 180) return null;
  const fix: LocationFix = { userId: row.user_id, lat: row.lat, lng: row.lng, acc: row.acc ?? 0, ts };
  if (row.heading !== null && row.heading !== undefined) fix.heading = row.heading;
  if (row.background) fix.background = true;
  if (row.battery !== null && row.battery !== undefined) fix.battery = row.battery;
  return fix;
}
