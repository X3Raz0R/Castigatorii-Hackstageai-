import { QR_GATE_PREFIX, QR_TICKET_PREFIX, QR_USER_PREFIX, TICKET_CODE_PATTERN } from '@shared/contracts';
import { normaliseUserId } from '@/lib/ids';

export type QrKind = 'user' | 'ticket' | 'gate';

export interface ParsedQr {
  kind: QrKind;
  /** Canonical user id ("NIBI-7K3F"), upper-case ticket code, or gate id. */
  value: string;
}

const GATE_ID = /^[a-z0-9][a-z0-9-]*$/i;
/** Zero-width characters and BOMs some QR generators and clipboards add. */
const INVISIBLE = /[​-‍﻿]/g;

function after(text: string, prefix: string): string | null {
  return text.toLowerCase().startsWith(prefix) ? text.slice(prefix.length).trim() : null;
}

/**
 * Classifies a scanned (or pasted) payload using the `nibi://` prefixes from the contracts.
 * A bare ticket code or a bare "NIBI-XXXX" is accepted too, because printed tickets and
 * people reading ids out loud do not carry the prefix. Returns null for anything else.
 *
 * A ticket payload is returned even when its code is malformed, so the caller can say
 * "this ticket is not valid" instead of "this is not a Nibi code"; check with `isTicketCode`.
 */
export function parseQr(payload: string): ParsedQr | null {
  const text = payload.replace(INVISIBLE, '').trim();
  if (text === '') return null;

  const user = after(text, QR_USER_PREFIX);
  if (user !== null) {
    const id = normaliseUserId(user);
    return id ? { kind: 'user', value: id } : null;
  }

  const ticket = after(text, QR_TICKET_PREFIX);
  if (ticket !== null) {
    const code = ticket.toUpperCase();
    return code ? { kind: 'ticket', value: code } : null;
  }

  const gate = after(text, QR_GATE_PREFIX);
  if (gate !== null) return GATE_ID.test(gate) ? { kind: 'gate', value: gate } : null;

  const upper = text.toUpperCase();
  if (TICKET_CODE_PATTERN.test(upper)) return { kind: 'ticket', value: upper };
  // Bare ids must carry the NIBI prefix: any four letters would otherwise look like one.
  if (/^NIBI[\s-]?[A-Z0-9]{4}$/.test(upper)) {
    const id = normaliseUserId(upper);
    if (id) return { kind: 'user', value: id };
  }
  return null;
}

export function isTicketCode(code: string): boolean {
  return TICKET_CODE_PATTERN.test(code);
}

export function userQrPayload(id: string): string {
  return QR_USER_PREFIX + id;
}

export function ticketQrPayload(code: string): string {
  return QR_TICKET_PREFIX + code;
}
