/**
 * Everything that arrives on the socket passes through here: wrong shapes give
 * null, right ones come back as fresh objects with only the known fields.
 */
import type { ClientMsg, GolfPhoneEvent, GolfState, Group, Guest, PortalAnchor, PortalNow, Shot, Target } from '../../shared/v2.ts';

type Obj = Record<string, unknown>;

const ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,95}$/;

export const isId = (v: unknown): v is string => typeof v === 'string' && ID.test(v);

/** People one `group.add` may bring in. */
const MAX_ADD = 50;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown, lo: number, hi: number): number | null =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null;

export function asGuest(v: unknown): Guest | null {
  if (!isObj(v) || !isId(v.id)) return null;
  return { id: v.id, name: text(v.name, 24), hue: num(v.hue, 0, 359) ?? 0 };
}

function asTarget(v: unknown): Target | null {
  if (!isObj(v)) return null;
  if (v.kind === 'me') return { kind: 'me' };
  if ((v.kind === 'group' || v.kind === 'person') && isId(v.id)) return { kind: v.kind, id: v.id };
  return null;
}

export function asShot(v: unknown): Shot | null {
  if (!isObj(v) || !isId(v.id) || !isId(v.authorId)) return null;
  const target = asTarget(v.target);
  const takenAt = num(v.takenAt, 0, 1e15);
  if (!target || takenAt === null) return null;
  const shot: Shot = {
    id: v.id,
    authorId: v.authorId,
    authorName: text(v.authorName, 24),
    takenAt,
    media: v.media === 'video' ? 'video' : 'photo',
    w: num(v.w, 1, 20000) ?? 3,
    h: num(v.h, 1, 20000) ?? 4,
    double: v.double === true,
    target,
    zoneId: isId(v.zoneId) ? v.zoneId : null,
  };
  if (shot.double && isObj(v.insetAt)) {
    const x = num(v.insetAt.x, 0, 1);
    const y = num(v.insetAt.y, 0, 1);
    if (x !== null && y !== null) shot.insetAt = { x, y };
  }
  if (isId(v.copyOf)) shot.copyOf = v.copyOf;
  // `sampleSrc` is a path inside the phone's bundle, useless to anyone else.
  if (v.sample === true) shot.sample = true;
  return shot;
}

export function asGroup(v: unknown): Group | null {
  if (!isObj(v) || !isId(v.id) || !isId(v.code) || !Array.isArray(v.memberIds)) return null;
  return {
    id: v.id,
    name: text(v.name, 32),
    code: v.code.toUpperCase(),
    memberIds: [...new Set(v.memberIds.filter(isId))].slice(0, 200),
    createdAt: num(v.createdAt, 0, 1e15) ?? Date.now(),
  };
}

function asGolfEvent(v: unknown): GolfPhoneEvent | null {
  if (!isObj(v)) return null;
  if (v.e === 'join' || v.e === 'leave') return { e: v.e };
  const yaw = num(v.yaw, -180, 180);
  if (yaw === null) return null;
  if (v.e === 'aim') return { e: 'aim', yaw };
  const power = num(v.power, 0, 1);
  return v.e === 'swing' && power !== null ? { e: 'swing', power, yaw } : null;
}

const PHASES = ['waiting', 'aim', 'rolling', 'sunk', 'over'] as const;

function asGolfState(v: unknown): GolfState | null {
  if (!isObj(v)) return null;
  const phase = PHASES.find((p) => p === v.phase);
  if (!phase) return null;
  return {
    phase,
    playerName: text(v.playerName, 24),
    playerId: isId(v.playerId) ? v.playerId : null,
    shot: num(v.shot, 1, 99) ?? 1,
    shots: num(v.shots, 1, 99) ?? 3,
  };
}

