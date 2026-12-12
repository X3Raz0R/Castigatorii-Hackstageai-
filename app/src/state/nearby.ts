/**
 * Which portal I am standing at; a photo can only be thrown at that one. Two
 * proofs: its code scanned a short while ago, or a GPS fix within reach of it.
 * A phone that scans also measures the portal for everybody else (an "anchor"),
 * because the map's position is only a plan.
 */
import { useEffect, useState } from 'react';
import { Geolocation } from '@capacitor/geolocation';
import type { PortalAnchor } from '@shared/v2';
import { DEMO_GATE_ID } from '@shared/v2';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { gates } from '@/data';
import { haversine } from '@/lib/geo';
import { startLocation, useMyLocation } from '@/lib/location';
import { onRelay, sendRelay, useRelay } from '@/lib/relay';
import { persisted } from '@/lib/storage';

export interface NearbyPortal {
  gateId: string;
  /** `qr`: scanned on the portal a short while ago. `gps`: my fix is within reach of it. */
  via: 'qr' | 'gps';
}

interface Fix {
  lng: number;
  lat: number;
  accuracy: number;
  at: number;
}

interface NearbyState {
  /** Last portal code scanned. */
  scan: { gateId: string; at: number } | null;
  anchors: Record<string, PortalAnchor>;
}

export const SCAN_MS = 30 * 60_000;
/** Nobody walks from one portal to the next faster than this, whatever the GPS says. */
const SURE_MS = 5 * 60_000;
const REACH_M = 60;
const MAX_SLACK_M = 40;
/** A fix from before this says nothing about now. */
const FIX_MS = 5 * 60_000;
const ANCHOR_ACCURACY_M = 50;
/** Right after scanning I am still in front of the portal; later I may have walked away. */
const ANCHOR_MS = 60_000;

const useNearby = create<NearbyState>()(
  persist((): NearbyState => ({ scan: null, anchors: {} }), persisted<NearbyState, NearbyState>('nibi2:nearby', (s) => s)),
);

interface Place {
  gateId: string;
  lng: number;
  lat: number;
  /** Where a phone found it, not where the map plans it. */
  measured?: boolean;
}

/** Measured position where there is one, the map's otherwise. */
export function portalPlaces(anchors: Record<string, PortalAnchor>): Place[] {
  return gates.map((g) => {
    const a = anchors[g.id];
    return a ? { gateId: g.id, lng: a.lng, lat: a.lat, measured: true } : { gateId: g.id, lng: g.position[0], lat: g.position[1] };
  });
}

/** The rule itself, without the app around it. */
export function pickPortal(scan: NearbyState['scan'], fix: Fix | null, places: Place[], now: number): NearbyPortal | null {
  const scanned = scan && now - scan.at >= 0 && now - scan.at < SCAN_MS ? scan.gateId : null;
  if (scanned && scan && now - scan.at < SURE_MS) return { gateId: scanned, via: 'qr' };
  let near: { gateId: string; m: number } | null = null;
  if (fix && now - fix.at < FIX_MS) {
    const reach = REACH_M + Math.min(fix.accuracy, MAX_SLACK_M);
    for (const p of places) {
      const m = haversine([fix.lng, fix.lat], [p.lng, p.lat]);
      if (m > reach) continue;
      // Within reach of the one I scanned: the code outweighs a few metres of GPS.
      if (p.gateId === scanned) return { gateId: scanned, via: 'qr' };
      if (!near || m < near.m) near = { gateId: p.gateId, m };
    }
  }
  // A measured portal close by says nothing about one that was only scanned: both may be in this room.
  const measured = (id: string): boolean => !!places.find((p) => p.gateId === id)?.measured;
  if (scanned && near && measured(near.gateId) && !measured(scanned)) return { gateId: scanned, via: 'qr' };
  // Standing at another portal since the scan.
  if (near) return { gateId: near.gateId, via: 'gps' };
  return scanned ? { gateId: scanned, via: 'qr' } : null;
}

/** The same answer outside React. */
export function nearbyPortal(): NearbyPortal | null {
  const { scan, anchors } = useNearby.getState();
  const all = portalPlaces(anchors);
  const live = useRelay.getState().portals;
  // A closed portal next to me is no place to throw a photo while others are open.
  const open = all.filter((p) => live.includes(p.gateId));
  return pickPortal(scan, useMyLocation.getState().fix, open.length ? open : all, Date.now());
}

/** Null when no portal is within reach. */
export function useNearbyPortal(): NearbyPortal | null {
  const [near, setNear] = useState(nearbyPortal);
  useEffect(() => {
    const check = (): void =>
      setNear((before) => {
        const next = nearbyPortal();
        return before?.gateId === next?.gateId && before?.via === next?.via ? before : next;
      });
    check();
    const offs = [useNearby.subscribe(check), useMyLocation.subscribe(check), useRelay.subscribe(check)];
    const tick = setInterval(check, 15_000); // a scan grows old by itself
    return () => {
      offs.forEach((off) => off());
      clearInterval(tick);
    };
  }, []);
  return near;
}

/** Where to send someone who is at no portal: an open one, the nearest when I know where I am, else the last one scanned. */
export function nearestPortalId(): string {
  const { scan, anchors } = useNearby.getState();
  const { fix } = useMyLocation.getState();
  const all = portalPlaces(anchors);
  const live = useRelay.getState().portals;
  const open = all.filter((p) => live.includes(p.gateId));
  const places = open.length ? open : all;
  if (!fix) return (places.find((p) => p.gateId === scan?.gateId) ?? places.find((p) => p.gateId === DEMO_GATE_ID) ?? places[0]).gateId;
  const from = (p: Place): number => haversine([fix.lng, fix.lat], [p.lng, p.lat]);
  return places.reduce((a, b) => (from(b) < from(a) ? b : a)).gateId;
}

// ── measuring ──

/** Scanned, and not yet measured for the others. */
let unmeasured: { gateId: string; at: number } | null = null;

function measure(): void {
  if (!unmeasured) return;
  if (Date.now() - unmeasured.at > ANCHOR_MS) {
    unmeasured = null;
    return;
  }
  const { fix } = useMyLocation.getState();
  if (!fix || fix.accuracy > ANCHOR_ACCURACY_M || fix.at < unmeasured.at - 20_000) return;
  const { lng, lat, accuracy } = fix;
  if (sendRelay({ t: 'portal.anchor', gateId: unmeasured.gateId, lng, lat, accuracy })) unmeasured = null;
}

/** Call when a portal's code was scanned: proof of standing in front of it. */
export function markPortalScanned(gateId: string): void {
  const at = Date.now();
  useNearby.setState({ scan: { gateId, at } });
  unmeasured = { gateId, at };
  measure();
  // Only when it was allowed before: a scan is no moment for a system question.
  void Geolocation.checkPermissions()
    .then((p) => {
      if (p.location === 'granted') return startLocation();
    })
    .catch(() => {});
}

useMyLocation.subscribe(measure);

onRelay((msg) => {
  if (msg.t === 'portal.anchor') {
    useNearby.setState((s) => ({ anchors: { ...s.anchors, [msg.anchor.gateId]: msg.anchor } }));
  } else if (msg.t === 'welcome') {
    if (msg.anchors) useNearby.setState({ anchors: Object.fromEntries(msg.anchors.map((a) => [a.gateId, a])) });
    measure();
  }
});
