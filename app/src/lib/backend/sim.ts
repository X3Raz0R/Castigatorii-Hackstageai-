/**
 * Demo crowd: six simulated friends layered over any Backend.
 *
 * `withDemoCrowd(base)` returns a Backend that behaves exactly like `base`
 * until `startSim()` is called. While the sim runs, the bots show up as
 * accepted friends, walk between the stages and gates of the venue on screen,
 * and answer chat messages with short canned lines. Nothing about the bots
 * touches the network, so they work with the mock and the cloud backend alike.
 */
import { NibiError, USER_ID_PREFIX } from '@shared/contracts';
import type {
  Backend,
  CallSignal,
  Conversation,
  Friend,
  LinkStatus,
  LngLat,
  LocationFix,
  Message,
  MessageDraft,
  Profile,
  UserId,
} from '@shared/contracts';
import { gatesOf } from '@/data/gates';
import { stagesOf } from '@/data/stages';
import { bearing, haversine, lerpLngLat, metresToLngLat } from '@/lib/geo';
import { uuid } from '@/lib/ids';
import { readJson, writeJson } from '@/lib/storage';
import { slimBody } from './mock';

type Lang = 'en' | 'ro';

// ─────────────────────────────── bots ───────────────────────────────

const BOT_PREFIX = `${USER_ID_PREFIX}BT`;

const BOT_SEEDS: { code: string; name: string; hue: number; speed: number }[] = [
  { code: '22', name: 'Andrei', hue: 18, speed: 1.35 },
  { code: '33', name: 'Ioana', hue: 328, speed: 1.2 },
  { code: '44', name: 'Vlad', hue: 205, speed: 1.45 },
  { code: '55', name: 'Mara', hue: 268, speed: 1.15 },
  { code: '66', name: 'Radu', hue: 148, speed: 1.3 },
  { code: '77', name: 'Teo', hue: 44, speed: 1.25 },
];

export function isBotId(id: UserId): boolean {
  return id.startsWith(BOT_PREFIX);
}

/** Gradient + initial, drawn locally. No photos of real people. */
function avatar(name: string, hue: number): string {
  const initial = name.slice(0, 1).toUpperCase();
  const from = `hsl(${hue} 78% 58%)`;
  const to = `hsl(${(hue + 42) % 360} 72% 34%)`;
  if (typeof document !== 'undefined') {
    try {
      const size = 96;
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const gradient = ctx.createLinearGradient(0, 0, size, size);
        gradient.addColorStop(0, from);
        gradient.addColorStop(1, to);
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, size, size);
        ctx.fillStyle = 'rgba(255,255,255,0.94)';
        ctx.font = '600 44px "Inter Variable", Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(initial, size / 2, size / 2 + 3);
        return canvas.toDataURL('image/jpeg', 0.78);
      }
    } catch {
      // fall through to the SVG version
    }
  }
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs>` +
    `<rect width="96" height="96" fill="url(#g)"/>` +
    `<text x="48" y="51" font-family="Inter,system-ui,sans-serif" font-size="44" font-weight="600" ` +
    `fill="white" text-anchor="middle" dominant-baseline="middle">${initial}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

let botCache: Profile[] | null = null;

/** The six demo profiles (avatars are generated on first use). */
export function simBots(): Profile[] {
  botCache ??= BOT_SEEDS.map((seed) => ({
    id: BOT_PREFIX + seed.code,
    name: seed.name,
    photo: avatar(seed.name, seed.hue),
    hue: seed.hue,
    ticketCode: `BP26-GA-BOT0${seed.code}`,
    createdAt: 0,
  }));
  return botCache;
}

function botById(id: UserId): Profile | undefined {
  return simBots().find((b) => b.id === id);
}

// ─────────────────────────── canned lines ───────────────────────────

