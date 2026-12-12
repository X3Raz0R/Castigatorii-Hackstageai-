import { useEffect, useRef, useState } from 'react';
import { gateById, nowPlaying, stageById, upNext } from '@/data';
import type { PortalGate } from '@/data';
import { useUi } from '@/state/ui';
import { Button, Sheet } from '@/ui';
import { goThere, walkLine } from './go';
import { walkTo } from './places';
import { paintPortal } from './scene/world/portalArt';
import './map.css';

const clock = (at: string | number, timeZone?: string): string =>
  new Intl.DateTimeFormat('ro-RO', { hour: '2-digit', minute: '2-digit', timeZone }).format(new Date(at));

export function PlaceSheet({ place, id }: { place: 'stage' | 'gate'; id: string }) {
  const gate = place === 'gate' ? gateById(id) : undefined;
  const stage = place === 'stage' ? stageById(id) : undefined;
  const walk = walkTo({ kind: place, id });
  return (
    <Sheet
      title={gate ? `Portal ${gate.name}` : stage?.name}
      subtitle={walk ? walkLine(walk) : undefined}
      footer={
        <div className="mp-actions">
          {gate?.game ? (
            <Button size="lg" variant="secondary" onClick={() => useUi.getState().open({ kind: 'golf', gateId: gate.id })}>
              Joacă golf
            </Button>
          ) : null}
          <Button size="lg" onClick={() => goThere({ kind: place, id })}>
            Du-mă acolo
          </Button>
        </div>
      }
    >
      {gate ? <GateFacts gate={gate} /> : <StageFacts id={id} />}
    </Sheet>
  );
}

function GateFacts({ gate }: { gate: PortalGate }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    canvas.current?.getContext('2d')?.drawImage(paintPortal(gate.id, 356), 0, 0);
  }, [gate.id]);
  return (
    <div className="mp-facts">
      <canvas ref={canvas} className="mp-window" width={356} height={356} aria-hidden="true" />
      <p className="t-body">{gate.story}</p>
      {gate.timeZone ? <p className="t-footnote t-2 t-num">Acolo e ora {clock(Date.now(), gate.timeZone)}.</p> : null}
    </div>
  );
}

function StageFacts({ id }: { id: string }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);
  const on = nowPlaying(id, now);
  const next = upNext(id, now);
  return (
    <div className="mp-facts">
      {on ? (
        <>
          <p className="t-footnote t-2 t-num">Cântă acum, până la {clock(on.slot.end)}</p>
          <p className="mp-artist">{on.artist.name}</p>
        </>
      ) : (
        <p className="t-body">Nu cântă nimeni acum.</p>
      )}
      {next ? (
        <p className="mp-next">
          <span className="t-body">{next.artist.name}</span>
          <span className="t-footnote t-2 t-num">de la {clock(next.slot.start)}</span>
        </p>
      ) : null}
    </div>
  );
}
