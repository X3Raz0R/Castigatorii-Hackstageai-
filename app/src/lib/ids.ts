import {
  QR_GATE_PREFIX,
  QR_TICKET_PREFIX,
  QR_USER_PREFIX,
  USER_ID_ALPHABET,
  USER_ID_LENGTH,
  USER_ID_PREFIX,
} from '@shared/contracts';
import type { UserId } from '@shared/contracts';

function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(out);
  } else {
    for (let i = 0; i < n; i++) out[i] = Math.floor(Math.random() * 256);
  }
  return out;
}

/** RFC 4122 v4. `crypto.randomUUID` needs a secure context, so there is a fallback for LAN dev. */
export function uuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const b = randomBytes(16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0'));
  return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex
    .slice(8, 10)
    .join('')}-${hex.slice(10).join('')}`;
}

/** A fresh public id such as "NIBI-7K3F". Uniqueness is the backend's job. */
export function makeUserId(): UserId {
  const bytes = randomBytes(USER_ID_LENGTH);
  let code = '';
  for (const b of bytes) code += USER_ID_ALPHABET[b % USER_ID_ALPHABET.length];
  return USER_ID_PREFIX + code;
}

/**
 * Accepts what people actually type or scan: "nibi-7k3f", "7K3F", "NIBI 7K3F",
 * "nibi://u/NIBI-7K3F". Returns the canonical id or null.
 */
export function normaliseUserId(input: string): UserId | null {
  let s = input.trim();
  if (s.toLowerCase().startsWith(QR_USER_PREFIX)) s = s.slice(QR_USER_PREFIX.length);
  s = s.toUpperCase().replace(/[\s_.]/g, '');
  if (s.startsWith('NIBI')) s = s.slice(4);
  s = s.replace(/-/g, '');
  if (s.length !== USER_ID_LENGTH) return null;
  for (const ch of s) if (!USER_ID_ALPHABET.includes(ch)) return null;
  return USER_ID_PREFIX + s;
}

export function isUserId(value: string): boolean {
  return normaliseUserId(value) === value;
}

export type NibiQr =
  | { kind: 'user'; id: UserId }
  | { kind: 'ticket'; code: string }
  | { kind: 'gate'; id: string };

/** Classifies a scanned QR payload; null when it is not one of ours. */
export function parseNibiQr(payload: string): NibiQr | null {
  const text = payload.trim();
  const lower = text.toLowerCase();
  if (lower.startsWith(QR_USER_PREFIX)) {
    const id = normaliseUserId(text);
    return id ? { kind: 'user', id } : null;
  }
  if (lower.startsWith(QR_TICKET_PREFIX)) {
    const code = text.slice(QR_TICKET_PREFIX.length).trim().toUpperCase();
    return code ? { kind: 'ticket', code } : null;
  }
  if (lower.startsWith(QR_GATE_PREFIX)) {
    const id = text.slice(QR_GATE_PREFIX.length).trim();
    return id ? { kind: 'gate', id } : null;
  }
  return null;
}