const LINES: Record<Lang, { text: string[]; pin: string; photo: string; voice: string; seeds: string[] }> = {
  en: {
    text: [
      'On my way!',
      "Where are you? I can't see you in this crowd",
      'Meet at the Portal in 5?',
      'Signal is terrible here, but this got through',
      'This set is unreal',
      'Save me a spot near the front',
      'Getting drinks, want anything?',
      'Give me 10 minutes',
    ],
    pin: 'Got the pin, heading there',
    photo: 'Great shot!',
    voice: 'Too loud to listen right now, text me',
    seeds: ["We're by the main stage, left side. Come!", 'Did you get in yet?'],
  },
  ro: {
    text: [
      'Vin acum!',
      'Unde ești? Nu te văd în mulțimea asta',
      'Ne vedem la Portal în 5 minute?',
      'Semnalul e groaznic aici, dar mesajul a ajuns',
      'Setul ăsta e ireal',
      'Ține-mi un loc în față',
      'Iau ceva de băut, vrei și tu?',
      'Dă-mi 10 minute',
    ],
    pin: 'Am primit pinul, vin acolo',
    photo: 'Ce poză tare!',
    voice: 'E prea zgomot să ascult acum, scrie-mi',
    seeds: ['Suntem la scena principală, pe stânga. Hai!', 'Ai intrat?'],
  },
};

// ─────────────────────────────── state ──────────────────────────────

export interface SimConfig {
  /** Venue whose points of interest the bots walk between. */
  venueId: () => string;
  /** Language of the canned replies. */
  lang: () => Lang;
}

let config: SimConfig = { venueId: () => 'nibiru', lang: () => 'en' };

/** Boot injects store getters here, which keeps this module free of store imports. */
export function configureSim(next: Partial<SimConfig>): void {
  config = { ...config, ...next };
}

interface SimStore {
  removed: UserId[];
  convs: Conversation[];
  msgs: Record<string, Message[]>;
  seeded: boolean;
}

interface Walker {
  bot: Profile;
  speed: number;
  venueId: string | null;
  pos: LngLat | null;
  target: LngLat | null;
  pauseUntil: number;
  heading: number;
  battery: number;
  lastEmit: number;
}

const TICK_MS = 1000;
const EMIT_MOVING_MS = 2000;
const EMIT_IDLE_MS = 15_000;
const SIM_CONV_PREFIX = 'sim-';

let active = false;
let me: UserId | null = null;
let linkStatus: LinkStatus = 'online';
let store: SimStore = { removed: [], convs: [], msgs: {}, seeded: false };
let walkers: Walker[] = [];
let ticker: ReturnType<typeof setInterval> | null = null;
const timers = new Set<ReturnType<typeof setTimeout>>();
const lastFixes = new Map<UserId, LocationFix>();

const friendCbs = new Set<() => void>();
const locationCbs = new Set<(fix: LocationFix) => void>();
const messageCbs = new Set<(message: Message) => void>();
const signalCbs = new Set<(from: UserId, signal: CallSignal) => void>();

const storeKey = (): string => `nibi:sim:v1:${me ?? 'anon'}`;

function loadStore(): void {
  store = { removed: [], convs: [], msgs: {}, seeded: false, ...readJson<Partial<SimStore>>(storeKey(), {}) };
}

function saveStore(): void {
  const msgs: SimStore['msgs'] = {};
  for (const [id, list] of Object.entries(store.msgs)) {
    msgs[id] = list.slice(-200).map((m) => ({ ...m, body: slimBody(m.body, 60_000) }));
  }
  writeJson(storeKey(), { ...store, msgs });
}

/** Simulated friends pick up a call after about two seconds. */
export const BOT_ANSWER_MS = 2000;
const botCallsPending = new Set<string>();

function later(ms: number, fn: () => void): void {
  const handle = setTimeout(() => {
    timers.delete(handle);
    if (active) fn();
  }, ms);
  timers.add(handle);
}

function visibleBots(): Profile[] {
  return active ? simBots().filter((b) => !store.removed.includes(b.id)) : [];
}

function botFriends(): Friend[] {
  return visibleBots().map((profile) => ({ profile, status: 'accepted', since: profile.createdAt }));
}

function notifyFriends(): void {
  for (const cb of friendCbs) cb();
}

// ────────────────────────────── walking ─────────────────────────────

function pois(venueId: string): LngLat[] {
  return [...stagesOf(venueId).map((s) => s.position), ...gatesOf(venueId).map((g) => g.position)];
}

/** A spot in the crowd around a point of interest, not on top of it. */
function near(point: LngLat): LngLat {
  const radius = 6 + Math.random() * 16;
  const angle = Math.random() * Math.PI * 2;
  return metresToLngLat(point, Math.cos(angle) * radius, Math.sin(angle) * radius);
}

