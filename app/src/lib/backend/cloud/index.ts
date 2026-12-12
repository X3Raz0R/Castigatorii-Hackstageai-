/**
 * The cloud Backend: Supabase (profiles, friends, chat, media, durable last
 * location) + one MQTT connection (live locations, call signals, nudges) +
 * LiveKit tokens.
 *
 * Everything fails soft: a missing service turns into NibiError('offline' |
 * 'not_configured') on the call that needs it, never into a crash at start-up.
 * The backend is UI-agnostic — e.g. invisibility is decided by the location
 * feature, which simply does not call publishLocation.
 */
import { NibiError, identities } from '@shared/contracts';
import type { Backend, Friend, NibiEnv, Unsub, UserId } from '@shared/contracts';
import { mintRtcToken } from '@shared/rtc';
import { uuid } from '@/lib/ids';
import { readJson, safeLocalStorage, writeJson } from '@/lib/storage';
import { createChat } from './chat';
import { createFriends } from './friends';
import { createIdentity } from './identity';
import { createLinkWatch } from './link';
import { createLocations } from './locations';
import { createMedia } from './media';
import { createMeter } from './meter';
import { watchResourceBytes } from './resources';
import { setUsageSink } from '@/lib/usageSink';
import { createRealtime } from './mqtt';
import type { MqttFactory } from './mqtt';
import { realMqtt } from './mqttClient';
import { createSupabase } from './supabase';
import type { CloudCtx } from './supabase';
import { DEFAULT_MQTT_URL, cleanNs } from './topics';

const DEVICE_KEY = 'nibi:cloud:device';
const FRIEND_IDS_KEY = 'nibi:cloud:friendIds:';
/** connect() waits this long for the friend list; after that it carries on in the background. */
const FIRST_LIST_MS = 3_000;
/** Reconnect recovery (friends refetch, chat catch-up) runs at most this often. */
const RECOVER_EVERY_MS = 60_000;

function deviceTag(): string {
  const kv = safeLocalStorage();
  let tag = kv.getItem(DEVICE_KEY);
  if (!tag) {
    tag = uuid().replace(/-/g, '').slice(0, 8);
    try {
      kv.setItem(DEVICE_KEY, tag);
    } catch {
      // a new tag per launch only means a new broker session
    }
  }
  return tag;
}

function acceptedIds(list: Friend[]): UserId[] {
  return list.filter((f) => f.status === 'accepted').map((f) => f.profile.id);
}

export interface CloudOptions {
  /** Tests inject a fake broker. */
  mqtt?: MqttFactory;
}

