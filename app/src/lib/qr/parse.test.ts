import { describe, expect, it } from 'vitest';
import { isTicketCode, parseQr, ticketQrPayload, userQrPayload } from './parse';

describe('parseQr', () => {
  it('reads a friend QR', () => {
    expect(parseQr('nibi://u/NIBI-7K3F')).toEqual({ kind: 'user', value: 'NIBI-7K3F' });
  });

  it('normalises case and whitespace in a friend QR', () => {
    expect(parseQr('  NIBI://U/nibi-7k3f \n')).toEqual({ kind: 'user', value: 'NIBI-7K3F' });
  });

  it('rejects a friend QR with characters outside the id alphabet', () => {
    expect(parseQr('nibi://u/NIBI-7O3F')).toBeNull(); // O is not in the alphabet
    expect(parseQr('nibi://u/NIBI-7K3')).toBeNull();
    expect(parseQr('nibi://u/')).toBeNull();
  });

  it('reads a ticket QR and upper-cases the code', () => {
    expect(parseQr('nibi://t/bp26-ga-8f3k2m')).toEqual({ kind: 'ticket', value: 'BP26-GA-8F3K2M' });
    expect(parseQr('nibi://t/BP26-BACKSTAGE-AB12CD')).toEqual({ kind: 'ticket', value: 'BP26-BACKSTAGE-AB12CD' });
  });

  it('keeps a malformed ticket as a ticket so the UI can explain it', () => {
    const parsed = parseQr('nibi://t/HELLO');
    expect(parsed).toEqual({ kind: 'ticket', value: 'HELLO' });
    expect(isTicketCode(parsed!.value)).toBe(false);
    expect(parseQr('nibi://t/')).toBeNull();
  });

  it('reads a gate QR and keeps the id as written', () => {
    expect(parseQr('nibi://g/gate-custom')).toEqual({ kind: 'gate', value: 'gate-custom' });
    expect(parseQr('nibi://g/gate custom')).toBeNull();
    expect(parseQr('nibi://g/')).toBeNull();
  });

  it('accepts a bare ticket code and a bare id with the NIBI prefix', () => {
    expect(parseQr('bp26-vip-000aaa')).toEqual({ kind: 'ticket', value: 'BP26-VIP-000AAA' });
    expect(parseQr('NIBI-7K3F')).toEqual({ kind: 'user', value: 'NIBI-7K3F' });
    expect(parseQr('nibi 7k3f')).toEqual({ kind: 'user', value: 'NIBI-7K3F' });
  });

  it('ignores everything that is not ours', () => {
    expect(parseQr('')).toBeNull();
    expect(parseQr('https://example.com/t/BP26-GA-8F3K2M')).toBeNull();
    expect(parseQr('7K3F')).toBeNull();
    expect(parseQr('WIFI:S:festival;T:WPA;P:secret;;')).toBeNull();
  });

  it('strips zero-width characters', () => {
    expect(parseQr('﻿nibi://u/NIBI-7K3F​')).toEqual({ kind: 'user', value: 'NIBI-7K3F' });
  });

  it('round-trips the payload builders', () => {
    expect(parseQr(userQrPayload('NIBI-7K3F'))).toEqual({ kind: 'user', value: 'NIBI-7K3F' });
    expect(parseQr(ticketQrPayload('BP26-GA-8F3K2M'))).toEqual({ kind: 'ticket', value: 'BP26-GA-8F3K2M' });
  });
});

describe('isTicketCode', () => {
  it('matches the three tiers only', () => {
    expect(isTicketCode('BP26-GA-8F3K2M')).toBe(true);
    expect(isTicketCode('BP26-VIP-8F3K2M')).toBe(true);
    expect(isTicketCode('BP26-BACKSTAGE-8F3K2M')).toBe(true);
    expect(isTicketCode('BP26-CREW-8F3K2M')).toBe(false);
    expect(isTicketCode('BP26-GA-8F3K2')).toBe(false);
    expect(isTicketCode('bp26-ga-8f3k2m')).toBe(false);
  });
});
