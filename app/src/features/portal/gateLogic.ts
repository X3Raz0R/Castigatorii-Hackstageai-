/** Pure decisions behind the gate sheet and the Portal call. No React, no network. */
import { LOCATION_STALE_MS } from '@shared/contracts';
import type {
  Conversation,
  Friend,
  Gate,
  LinkStatus,
  LngLat,
  LocationFix,
  MessageBody,
  Pov,
  Profile,
  UserId,
} from '@shared/contracts';
import { haversine } from '@/lib/geo';
// Type-only: keeps livekit out of this module (and its tests).
import type { LiveViewState, RtcErrorCode } from '@/lib/rtc';

// ───────────────────────────── friends ──────────────────────────────

export const NEAR_GATE_M = 40;

/** Accepted friends with a fresh fix within `radiusM` of the gate, closest first. */
export function friendsNear(
  position: LngLat,
  friends: readonly Friend[],
  fixes: Readonly<Record<UserId, LocationFix>>,
  now: number,
  radiusM: number = NEAR_GATE_M,
): Friend[] {
  const hits: { friend: Friend; d: number }[] = [];
  for (const friend of friends) {
    if (friend.status !== 'accepted') continue;
    const fix = fixes[friend.profile.id];
    // "Last seen here a while ago" is not "here".
    if (!fix || now - fix.ts > LOCATION_STALE_MS) continue;
    const d = haversine([fix.lng, fix.lat], position);
    if (d <= radiusM) hits.push({ friend, d });
  }
  return hits.sort((a, b) => a.d - b.d).map((h) => h.friend);
}

/** "Ana", "Ana, Mihai", "Ana, Mihai +2". */
export function nameList(names: readonly string[], max = 2): string {
  const shown = names.slice(0, max).join(', ');
  const extra = names.length - max;
  return extra > 0 ? `${shown} +${extra}` : shown;
}

// ──────────────────────────── points of view ────────────────────────

export type PovSource = 'live' | 'recording' | 'generated';
export type GeneratedVariant = 'city' | 'festival' | 'pattern';

const isRemote = (src: string): boolean => /^(https?:)?\/\//i.test(src);

/**
 * What a point of view can actually show right now. Bundled recordings always
 * play; a remote one is never pulled on a weak or dead link (principle 4), the
 * generated scene stands in for it.
 */
export function povSource(pov: Pov, link: LinkStatus): PovSource {
  if (pov.kind === 'live') return pov.room ? 'live' : 'generated';
  if (!pov.src) return 'generated';
  return isRemote(pov.src) && link !== 'online' ? 'generated' : 'recording';
}

/** Which generated scene stands in for footage: this side is the festival, the far side the place. */
export function generatedVariant(gate: Pick<Gate, 'kind' | 'povs'>, pov: Pov): GeneratedVariant {
  if (gate.kind === 'custom') return 'pattern';
  if (pov.id === gate.povs[0].id) return 'festival';
  return gate.kind === 'city' ? 'city' : 'pattern';
}

/** Seed for the generated scene, stable per gate and side. */
export function generatedSeed(gate: Pick<Gate, 'id' | 'venueId' | 'name' | 'kind' | 'povs'>, pov: Pov): string {
  const variant = generatedVariant(gate, pov);
  // The same city looks the same from every venue; the festival side is local to the gate.
  if (variant === 'city') return gate.name;
  if (variant === 'festival') return `${gate.venueId}:${gate.id}`;
  return gate.name;
}

/** The view shown large when the sheet opens: the live Portal, else the far side. */
export function initialLargePov(gate: Pick<Gate, 'povs'>): 0 | 1 {
  if (gate.povs[0].kind === 'live') return 0;
  return 1;
}

// ───────────────────────────── meet here ────────────────────────────

export interface MeetTarget {
  key: string;
  /** Existing conversation to post into… */
  convId?: string;
  /** …or a friend to open a DM with first. */
  userId?: UserId;
  /** Empty for an unnamed group; the UI supplies the fallback. */
  name: string;
  /** The other person, for DMs and friends. */
  profile?: Profile;
  group: boolean;
  members: number;
}

/** Everyone a pin can be sent to: conversations by recent activity, then friends without a chat yet. */
export function meetTargets(
  conversations: readonly Conversation[],
  friends: readonly Friend[],
  me: UserId | null | undefined,
): MeetTarget[] {
  const byId = new Map(friends.map((f) => [f.profile.id, f.profile]));
  const inDm = new Set<UserId>();
  const out: MeetTarget[] = [];

  for (const conv of conversations) {
    if (conv.kind === 'group') {
      out.push({ key: `c:${conv.id}`, convId: conv.id, name: conv.name, group: true, members: conv.memberIds.length });
      continue;
    }
    const other = conv.memberIds.find((id) => id !== me) ?? conv.memberIds[0];
    if (other === undefined) continue;
    inDm.add(other);
    const profile = byId.get(other);
    out.push({
      key: `c:${conv.id}`,
      convId: conv.id,
      userId: other,
      name: profile?.name ?? other,
      profile,
      group: false,
      members: conv.memberIds.length,
    });
  }

  for (const friend of friends) {
    if (friend.status !== 'accepted' || inDm.has(friend.profile.id)) continue;
    out.push({
      key: `u:${friend.profile.id}`,
      userId: friend.profile.id,
      name: friend.profile.name,
      profile: friend.profile,
      group: false,
      members: 2,
    });
  }
  return out;
}

/** The chat message that says "meet me at this gate". */
export function gatePin(gate: Pick<Gate, 'id' | 'venueId' | 'name' | 'position'>): MessageBody {
  return {
    kind: 'pin',
    lat: gate.position[1],
    lng: gate.position[0],
    label: gate.name,
    venueId: gate.venueId,
    poiId: gate.id,
  };
}

// ───────────────────────────── portal call ──────────────────────────

export type CallStatus =
  | 'calling'
  | 'live'
  /** Weak link: video held back in both directions, sound keeps going. */
  | 'audio_only'
  /** In the room, but nobody is publishing as `portal:*`. */
  | 'portal_offline'
  | 'reconnecting'
  | 'no_connection'
  | 'not_configured'
  | 'taken'
  | 'failed';

export function callStatus(view: LiveViewState, link: LinkStatus, errorCode: RtcErrorCode | null): CallStatus {
  switch (view) {
    case 'idle':
    case 'connecting':
      return 'calling';
    case 'waiting':
      return 'portal_offline';
    case 'live':
      return 'live';
    case 'paused':
      return 'audio_only';
    case 'reconnecting':
      return link === 'offline' ? 'no_connection' : 'reconnecting';
    case 'not_configured':
      return 'not_configured';
    case 'error':
      return errorCode === 'taken' ? 'taken' : 'failed';
  }
}

/** The user is actually reaching the Portal screen (so the call timer runs). */
export function onPortal(status: CallStatus): boolean {
  return status === 'live' || status === 'audio_only';
}

/** "0:07", "12:40", "1:02:03". */
export function formatClock(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}
