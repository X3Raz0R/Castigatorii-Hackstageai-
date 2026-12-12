/**
 * Locations: live over MQTT (16-byte payload, retained), with a Supabase row
 * as the durable fallback, read once per friend when they first appear in the
 * list. The row is an HTTPS JSON request (~1.5 KB), so it is written only when
 * the broker is unreachable (at most once a minute) and otherwise as a rare
 * refresh (at most every 10 min) so a cold start still finds something.
 */
import type { LocationFix, Unsub, UserId } from '@shared/contracts';
import { locationFromRow, locationToRow } from './rows';
import type { LocationRow } from './rows';
import type { CloudCtx } from './supabase';

export interface Locations {
  /** Fire-and-forget: MQTT now (or on reconnect), Supabase at most once a minute. */
  publish(fix: LocationFix): void;
  /** A friend's fix from MQTT or from the fallback table; older and duplicate fixes are dropped. */
  ingest(fix: LocationFix): void;
  /** Replays the last known fix of every accepted friend to the new subscriber. */
  onLocation(cb: (fix: LocationFix) => void): Unsub;
  /** Accepted friends. Newcomers get their last-known row read from Supabase. */
  setFriends(ids: UserId[]): void;
  reset(): void;
}

/** Row writes while MQTT is down: the row is then the only way the fix gets out. */
export const DURABLE_EVERY_MS = 60_000;
/** Row refresh while MQTT is up: the retained topic already carries the position. */
export const DURABLE_REFRESH_MS = 10 * 60_000;

export function createLocations(ctx: CloudCtx, now: () => number = Date.now): Locations {
  const cbs = new Set<(fix: LocationFix) => void>();
  const last = new Map<UserId, LocationFix>();
  let friends = new Set<UserId>();
  let durableAt = 0;

  function ingest(fix: LocationFix): void {
    if (!friends.has(fix.userId)) return;
    const known = last.get(fix.userId);
    // The retained packet is redelivered on every (re)subscribe.
    if (known && known.ts >= fix.ts) return;
    last.set(fix.userId, fix);
    for (const cb of cbs) cb(fix);
  }

  async function readLastKnown(ids: UserId[]): Promise<void> {
    if (ids.length === 0) return;
    const { data, error } = await ctx.sb.from('locations').select('*').in('user_id', ids);
    if (error || !data) return; // MQTT retained messages still deliver the live position
    for (const row of data as LocationRow[]) {
      const fix = locationFromRow(row);
      if (fix) ingest(fix);
    }
  }

  function saveDurable(fix: LocationFix): void {
    const t = now();
    const every = ctx.rt.connected() ? DURABLE_REFRESH_MS : DURABLE_EVERY_MS;
    if (t - durableAt < every) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    durableAt = t;
    void ctx.sb
      .from('locations')
      .upsert(locationToRow(fix), { onConflict: 'user_id' })
      .then(({ error }) => {
        // Failed: allow another attempt in 15 s instead of a full minute.
        if (error) durableAt = t - DURABLE_EVERY_MS + 15_000;
      });
  }

  return {
    publish(fix) {
      const me = ctx.me();
      if (!me) return;
      const mine = fix.userId === me ? fix : { ...fix, userId: me };
      ctx.rt.publishLocation(mine);
      saveDurable(mine);
    },

    ingest,

    onLocation(cb) {
      cbs.add(cb);
      for (const fix of last.values()) cb(fix);
      return () => {
        cbs.delete(cb);
      };
    },

    setFriends(ids) {
      const next = new Set(ids);
      const added = ids.filter((id) => !friends.has(id));
      friends = next;
      for (const id of [...last.keys()]) if (!next.has(id)) last.delete(id);
      void readLastKnown(added).catch(() => {});
    },

    reset() {
      friends = new Set();
      last.clear();
      durableAt = 0;
    },
  };
}
