/**
 * One throw, from "the screen opened" to "it is on the portal".
 * The bytes travel first, in the background; the gesture only sends a few words.
 * A gesture made too early is kept and goes out as soon as it can.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Shot } from '@shared/v2';
import { connectRelay, onRelay, sendRelay, uploadMedia, useRelay } from '@/lib/relay';
import { useGuest } from '@/state/guest';
import { ensureUploaded } from '@/state/shots';
import { haptic } from '@/ui';

export type ThrowPhase =
  /** The photo is travelling to the portal's laptop. */
  | 'sending'
  /** Everything is there: throw. */
  | 'ready'
  /** It left the phone, the portal has not answered yet. */
  | 'thrown'
  | 'landed';

export type ThrowTrouble = 'noRelay' | 'noPortal' | 'upload' | 'lost' | null;

/** Wi-Fi hiccups shorter than this are nobody's business. */
const PATIENCE_MS = 2600;
/** A throw is repeated until the portal confirms it; the portal ignores repeats. */
const REPEAT_MS = 1100;
const LOST_MS = 11_000;
/** An upload that takes longer will not make it: the photo comes back into the hand. */
const UPLOAD_MS = 45_000;
/** A phone that changed Wi-Fi holds a socket that looks open and is dead. Silence this long means a new one. */
const SILENCE_MS = 2500;

async function bringToRelay(shot: Shot): Promise<void> {
  if (!shot.sampleSrc) return ensureUploaded(shot);
  // Demo photos live in the app's bundle; a portal needs their bytes like any other.
  const res = await fetch(shot.sampleSrc);
  await uploadMedia(shot.id, 'main', await res.blob());
}

export interface Throw {
  phase: ThrowPhase;
  trouble: ThrowTrouble;
  /** Gesture → pixels on the portal, in ms. */
  took: number | null;
  fire(speed: number): void;
}

export function useThrow(shot: Shot, gateId: string): Throw {
  const shotId = shot.id;
  const status = useRelay((s) => s.status);
  const hasPortal = useRelay((s) => s.portals.includes(gateId));
  const [armed, setArmed] = useState(false);
  const [uploadFailed, setUploadFailed] = useState(false);
  const [phase, setPhase] = useState<'holding' | 'thrown' | 'landed'>('holding');
  const [lost, setLost] = useState(false);
  const [waited, setWaited] = useState(false);
  const [took, setTook] = useState<number | null>(null);
  /** `sent`: when the portal could first have known about it. */
  const thrown = useRef<{ speed: number; at: number; sent: number | null } | null>(null);
  const heard = useRef(0);
  const armedRef = useRef(false);
  const firedAt = useRef<number | null>(null);
  const confirmed = useRef(false);

  const online = status === 'online';

  // Upload and arm, again after every reconnect: the relay may have changed.
  useEffect(() => {
    if (!online) {
      armedRef.current = false;
      setArmed(false);
      return;
    }
    let live = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const go = async (): Promise<void> => {
      try {
        await bringToRelay(shot);
        if (!live) return;
        const me = useGuest.getState().me;
        const named = shot.authorName || shot.authorId !== me.id ? shot : { ...shot, authorName: me.name };
        if (!sendRelay({ t: 'portal.arm', gateId, shot: named })) return;
        armedRef.current = true;
        setArmed(true);
        setUploadFailed(false);
        const t = thrown.current;
        if (t) {
          t.sent ??= performance.now();
          sendRelay({ t: 'portal.throw', gateId, shotId: shot.id, speed: t.speed });
        }
      } catch (err) {
        console.warn('[nibi] upload for the portal failed', err);
        if (!live) return;
        setUploadFailed(true);
        retry = setTimeout(() => void go(), 600);
      }
    };
    void go();
    return () => {
      live = false;
      clearTimeout(retry);
    };
  }, [shotId, online, gateId]);

  // Missing relay or portal becomes a message only when it lasts.
  const missing = !online || !hasPortal;
  useEffect(() => {
    setWaited(false);
    if (!missing) return;
    const timer = setTimeout(() => setWaited(true), PATIENCE_MS);
    return () => clearTimeout(timer);
  }, [missing]);

  const fire = useCallback(
    (strength: number) => {
      if (thrown.current) return;
      // Portal and relay know repeats by their number, so no two gestures may share one.
      const speed = strength * 0.99 + Math.random() * 0.01;
      const now = performance.now();
      thrown.current = { speed, at: now, sent: armedRef.current ? now : null };
      heard.current = now;
      sendRelay({ t: 'ping', at: Date.now() });
      firedAt.current = thrown.current.at;
      if (armedRef.current) sendRelay({ t: 'portal.throw', gateId, shotId, speed });
      haptic('heavy');
      setLost(false);
      setPhase('thrown');
    },
    [shotId, gateId],
  );

  useEffect(
    () =>
      onRelay((msg) => {
        heard.current = performance.now();
        if (msg.t !== 'portal.landed' || msg.shotId !== shotId || confirmed.current || !firedAt.current) return;
        // Even when this phone had given up: other photos may have been in line before it.
        confirmed.current = true;
        setTook(Math.round(performance.now() - firedAt.current));
        thrown.current = null;
        setLost(false);
        haptic('success');
        setPhase('landed');
      }),
    [shotId],
  );

  useEffect(() => {
    if (phase !== 'thrown') return;
    const repeat = setInterval(() => {
      const t = thrown.current;
      if (!t) return;
      const now = performance.now();
      const connected = useRelay.getState().status === 'online';
      // While the photo is still uploading the clock stands still: the gesture is kept.
      const since = t.sent ?? (connected ? now : t.at);
      if (now - since > LOST_MS || (t.sent === null && now - t.at > UPLOAD_MS)) {
        // Back into the hand: it never left the phone's album anyway.
        thrown.current = null;
        setLost(true);
        setPhase('holding');
        haptic('warning');
      } else if (armedRef.current && now - heard.current > SILENCE_MS) {
        // Not during an upload: a new connection would start it from zero.
        heard.current = now;
        connectRelay(); // arming again sends the throw again
      } else {
        sendRelay({ t: 'ping', at: Date.now() });
        if (armedRef.current) sendRelay({ t: 'portal.throw', gateId, shotId, speed: t.speed });
      }
    }, REPEAT_MS);
    return () => clearInterval(repeat);
  }, [phase, gateId, shotId]);

  const trouble: ThrowTrouble =
    phase === 'landed' ? null : waited && !online ? 'noRelay' : waited && !hasPortal ? 'noPortal' : uploadFailed ? 'upload' : lost ? 'lost' : null;

  return {
    phase: phase === 'holding' ? (armed && hasPortal ? 'ready' : 'sending') : phase,
    trouble,
    took,
    fire,
  };
}