export function asAnchor(v: unknown): PortalAnchor | null {
  if (!isObj(v) || !isId(v.gateId)) return null;
  const lng = num(v.lng, -180, 180);
  const lat = num(v.lat, -90, 90);
  return lng === null || lat === null ? null : { gateId: v.gateId, lng, lat, at: num(v.at, 0, 1e15) ?? Date.now() };
}

function asNow(v: unknown): PortalNow | null {
  if (!isObj(v)) return null;
  const mode = (['throw', 'moment', 'golf', 'mirror'] as const).find((m) => m === v.mode);
  return mode ? { mode, author: typeof v.author === 'string' ? v.author.slice(0, 24) : null, showing: v.showing === true } : null;
}

export function parseClientMsg(raw: string): ClientMsg | null {
  let m: unknown;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(m)) return null;
  switch (m.t) {
    case 'hello': {
      if (m.role === 'portal') return isId(m.gateId) ? { t: 'hello', role: 'portal', gateId: m.gateId } : null;
      const guest = asGuest(m.guest);
      if (m.role !== 'phone' || !guest) return null;
      return isId(m.key) ? { t: 'hello', role: 'phone', guest, key: m.key } : { t: 'hello', role: 'phone', guest };
    }
    case 'guest': {
      const guest = asGuest(m.guest);
      return guest ? { t: 'guest', guest } : null;
    }
    case 'shot': {
      const shot = asShot(m.shot);
      return shot ? { t: 'shot', shot } : null;
    }
    case 'group.create': {
      const group = asGroup(m.group);
      return group ? { t: 'group.create', group } : null;
    }
    case 'group.join':
      return typeof m.code === 'string' ? { t: 'group.join', code: m.code.trim().slice(0, 96).toUpperCase() } : null;
    case 'friend.add':
      return isId(m.id) ? { t: 'friend.add', id: m.id } : null;
    case 'group.add':
      return isId(m.groupId) && Array.isArray(m.ids)
        ? { t: 'group.add', groupId: m.groupId, ids: [...new Set(m.ids.filter(isId))].slice(0, MAX_ADD) }
        : null;
    case 'loc': {
      const lng = num(m.lng, -180, 180);
      const lat = num(m.lat, -90, 90);
      return lng === null || lat === null ? null : { t: 'loc', lng, lat };
    }
    case 'portal.arm': {
      const shot = asShot(m.shot);
      return shot && isId(m.gateId) ? { t: 'portal.arm', gateId: m.gateId, shot } : null;
    }
    case 'portal.throw':
      return isId(m.gateId) && isId(m.shotId)
        ? { t: 'portal.throw', gateId: m.gateId, shotId: m.shotId, speed: num(m.speed, 0, 1) ?? 0.5 }
        : null;
    case 'portal.landed':
    case 'portal.remove':
      return isId(m.gateId) && isId(m.shotId) ? { t: m.t, gateId: m.gateId, shotId: m.shotId } : null;
    case 'golf': {
      const ev = asGolfEvent(m.ev);
      return ev && isId(m.gateId) ? { t: 'golf', gateId: m.gateId, ev } : null;
    }
    case 'golf.state': {
      const state = asGolfState(m.state);
      return state && isId(m.gateId) ? { t: 'golf.state', gateId: m.gateId, state } : null;
    }
    case 'portal.watch':
      return isId(m.gateId) ? { t: 'portal.watch', gateId: m.gateId, on: m.on === true } : null;
    case 'portal.seen':
      return { t: 'portal.seen' };
    case 'portal.anchor': {
      const a = asAnchor(m);
      const accuracy = num(m.accuracy, 0, 1e6);
      return a && accuracy !== null ? { t: 'portal.anchor', gateId: a.gateId, lng: a.lng, lat: a.lat, accuracy } : null;
    }
    case 'portal.now': {
      const now = asNow(m.now);
      return now && isId(m.gateId) ? { t: 'portal.now', gateId: m.gateId, now } : null;
    }
    case 'ping':
      return { t: 'ping', at: num(m.at, 0, 1e15) ?? 0 };
    default:
      return null;
  }
}
