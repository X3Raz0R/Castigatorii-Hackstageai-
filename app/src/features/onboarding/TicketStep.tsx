import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleAlert, ScanLine, Ticket as TicketIcon, WifiOff } from 'lucide-react';
import type { Profile, Ticket } from '@shared/contracts';
import { TICKET_MAX_LENGTH, TICKET_PLACEHOLDER, demoTicketCode, formatTicketInput } from '@/features/ticket/code';
import { backend } from '@/lib/backend';
import { useDeepLink } from '@/lib/deepLinks';
import { useStrings } from '@/lib/i18n';
import { QrScanner, isTicketCode, parseQr } from '@/lib/qr';
import { useLink } from '@/state/link';
import { Button, TextField, haptic } from '@/ui';
import { errorCode, withTimeout } from './net';
import { strings } from './strings';

export interface TicketStepProps {
  /** A valid ticket nobody owns yet. */
  onTicket(ticket: Ticket): void;
  /** The ticket already has an owner: sign back in as them. */
  onRestored(ticket: Ticket, profile: Profile): void;
}

type TicketError = 'not_ticket' | 'friend_code' | 'gate_code' | 'invalid' | 'used' | 'offline' | 'unknown';

export function TicketStep({ onTicket, onRestored }: TicketStepProps) {
  const t = useStrings(strings).ticket;
  const link = useLink((s) => s.status);
  const [mode, setMode] = useState<'scan' | 'type'>('scan');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<TicketError | null>(null);
  /** The code to retry when the link returns. */
  const pending = useRef<string | null>(null);
  const running = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const redeem = useCallback(
    async (ticketCode: string) => {
      if (running.current) return;
      if (!isTicketCode(ticketCode)) {
        haptic('error');
        setError('invalid');
        return;
      }
      running.current = true;
      setBusy(true);
      setError(null);
      try {
        const ticket = await withTimeout(backend.redeemTicket(ticketCode));
        if (!alive.current) return;
        if (ticket.ownerId) {
          // Re-install or second phone: the ticket is the account.
          const owner = await withTimeout(backend.getProfile(ticket.ownerId));
          if (!alive.current) return;
          if (!owner) {
            setError('used');
            return;
          }
          pending.current = null;
          haptic('success');
          onRestored(ticket, owner);
          return;
        }
        pending.current = null;
        haptic('success');
        onTicket(ticket);
      } catch (err) {
        if (!alive.current) return;
        const kind = errorCode(err);
        haptic('error');
        if (kind === 'offline') {
          pending.current = ticketCode;
          setError('offline');
        } else {
          pending.current = null;
          setError(kind === 'ticket_invalid' ? 'invalid' : kind === 'ticket_used' ? 'used' : 'unknown');
        }
      } finally {
        running.current = false;
        if (alive.current) setBusy(false);
      }
    },
    [onTicket, onRestored],
  );

  // A nibi://t/… link opened the app (system camera scan): redeem that ticket.
  useEffect(() => {
    const take = (): void => {
      const linked = useDeepLink.getState().takeTicket();
      if (!linked) return;
      setMode('type');
      setCode(formatTicketInput(linked));
      void redeem(linked);
    };
    take();
    return useDeepLink.subscribe((s) => {
      if (s.ticket) take();
    });
  }, [redeem]);

  // The moment signal returns, finish what the user already did. Only on the
  // offline → online edge: a call that timed out while "online" must not loop.
  const lastLink = useRef(link);
  useEffect(() => {
    const cameBack = lastLink.current === 'offline' && link !== 'offline';
    lastLink.current = link;
    if (cameBack && pending.current) void redeem(pending.current);
  }, [link, redeem]);

  const onScan = (text: string) => {
    const parsed = parseQr(text);
    if (!parsed) {
      haptic('warning');
      setError('not_ticket');
      return;
    }
    if (parsed.kind === 'user') {
      haptic('warning');
      setError('friend_code');
      return;
    }
    if (parsed.kind === 'gate') {
      haptic('warning');
      setError('gate_code');
      return;
    }
    setCode(parsed.value);
    void redeem(parsed.value);
  };

  const submitTyped = () => {
    const parsed = parseQr(code);
    void redeem(parsed?.kind === 'ticket' ? parsed.value : code);
  };

  const useDemo = () => {
    const demo = demoTicketCode('GA');
    setCode(demo);
    void redeem(demo);
  };

  const canRetry = (error === 'offline' || error === 'unknown') && code !== '';

  return (
    <div className="ob-step">
      <div className="ob-step__scroll scroll-y">
        <div className="ob-head">
          <h1 className="t-large-title">{t.title}</h1>
          <p className="t-callout t-2">{t.sub}</p>
        </div>

        {mode === 'scan' ? (
          <QrScanner
            className="ob-scanner"
            onResult={onScan}
            busy={busy}
            hint={busy ? t.checking : t.scanHint}
            onManual={() => {
              setError(null);
              setMode('type');
            }}
            manualLabel={t.manual}
          />
        ) : (
          <div className="ob-form">
            <TextField
              label={t.codeLabel}
              value={code}
              onChange={(v) => {
                setCode(formatTicketInput(v));
                if (error && error !== 'offline') setError(null);
              }}
              placeholder={TICKET_PLACEHOLDER}
              hint={t.codeHint}
              icon={<TicketIcon size={18} />}
              autoCapitalize="characters"
              enterKeyHint="go"
              maxLength={TICKET_MAX_LENGTH + 9}
              clearable
              autoFocus
              disabled={busy}
              onSubmit={submitTyped}
            />
            <Button variant="ghost" size="sm" icon={<ScanLine size={16} />} onClick={() => setMode('scan')}>
              {t.scanInstead}
            </Button>
          </div>
        )}

        {error ? (
          <div className="ob-note ob-note--error" role="alert">
            {error === 'offline' ? <WifiOff size={18} aria-hidden="true" /> : <CircleAlert size={18} aria-hidden="true" />}
            <p className="t-footnote">{t.errors[error]}</p>
            {canRetry ? (
              <Button size="sm" variant="secondary" busy={busy} onClick={() => void redeem(code)}>
                {t.retry}
              </Button>
            ) : null}
          </div>
        ) : link === 'offline' ? (
          <div className="ob-note" role="status">
            <WifiOff size={18} aria-hidden="true" />
            <p className="t-footnote">{t.offlineBanner}</p>
          </div>
        ) : null}
      </div>

      <div className="ob-step__foot">
        {mode === 'type' ? (
          <Button block size="lg" busy={busy} disabled={code.length < 8} onClick={submitTyped}>
            {t.continue}
          </Button>
        ) : null}
        <Button variant="ghost" size="sm" disabled={busy} onClick={useDemo}>
          {t.demo}
        </Button>
      </div>
    </div>
  );
}