function pick<T>(list: T[]): T {
  return list[Math.floor(Math.random() * list.length)];
}

function emitFix(walker: Walker, now: number): void {
  if (!walker.pos) return;
  walker.lastEmit = now;
  const fix: LocationFix = {
    userId: walker.bot.id,
    lng: walker.pos[0],
    lat: walker.pos[1],
    acc: 6 + Math.round(Math.random() * 6),
    heading: walker.heading,
    ts: now,
    battery: Math.round(walker.battery),
  };
  lastFixes.set(fix.userId, fix);
  if (store.removed.includes(fix.userId)) return;
  for (const cb of locationCbs) cb(fix);
}

function tick(): void {
  const now = Date.now();
  const venueId = config.venueId();
  const points = pois(venueId);
  for (const walker of walkers) {
    if (points.length === 0) continue;
    // Venue switched (or its anchor moved): drop the bot somewhere in the new one.
    const lost = walker.pos && haversine(walker.pos, points[0]) > 3000;
    if (walker.venueId !== venueId || !walker.pos || lost) {
      walker.venueId = venueId;
      walker.pos = near(pick(points));
      walker.target = null;
      walker.pauseUntil = now + Math.random() * 12_000;
      emitFix(walker, now);
      continue;
    }
    walker.battery = Math.max(5, walker.battery - 0.002);
    if (now < walker.pauseUntil) {
      if (now - walker.lastEmit >= EMIT_IDLE_MS) emitFix(walker, now);
      continue;
    }
    if (!walker.target) walker.target = near(pick(points));
    const remaining = haversine(walker.pos, walker.target);
    const step = walker.speed * (TICK_MS / 1000);
    if (remaining <= step) {
      walker.pos = walker.target;
      walker.target = null;
      // Hang around for a while, like someone watching a set.
      walker.pauseUntil = now + 10_000 + Math.random() * 50_000;
      emitFix(walker, now);
      continue;
    }
    walker.heading = bearing(walker.pos, walker.target);
    walker.pos = lerpLngLat(walker.pos, walker.target, step / remaining);
    if (now - walker.lastEmit >= EMIT_MOVING_MS) emitFix(walker, now);
  }
}

// ─────────────────────────────── chat ───────────────────────────────

const isSimConv = (convId: string): boolean => convId.startsWith(SIM_CONV_PREFIX);
const dmIdFor = (botId: UserId): string => `${SIM_CONV_PREFIX}dm-${botId}`;

function withLast(conv: Conversation): Conversation {
  const list = store.msgs[conv.id];
  const last = list && list.length > 0 ? list[list.length - 1] : undefined;
  return last ? { ...conv, lastMessage: last } : { ...conv };
}

function ensureDm(botId: UserId): Conversation {
  const id = dmIdFor(botId);
  let conv = store.convs.find((c) => c.id === id);
  if (!conv) {
    conv = { id, kind: 'dm', name: '', memberIds: [me ?? 'me', botId].sort(), createdAt: Date.now() };
    store.convs.push(conv);
    saveStore();
  }
  return conv;
}

function botSays(convId: string, botId: UserId, text: string): void {
  const message: Message = {
    id: uuid(),
    convId,
    senderId: botId,
    body: { kind: 'text', text },
    sentAt: Date.now(),
    status: 'sent',
  };
  (store.msgs[convId] ??= []).push(message);
  saveStore();
  for (const cb of messageCbs) cb(message);
}

function scheduleReply(conv: Conversation, incoming: Message): void {
  const bots = conv.memberIds.filter(isBotId).filter((id) => !store.removed.includes(id));
  if (bots.length === 0) return;
  const botId = pick(bots);
  const deliver = (): void => {
    // Nothing arrives while the phone is offline; try again shortly.
    if (linkStatus === 'offline') {
      later(2000, deliver);
      return;
    }
    const lines = LINES[config.lang()];
    const body = incoming.body;
    const text =
      body.kind === 'pin'
        ? lines.pin
        : body.kind === 'photo'
          ? lines.photo
          : body.kind === 'voice'
            ? lines.voice
            : pick(lines.text);
    botSays(conv.id, botId, text);
  };
  later(1400 + Math.random() * 2200, deliver);
}

