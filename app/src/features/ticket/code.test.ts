import { describe, expect, it } from 'vitest';
import { TICKET_CODE_PATTERN } from '@shared/contracts';
import { TICKET_MAX_LENGTH, demoTicketCode, formatDateRange, formatTicketInput } from './code';

describe('formatTicketInput', () => {
  it('upper-cases and keeps a typed code', () => {
    expect(formatTicketInput('bp26-ga-8f3k2m')).toBe('BP26-GA-8F3K2M');
  });

  it('strips the QR prefix from a pasted payload', () => {
    expect(formatTicketInput(' nibi://t/BP26-VIP-AB12CD ')).toBe('BP26-VIP-AB12CD');
  });

  it('turns spaces, dots and underscores into single dashes', () => {
    expect(formatTicketInput('bp26 ga 8f3k2m')).toBe('BP26-GA-8F3K2M');
    expect(formatTicketInput('BP26__GA..8F3K2M')).toBe('BP26-GA-8F3K2M');
    expect(formatTicketInput('BP26 - GA - 8F3K2M')).toBe('BP26-GA-8F3K2M');
  });

  it('drops anything that cannot be part of a code', () => {
    expect(formatTicketInput('BP26/GA#8F3K2M!')).toBe('BP26GA8F3K2M');
    expect(formatTicketInput('-BP26')).toBe('BP26');
  });

  it('never grows past the longest valid code', () => {
    const out = formatTicketInput('BP26-BACKSTAGE-ABCDEF-EXTRA-STUFF');
    expect(out).toBe('BP26-BACKSTAGE-ABCDEF');
    expect(out.length).toBe(TICKET_MAX_LENGTH);
  });

  it('keeps a trailing dash while typing', () => {
    expect(formatTicketInput('BP26-')).toBe('BP26-');
  });
});

describe('demoTicketCode', () => {
  it('always matches the ticket pattern', () => {
    for (const tier of ['GA', 'VIP', 'BACKSTAGE'] as const) {
      for (let i = 0; i < 50; i++) expect(demoTicketCode(tier)).toMatch(TICKET_CODE_PATTERN);
    }
  });

  it('stays in range at the edges of the random source', () => {
    expect(demoTicketCode('GA', () => 0)).toBe('BP26-GA-222222');
    expect(demoTicketCode('GA', () => 0.999999)).toBe('BP26-GA-ZZZZZZ');
    expect(demoTicketCode('GA', () => 1)).toMatch(TICKET_CODE_PATTERN);
  });
});

describe('formatDateRange', () => {
  it('collapses a range inside one month', () => {
    expect(formatDateRange('2027-07-07', '2027-07-11', 'en')).toBe('7–11 Jul 2027');
  });

  it('spells out both months otherwise', () => {
    expect(formatDateRange('2027-06-30', '2027-07-02', 'en')).toBe('30 Jun – 2 Jul 2027');
  });

  it('falls back to the raw strings for bad input', () => {
    expect(formatDateRange('soon', 'later', 'en')).toBe('soon – later');
  });
});
