import { QR_TICKET_PREFIX, USER_ID_ALPHABET } from '@shared/contracts';
import type { TicketTier } from '@shared/contracts';

export const TICKET_PLACEHOLDER = 'BP26-GA-8F3K2M';
/** Longest valid code: "BP26-BACKSTAGE-XXXXXX". */
export const TICKET_MAX_LENGTH = 21;

/**
 * Cleans a ticket code as it is typed or pasted: strips the QR prefix, upper-cases,
 * turns spaces/underscores/dots into dashes and drops everything else.
 */
export function formatTicketInput(raw: string): string {
  let s = raw.trim();
  if (s.toLowerCase().startsWith(QR_TICKET_PREFIX)) s = s.slice(QR_TICKET_PREFIX.length);
  return s
    .toUpperCase()
    .replace(/[\s_.–—]+/g, '-')
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-/, '')
    .slice(0, TICKET_MAX_LENGTH);
}

/**
 * A fresh, well-formed code for trying the app without a printed ticket.
 * Uses the read-aloud alphabet (no 0/O/1/I/L) so it can be typed on a second phone.
 */
export function demoTicketCode(tier: TicketTier = 'GA', random: () => number = Math.random): string {
  let tail = '';
  for (let i = 0; i < 6; i++) {
    tail += USER_ID_ALPHABET[Math.min(USER_ID_ALPHABET.length - 1, Math.floor(random() * USER_ID_ALPHABET.length))];
  }
  return `BP26-${tier}-${tail}`;
}

/** "7–11 Jul 2027" / "30 Jun – 2 Jul 2027" from two ISO dates, in the app language. */
export function formatDateRange(fromIso: string, toIso: string, lang: 'en' | 'ro'): string {
  const from = new Date(`${fromIso}T12:00:00`);
  const to = new Date(`${toIso}T12:00:00`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return `${fromIso} – ${toIso}`;
  const locale = lang === 'ro' ? 'ro-RO' : 'en-GB';
  const month = (d: Date): string => d.toLocaleDateString(locale, { month: 'short' }).replace('.', '');
  const sameMonth = from.getMonth() === to.getMonth() && from.getFullYear() === to.getFullYear();
  if (sameMonth) return `${from.getDate()}–${to.getDate()} ${month(to)} ${to.getFullYear()}`;
  return `${from.getDate()} ${month(from)} – ${to.getDate()} ${month(to)} ${to.getFullYear()}`;
}
