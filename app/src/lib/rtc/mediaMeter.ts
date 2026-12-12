/**
 * Counts LiveKit media (calls, stage cameras, portals) towards "data used":
 * RTP payload bytes from the WebRTC stats of every local and remote track,
 * sampled every few seconds while a room is open.
 */
import type { Room } from 'livekit-client';
import { createDeltaCounter, reportUsage } from '@/lib/usageSink';

const SAMPLE_MS = 5_000;

interface RtpStats {
  type: string;
  id: string;
  bytesSent?: number;
  bytesReceived?: number;
}

async function collect(room: Room): Promise<{ sent: Map<string, number>; received: Map<string, number> }> {
  const sent = new Map<string, number>();
  const received = new Map<string, number>();
  const reports: Promise<RTCStatsReport | undefined>[] = [];
  for (const pub of room.localParticipant.trackPublications.values()) {
    if (pub.track) reports.push(pub.track.getRTCStatsReport().catch(() => undefined));
  }
  for (const participant of room.remoteParticipants.values()) {
    for (const pub of participant.trackPublications.values()) {
      if (pub.track) reports.push(pub.track.getRTCStatsReport().catch(() => undefined));
    }
  }
  for (const report of await Promise.all(reports)) {
    report?.forEach((entry: RtpStats) => {
      if (entry.type === 'outbound-rtp' && typeof entry.bytesSent === 'number') sent.set(entry.id, entry.bytesSent);
      if (entry.type === 'inbound-rtp' && typeof entry.bytesReceived === 'number') {
        received.set(entry.id, entry.bytesReceived);
      }
    });
  }
  return { sent, received };
}

/** Starts sampling `room`; the returned function stops it (and takes one last sample). */
export function meterRoom(room: Room): () => void {
  const up = createDeltaCounter();
  const down = createDeltaCounter();
  let busy = false;
  const sample = (): void => {
    if (busy) return;
    busy = true;
    collect(room)
      .then(({ sent, received }) => reportUsage(up(sent), down(received)))
      .catch(() => undefined)
      .finally(() => {
        busy = false;
      });
  };
  const timer = setInterval(sample, SAMPLE_MS);
  return () => {
    clearInterval(timer);
    sample();
  };
}