/** Two bots write first, so the chat tab is alive the first time it is opened. */
function seedOnce(): void {
  if (!me || store.seeded) return;
  const bots = visibleBots();
  const seeds = LINES[config.lang()].seeds;
  const plan: [Profile | undefined, string, number][] = [
    [bots[0], seeds[0], 6_000],
    [bots[2], seeds[1], 26_000],
  ];
  plan.forEach(([bot, text, delay], index) => {
    later(delay, () => {
      // Marked done only once the last line is out, so a reload in between retries.
      if (index === plan.length - 1) {
        store.seeded = true;
        saveStore();
      }
      if (!bot || store.removed.includes(bot.id)) return;
      const conv = ensureDm(bot.id);
      if ((store.msgs[conv.id] ?? []).length > 0) return;
      botSays(conv.id, bot.id, text);
    });
  });
}

// ───────────────────────────── lifecycle ────────────────────────────

/** Bots appear as accepted friends and start walking. Safe to call repeatedly. */
export function startSim(): void {
  if (active) return;
  active = true;
  loadStore();
  walkers = simBots().map((bot, i) => ({
    bot,
    speed: BOT_SEEDS[i].speed,
    venueId: null,
    pos: null,
    target: null,
    pauseUntil: 0,
    heading: 0,
    battery: 35 + Math.random() * 60,
    lastEmit: 0,
  }));
  tick();
  ticker = setInterval(tick, TICK_MS);
  notifyFriends();
  seedOnce();
}

/** Bots disappear from the friend list, the map and the chat list. */
export function stopSim(): void {
  if (!active) return;
  active = false;
  if (ticker) clearInterval(ticker);
  ticker = null;
  for (const handle of timers) clearTimeout(handle);
  timers.clear();
  walkers = [];
  lastFixes.clear();
  notifyFriends();
}

export function simActive(): boolean {
  return active;
}

// ───────────────────────────── decorator ────────────────────────────

