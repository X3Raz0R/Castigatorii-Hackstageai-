import type { PortalNow } from '@shared/v2';
import { X } from 'lucide-react';
import { canThrowAt } from '@shared/v2';
import { gateById, gateTitle } from '@/data/gates';
import { FullBleed } from '@/features/albums/FullBleed';
import { useRelay } from '@/lib/relay';
import { useNearbyPortal } from '@/state/nearby';
import { useUi } from '@/state/ui';
import { Button } from '@/ui';
import { PortalLens } from './PortalLens';
import { useLive, useSettled } from './liveSocket';
import './throw.css';

function whatIsOn(now: PortalNow | null): string {
  if (now?.mode === 'golf') return 'Se joacă golf';
  if (now?.mode === 'mirror') return 'Oglinda te schimbă';
  if (now?.mode === 'moment') return 'Pozele voastre, împreună';
  if (now?.showing) return now.author ? `Poză de la ${now.author}` : 'O poză nouă';
  if (now?.author) return `Ultima poză, de la ${now.author}`;
  // An empty name: somebody's photo is there, nobody said whose.
  return now?.author === '' ? 'Aștept poza următoare' : 'Aștept prima poză';
}

function audience(n: number): string {
  if (n <= 1) return 'te uiți doar tu';
  return `se uită ${n}${n % 100 >= 20 || n % 100 === 0 ? ' de' : ''} oameni`;
}

/** What the portal's screen shows right now. */
export function PortalLiveScreen({ gateId }: { gateId: string }) {
  const { close, closeAll, open, setFace } = useUi.getState();
  const { live, watchers, now } = useLive();
  const settled = useSettled();
  const gate = gateById(gateId);
  const here = useNearbyPortal()?.gateId === gateId;
  // Not reaching the relay is not the same as a closed portal: say which one it is.
  const relayStatus = useRelay((s) => s.status);
  const lost = settled && !live && relayStatus !== 'online';
  const closed = settled && !live;

  return (
    <FullBleed onBack={close} label="Portalul live" className="th lv">
      <header className="lv-top">
        <h1>{gate ? gateTitle(gate) : 'Portal'}</h1>
        <p className={live ? 'is-live' : undefined}>
          <i aria-hidden="true" />
          {live ? `Live, ${audience(watchers)}` : lost ? 'Fără legătură' : closed ? 'Închis' : 'Se deschide'}
        </p>
      </header>
      <button type="button" className="th-close" aria-label="Închide" onClick={close}>
        <X size={28} strokeWidth={1.5} />
      </button>

      <div className="lv-stage">
        <PortalLens gateId={gateId} className={closed ? 'is-closed' : undefined} />
      </div>

      <div className="th-text" aria-live="polite">
        {lost ? (
          <>
            <h2>Telefonul nu ajunge la portal</h2>
            <p>Intră pe același Wi-Fi cu portalul sau scanează codul de pe el.</p>
          </>
        ) : (
          <>
            <h2>{closed ? 'Portalul e închis acum' : whatIsOn(now)}</h2>
            {closed ? <p>Când se deschide, îl vezi aici.</p> : here ? null : <p>{canThrowAt(gateId) ? 'Ca să arunci o poză, vino lângă el.' : 'Pozele se aruncă pe Zidul de poze.'}</p>}
          </>
        )}
      </div>

      <div className="th-foot">
        {lost ? (
          <Button size="lg" block onClick={() => open({ kind: 'scan' })}>
            Scanează codul
          </Button>
        ) : null}
        {!lost && (gate?.game || now?.mode === 'golf') ? (
          <Button size="lg" variant={here ? 'secondary' : 'primary'} block={!here} disabled={closed} onClick={() => open({ kind: 'golf', gateId })}>
            Joacă golf
          </Button>
        ) : null}
        {!lost && here ? (
          <Button
            size="lg"
            className="th-grow"
            onClick={() => {
              closeAll();
              setFace('camera');
            }}
          >
            Aruncă o poză
          </Button>
        ) : null}
      </div>
    </FullBleed>
  );
}