export function createCloudBackend(env: NibiEnv, options: CloudOptions = {}): Backend {
  const ns = cleanNs(env.VITE_NIBI_NS);
  const kv = safeLocalStorage();
  const meter = createMeter(kv);
  const link = createLinkWatch();
  const sb = createSupabase(env, meter, link);
  // Media, images and map tiles do not pass through our counters; they report here.
  setUsageSink((up, down) => meter.count(up, down));
  watchResourceBytes(env.VITE_SUPABASE_URL ?? '', (down) => meter.count(0, down));
  const rt = createRealtime({
    url: env.VITE_MQTT_URL || DEFAULT_MQTT_URL,
    ns,
    username: env.VITE_MQTT_USERNAME,
    password: env.VITE_MQTT_PASSWORD,
    factory: options.mqtt ?? realMqtt,
    link,
    count: (up, down) => meter.count(up, down),
    deviceTag: deviceTag(),
    storage: kv,
  });

  let me: UserId | null = null;
  /** Bumped on every connect so a slow earlier connect cannot apply its results. */
  let session = 0;

  const ctx: CloudCtx = {
    env,
    sb,
    rt,
    link,
    meter,
    me: () => me,
    requireMe() {
      if (!me) throw new NibiError('unknown', 'Not signed in');
      return me;
    },
    requireOnline() {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new NibiError('offline');
    },
  };

  const friends = createFriends(ctx, kv);
  const chat = createChat(ctx);
  const locations = createLocations(ctx);
  const media = createMedia(ctx, ns);
  const identity = createIdentity(ctx, {
    onProfileCreated() {
      // The app signs in and calls connect() right after; nothing to do yet.
    },
    onProfileChanged() {
      // Friends cache my photo by its rev: tell them to refetch.
      rt.nudge(friends.knownIds(), { k: 'friends' });
    },
  });

  // When MQTT is down, one tiny HEAD request tells "broker blocked" from "no network".
  link.setProbe(() => {
    void sb.from('profiles').select('id', { head: true }).limit(1).then(() => {});
  });

  function applyFriends(list: Friend[]): void {
    const ids = acceptedIds(list);
    locations.setFriends(ids);
    rt.setFriends(ids);
    if (me) writeJson(FRIEND_IDS_KEY + me, ids, kv);
  }

  friends.onChange(applyFriends);
  rt.onLocation((fix) => locations.ingest(fix));
  rt.onNudge((_from, nudge) => {
    if (nudge.k === 'friends') friends.refreshSoon();
    else chat.onNudge(nudge);
  });
  let connects = 0;
  let recoveredAt = 0;
  let recoverTimer: ReturnType<typeof setTimeout> | null = null;
  function recover(): void {
    recoverTimer = null;
    recoveredAt = Date.now();
    friends.refreshSoon();
    chat.catchUp();
  }
  rt.onConnect(() => {
    connects += 1;
    // The first connection is covered by connect(); later ones are recoveries.
    if (connects === 1) return;
    // A flapping link reconnects every few seconds: refetch at most once a
    // minute, with one trailing run so the last reconnect is still covered.
    const wait = recoveredAt + RECOVER_EVERY_MS - Date.now();
    if (wait <= 0) recover();
    else recoverTimer ??= setTimeout(recover, wait);
  });

  // In the background, Supabase Realtime's 25 s heartbeats would wake the radio
  // on their own schedule. MQTT nudges cover missed rows meanwhile, and the
  // channels rejoin (with a catch-up) when the app is back on screen.
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (!me) return;
      if (document.visibilityState === 'hidden') {
        friends.pause();
        chat.pause();
      } else {
        friends.resume();
        chat.resume();
      }
    });
  }

  function stopAll(forget: boolean): void {
    // Signing out: the durable row would otherwise keep showing my last position to friends.
    if (forget && me) void sb.from('locations').delete().eq('user_id', me).then(() => {});
    friends.stop();
    chat.stop();
    locations.reset();
    identity.reset();
    rt.stop({ forget });
    connects = 0;
    recoveredAt = 0;
    if (recoverTimer) clearTimeout(recoverTimer);
    recoverTimer = null;
  }

  const backend: Backend = {
    kind: 'cloud',

    async connect(next) {
      if (next === me) {
        if (me) rt.wake();
        return;
      }
      const run = ++session;
      if (me) stopAll(next === null);
      me = next;
      if (!next) return;

      // Last known friends first, so locations flow even on an offline cold start.
      const cached = readJson<UserId[]>(FRIEND_IDS_KEY + next, [], kv);
      if (Array.isArray(cached) && cached.length > 0) {
        locations.setFriends(cached);
        rt.setFriends(cached);
      }
      friends.start(next);
      chat.start(next);
      rt.start(next);

      const first = friends.list().catch((err: unknown) => {
        console.warn('[nibi/cloud] friend list unavailable at connect', err);
        return null;
      });
      const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), FIRST_LIST_MS));
      const list = await Promise.race([first, timeout]);
      // onChange already applied a changed list; this covers an unchanged one after a restart.
      if (list && run === session) applyFriends(list);
    },

    onStatus: (cb) => link.onStatus(cb),
    usage: () => meter.usage(),

    // identity
    redeemTicket: (code) => identity.redeemTicket(code),
    createProfile: (input) => identity.createProfile(input),
    updateProfile: (patch) => identity.updateProfile(patch),
    getProfile: (id) => identity.getProfile(id),
    matchContacts: (hashes) => identity.matchContacts(hashes),

    // friends
    listFriends: () => friends.list(),
    requestFriend: (other, via) => friends.request(other, via),
    respondFriend: (other, accept) => friends.respond(other, accept),
    removeFriend: (other) => friends.remove(other),
    onFriends: (cb): Unsub => friends.onChange(cb),

    // location
    publishLocation: (fix) => locations.publish(fix),
    onLocation: (cb) => locations.onLocation(cb),

    // chat
    listConversations: () => chat.listConversations(),
    openDm: (other) => chat.openDm(other),
    createGroup: (name, ids) => chat.createGroup(name, ids),
    listMessages: (convId, opts) => chat.listMessages(convId, opts),
    sendMessage: (draft) => chat.sendMessage(draft),
    onMessage: (cb) => chat.onMessage(cb),
    uploadMedia: (blob, kind) => media.upload(blob, kind),

    // call signalling
    sendSignal: (to, signal) => rt.sendSignal(to, signal),
    onSignal: (cb) => rt.onSignal(cb),

    // realtime media: DEMO SHORTCUT, signed in the client (see shared/rtc.ts).
    async rtcToken(room, opts) {
      const who = opts.identity ?? (me ? identities.user(me) : `guest:${deviceTag()}`);
      const name = opts.name ?? (await identity.myName());
      return mintRtcToken(env, {
        room,
        identity: who,
        ...(name ? { name } : {}),
        canPublish: opts.canPublish,
      });
    },
  };

  return backend;
}