/** Wraps a Backend so the demo crowd can be switched on and off at runtime. */
export function withDemoCrowd(base: Backend): Backend {
  let baseFriends: Friend[] = [];

  base.onStatus((status) => {
    linkStatus = status;
  });

  const merged = (list: Friend[]): Friend[] => [...list, ...botFriends()];

  return {
    kind: base.kind,

    async connect(id) {
      me = id;
      loadStore();
      await base.connect(id);
      if (active) {
        notifyFriends();
        seedOnce();
      }
    },
    onStatus: (cb) => base.onStatus(cb),
    usage: () => base.usage(),

    redeemTicket: (code) => base.redeemTicket(code),
    createProfile: (input) => base.createProfile(input),
    updateProfile: (patch) => base.updateProfile(patch),
    async getProfile(id) {
      return botById(id) ?? base.getProfile(id);
    },
    matchContacts: (hashes) => base.matchContacts(hashes),

    async listFriends() {
      baseFriends = await base.listFriends();
      return merged(baseFriends);
    },
    async requestFriend(other, via) {
      const bot = botById(other);
      if (bot && active) {
        store.removed = store.removed.filter((id) => id !== bot.id);
        saveStore();
        notifyFriends();
        const fix = lastFixes.get(bot.id);
        if (fix) for (const cb of locationCbs) cb(fix);
        return { profile: bot, status: 'accepted', since: Date.now() };
      }
      return base.requestFriend(other, via);
    },
    async respondFriend(other, accept) {
      if (isBotId(other)) return;
      return base.respondFriend(other, accept);
    },
    async removeFriend(other) {
      if (isBotId(other)) {
        if (!store.removed.includes(other)) store.removed.push(other);
        saveStore();
        notifyFriends();
        return;
      }
      return base.removeFriend(other);
    },
    onFriends(cb) {
      const offBase = base.onFriends((list) => {
        baseFriends = list;
        cb(merged(list));
      });
      // The crowd was switched on/off or a bot was removed: re-emit the merged list.
      const onSim = (): void => {
        base
          .listFriends()
          .then((list) => {
            baseFriends = list;
          })
          .catch(() => {})
          .finally(() => cb(merged(baseFriends)));
      };
      friendCbs.add(onSim);
      return () => {
        offBase();
        friendCbs.delete(onSim);
      };
    },

    publishLocation: (fix) => base.publishLocation(fix),
    onLocation(cb) {
      const offBase = base.onLocation(cb);
      locationCbs.add(cb);
      if (active) {
        for (const fix of lastFixes.values()) if (!store.removed.includes(fix.userId)) cb(fix);
      }
      return () => {
        offBase();
        locationCbs.delete(cb);
      };
    },

    async listConversations() {
      const list = await base.listConversations();
      if (!active) return list;
      return [...list, ...store.convs.map(withLast)].sort(
        (x, y) => (y.lastMessage?.sentAt ?? y.createdAt) - (x.lastMessage?.sentAt ?? x.createdAt),
      );
    },
    async openDm(other) {
      if (isBotId(other)) {
        if (!botById(other)) throw new NibiError('user_not_found');
        return withLast(ensureDm(other));
      }
      return base.openDm(other);
    },
    async createGroup(name, memberIds) {
      const bots = memberIds.filter(isBotId);
      if (bots.length > 0 && bots.length === memberIds.length) {
        // A group of only bots never leaves the phone.
        const conv: Conversation = {
          id: `${SIM_CONV_PREFIX}g-${uuid()}`,
          kind: 'group',
          name: name.trim(),
          memberIds: [me ?? 'me', ...bots],
          createdAt: Date.now(),
        };
        store.convs.push(conv);
        saveStore();
        return { ...conv };
      }
      // Demo limitation: bots live only on this phone and cannot be members of a
      // server-side group, so a mixed group is created with the real people only.
      return base.createGroup(
        name,
        memberIds.filter((id) => !isBotId(id)),
      );
    },
    async listMessages(convId, opts) {
      if (!isSimConv(convId)) return base.listMessages(convId, opts);
      const before = opts?.before ?? Number.POSITIVE_INFINITY;
      return (store.msgs[convId] ?? []).filter((m) => m.sentAt < before).slice(-(opts?.limit ?? 60));
    },
    async sendMessage(draft: MessageDraft) {
      if (!isSimConv(draft.convId)) return base.sendMessage(draft);
      if (linkStatus === 'offline') throw new NibiError('offline');
      const conv = store.convs.find((c) => c.id === draft.convId);
      if (!conv) throw new NibiError('unknown', 'Conversation not found');
      // Same pacing as a real send, so the "sending" state is visible in the demo.
      await new Promise((resolve) => setTimeout(resolve, linkStatus === 'weak' ? 900 : 120));
      const list = (store.msgs[conv.id] ??= []);
      const duplicate = list.find((m) => m.id === draft.id);
      if (duplicate) return duplicate;
      const message: Message = {
        id: draft.id,
        convId: draft.convId,
        senderId: me ?? 'me',
        body: draft.body,
        sentAt: Date.now(),
        status: 'sent',
      };
      list.push(message);
      saveStore();
      if (active) scheduleReply(conv, message);
      return message;
    },
    onMessage(cb) {
      const offBase = base.onMessage(cb);
      messageCbs.add(cb);
      return () => {
        offBase();
        messageCbs.delete(cb);
      };
    },
    uploadMedia: (blob, kind) => base.uploadMedia(blob, kind),

    async sendSignal(to, signal) {
      if (!isBotId(to)) return base.sendSignal(to, signal);
      // Bots let it ring about two seconds, then pick up, unless the caller hung up first.
      // They never join the LiveKit room; the call screen knows not to wait for them.
      if (signal.type === 'invite') {
        botCallsPending.add(signal.callId);
        later(BOT_ANSWER_MS, () => {
          if (!botCallsPending.delete(signal.callId)) return;
          for (const cb of signalCbs) cb(to, { type: 'accept', callId: signal.callId });
        });
      } else if (signal.type === 'hangup' || signal.type === 'decline') {
        botCallsPending.delete(signal.callId);
      }
    },
    onSignal(cb) {
      const offBase = base.onSignal(cb);
      signalCbs.add(cb);
      return () => {
        offBase();
        signalCbs.delete(cb);
      };
    },

    rtcToken: (room, opts) => base.rtcToken(room, opts),
  };
}
