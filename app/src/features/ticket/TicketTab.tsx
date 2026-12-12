import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
import { AnimatePresence } from 'motion/react';
import { ChevronRight, Copy, Share2, Sun, Ticket as TicketIcon } from 'lucide-react';
import type { TicketTier } from '@shared/contracts';
import { NibiMark } from '@/assets/Logo';
import { gateById, useVenuesRevision } from '@/data';
import { idCode } from '@/features/friends/format';
import { useStrings } from '@/lib/i18n';
import { QrCode, ticketQrPayload, userQrPayload } from '@/lib/qr';
import { useMap } from '@/state/map';
import { useSession } from '@/state/session';
import { useUi } from '@/state/ui';
import { Button, EmptyState, Screen, haptic, useViewportHeight, useViewportWidth } from '@/ui';
import { formatDateRange } from './code';
import { copyText, keepAwake, shareText } from './share';
import { strings } from './strings';
import './ticket.css';

/** One colour per tier, used for the pass header the way Wallet tints an event ticket. */
const TIER_COLOR: Record<TicketTier, string> = {
  GA: 'var(--ember)',
  VIP: 'var(--warn)',
  BACKSTAGE: 'var(--me)',
};

/** The ticket QR on a white page, as large as the screen allows, with the screen kept awake. */
function TicketZoom({ code, holder, onClose }: { code: string; holder: string; onClose(): void }) {
  const t = useStrings(strings);
  const width = useViewportWidth();
  const height = useViewportHeight();
  const size = Math.round(Math.max(180, Math.min(width - 48, height * 0.56, 420)));

  useEffect(() => {
    let release: (() => void) | null = null;
    let gone = false;
    void keepAwake().then((fn) => {
      if (gone) fn();
      else release = fn;
    });
    return () => {
      gone = true;
      release?.();
    };
  }, []);

  return (
    <Screen variant="cover" embedded={false} title={t.zoomTitle} largeTitle={false} scroll={false} padded={false} onBack={onClose}>
      <div className="tk-zoom">
        <QrCode value={ticketQrPayload(code)} size={size} quiet={3} label={t.ticketCode} />
        <p className="tk-zoom__code t-num selectable">{code}</p>
        <p className="tk-zoom__holder t-headline">{holder}</p>
        <p className="tk-zoom__hint t-footnote">
          <Sun size={16} aria-hidden="true" />
          <span>{t.zoomHint}</span>
        </p>
      </div>
    </Screen>
  );
}

export function TicketTab() {
  const t = useStrings(strings);
  const me = useSession((s) => s.me);
  const ticket = useSession((s) => s.ticket);
  const lang = useSession((s) => s.lang);
  const width = useViewportWidth();
  const [zoom, setZoom] = useState(false);
  // Gate objects move when the hackstage venue is anchored; names do not, but stay correct anyway.
  useVenuesRevision();

  if (!me || !ticket) {
    return (
      <Screen title={t.title}>
        <EmptyState icon={<TicketIcon />} title={t.missingTitle} body={t.missingBody} />
      </Screen>
    );
  }

  const gate = ticket.gateId ? gateById(ticket.gateId) : undefined;
  const qrSize = Math.round(Math.max(168, Math.min(232, width - 120)));

  const routeToGate = () => {
    if (!gate) return;
    const map = useMap.getState();
    if (map.venueId !== gate.venueId) map.setVenue(gate.venueId);
    map.routeTo({ kind: 'gate', id: gate.id });
    useUi.getState().setTab('map');
  };

  const copyId = async () => {
    const ok = await copyText(me.id);
    if (ok) haptic('success');
    useUi.getState().toast(ok ? t.copied : t.copyFailed, ok ? 'ok' : 'warn');
  };

  const shareId = async () => {
    const outcome = await shareText(t.shareText(me.id));
    if (outcome === 'copied') useUi.getState().toast(t.shareCopied, 'ok');
    else if (outcome === 'failed') useUi.getState().toast(t.copyFailed, 'warn');
  };

  return (
    <Screen title={t.title}>
      <div className="tk">
        <article className="tk-pass" style={{ '--tier': TIER_COLOR[ticket.tier] } as CSSProperties}>
          <header className="tk-pass__head">
            <div className="tk-pass__titles">
              <span className="t-caption">{t.pass}</span>
              <h2 className="tk-pass__festival t-brand">{ticket.festival}</h2>
            </div>
            <span className="tk-pass__tier t-caption">{t.tier[ticket.tier]}</span>
          </header>

          <dl className="tk-pass__fields">
            <div className="tk-pass__field tk-pass__field--wide">
              <dt className="t-caption">{t.holder}</dt>
              <dd className="t-title truncate">{me.name}</dd>
            </div>
            <div className="tk-pass__field">
              <dt className="t-caption">{t.dates}</dt>
              <dd className="t-headline t-num">{formatDateRange(ticket.validFrom, ticket.validTo, lang)}</dd>
            </div>
            <div className="tk-pass__field">
              <dt className="t-caption">{t.gate}</dt>
              <dd className="t-headline">
                {gate ? (
                  <button type="button" className="tk-pass__gate" onClick={routeToGate} aria-label={`${t.showGate}: ${gate.name}`}>
                    <span className="tk-pass__gate-dot" style={{ background: gate.color }} aria-hidden="true" />
                    <span className="truncate">{gate.name}</span>
                    <ChevronRight size={16} strokeWidth={2.6} aria-hidden="true" />
                  </button>
                ) : (
                  t.anyGate
                )}
              </dd>
            </div>
            <div className="tk-pass__field tk-pass__field--wide">
              <dt className="t-caption">{t.access}</dt>
              <dd className="t-callout">{ticket.label}</dd>
            </div>
          </dl>

          <div className="tk-pass__tear" aria-hidden="true" />

          <div className="tk-pass__scan">
            <button type="button" className="tk-pass__qr" onClick={() => setZoom(true)} aria-label={t.enlarge}>
              <QrCode value={ticketQrPayload(ticket.code)} size={qrSize} label={t.ticketCode} />
            </button>
            <p className="tk-pass__code t-num selectable">{ticket.code}</p>
            <p className="tk-pass__hint t-footnote">
              <Sun size={15} strokeWidth={2.2} aria-hidden="true" />
              <span>{t.brightness}</span>
            </p>
          </div>
        </article>

        <section className="tk-id surface r-28" aria-label={t.idTitle}>
          <div className="tk-id__top">
            <div className="tk-id__text">
              <span className="t-caption t-2">{t.idTitle}</span>
              <span className="tk-id__code t-brand t-num selectable" aria-label={me.id}>
                <span className="tk-id__prefix">NIBI</span>
                {idCode(me.id)}
              </span>
              <span className="t-footnote t-2">{t.idHint}</span>
            </div>
            <QrCode value={userQrPayload(me.id)} size={132} logo={<NibiMark size={32} />} label={t.idQr(me.id)} />
          </div>
          <div className="tk-id__actions">
            <Button variant="secondary" block icon={<Copy size={18} />} onClick={() => void copyId()}>
              {t.copy}
            </Button>
            <Button variant="secondary" block icon={<Share2 size={18} />} onClick={() => void shareId()}>
              {t.share}
            </Button>
          </div>
        </section>
      </div>

      <AnimatePresence>
        {zoom ? <TicketZoom key="zoom" code={ticket.code} holder={me.name} onClose={() => setZoom(false)} /> : null}
      </AnimatePresence>
    </Screen>
  );
}
