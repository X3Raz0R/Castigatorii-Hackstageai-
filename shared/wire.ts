/**
 * Binary wire format for location fixes — the "works on one bar of signal" part.
 *
 * A fix is 16 bytes. The sender's id is in the MQTT topic, not the payload.
 *
 *   offset  size  field
 *   0       4     latitude   int32  BE, degrees × 1e7
 *   4       4     longitude  int32  BE, degrees × 1e7
 *   8       4     timestamp  uint32 BE, unix seconds
 *   12      1     accuracy   uint8, metres, 255 = 255 m or worse
 *   13      1     heading    uint8, degrees × 256/360; ignored unless flag bit 0
 *   14      1     flags      bit0 has heading, bit1 background ping, bit2 has battery
 *   15      1     battery    uint8, 0–100; ignored unless flag bit 2
 */
import type { LocationFix, UserId } from './contracts';

export const LOCATION_PACKET_BYTES = 16;

const FLAG_HEADING = 1;
const FLAG_BACKGROUND = 2;
const FLAG_BATTERY = 4;

export function encodeLocation(fix: LocationFix): Uint8Array {
  const buf = new ArrayBuffer(LOCATION_PACKET_BYTES);
  const view = new DataView(buf);
  view.setInt32(0, Math.round(fix.lat * 1e7));
  view.setInt32(4, Math.round(fix.lng * 1e7));
  view.setUint32(8, Math.floor(fix.ts / 1000));
  view.setUint8(12, Math.max(0, Math.min(255, Math.round(fix.acc))));
  let flags = 0;
  if (fix.heading !== undefined && Number.isFinite(fix.heading)) {
    flags |= FLAG_HEADING;
    const wrapped = ((fix.heading % 360) + 360) % 360;
    view.setUint8(13, Math.round((wrapped * 256) / 360) & 0xff);
  }
  if (fix.background) flags |= FLAG_BACKGROUND;
  if (fix.battery !== undefined && Number.isFinite(fix.battery)) {
    flags |= FLAG_BATTERY;
    view.setUint8(15, Math.max(0, Math.min(100, Math.round(fix.battery))));
  }
  view.setUint8(14, flags);
  return new Uint8Array(buf);
}

/** Returns null for anything that is not a well-formed packet. */
export function decodeLocation(userId: UserId, bytes: Uint8Array): LocationFix | null {
  if (bytes.byteLength !== LOCATION_PACKET_BYTES) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const lat = view.getInt32(0) / 1e7;
  const lng = view.getInt32(4) / 1e7;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const flags = view.getUint8(14);
  const fix: LocationFix = {
    userId,
    lat,
    lng,
    ts: view.getUint32(8) * 1000,
    acc: view.getUint8(12),
  };
  if (flags & FLAG_HEADING) fix.heading = (view.getUint8(13) * 360) / 256;
  if (flags & FLAG_BACKGROUND) fix.background = true;
  if (flags & FLAG_BATTERY) fix.battery = view.getUint8(15);
  return fix;
}
