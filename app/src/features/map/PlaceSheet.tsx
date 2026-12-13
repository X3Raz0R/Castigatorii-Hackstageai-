import { useEffect, useMemo, useRef, useState } from 'react';
import { EVENING, clockOf, festivalMinute, gateById, gateTitle, onStage, placeById, setsOf, stageById, upcoming } from '@/data';
import type { Place, PortalGate } from '@/data';
import { ShotGrid } from '@/features/albums/ShotGrid';
import { useRelay } from '@/lib/relay';
import { useNearbyPortal } from '@/state/nearby';
import { useShots } from '@/state/shots';
import { useUi } from '@/state/ui';
import { Button, Sheet } from '@/ui';
import { CATEGORY, CategoryDot } from './categories';
import { goThere, walkLine } from './go';
import { walkTo } from './places';
import { drawPicture, paintPortal, portalPictures } from './scene/world/portalArt';
import { UpcomingList, today } from './UpcomingList';
import './map.css';

const cityClock = (timeZone: string): string => new Intl.DateTimeFormat('ro-RO', { hour: '2-digit', minute: '2-digit', timeZone }).format(new Date());

/** `stage` also covers every stand, ride and service: their ids never clash with a stage's. */
export function PlaceSheet({ place, id }: { place: 'stage' | 'gate'; id: string }) {
  const gate = place === 'gate' ? gateById(id) : undefined;
  const stage = place === 'stage' ? stageById(id) : undefined;
  const stand = place === 'stage' && !stage ? placeById(id) : undefined;
  const walk = walkTo({ kind: place, id });
  return (
    <Sheet
      title={gate ? gateTitle(gate) : (stage?.name ?? stand?.name)}
      subtitle={walk ? walkLine(walk) : undefined}
      detents={stage ? ['64%', '92%'] : undefined}
      footer={
        <div className="mp-actions">
          <Button size="lg" onClick={() => goThere({ kind: place, id })}>
            Du-mă acolo
          </Button>
        </div>
      }
    >
      {gate ? <GateFacts gate={gate} /> : stage ? <StageFacts id={id} /> : stand ? <StandFacts stand={stand} /> : null}
    </Sheet>
  );
}

function StandFacts({ stand }: { stand: Place }) {
  return (
    <div className="mp-facts mp-stand">
      <CategoryDot category={stand.category} size={34} />
      <div>
        <p className="t-body">{CATEGORY[stand.category].name}</p>
        {stand.approx ? <p className="t-footnote t-2">Locul e aproximativ, citit de pe harta desenată.</p> : null}
      </div>
    </div>
  );
}

function GateFacts({ gate }: { gate: PortalGate }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const near = useNearbyPortal()?.gateId === gate.id;
  const offline = useRelay((s) => s.status) !== 'online';
  useEffect(() => {
    const c = canvas.current?.getContext('2d');
    if (!c) return;
    let live = true;
    c.drawImage(paintPortal(gate.id, 356), 0, 0);
    void portalPictures().then((img) => {
      // Only the middle of a picture is meant to be seen.
      if (live) drawPicture(c, img, gate.id, -38, -38, 432);
    });
    return () => {
      live = false;
    };
  }, [gate.id]);
  return (
    <div className="mp-facts">
      <canvas ref={canvas} className="mp-window" width={356} height={356} aria-hidden="true" />
      <div className="mp-actions mp-actions--in">
        <Button variant="secondary" onClick={() => useUi.getState().open({ kind: 'portalLive', gateId: gate.id })}>
          Vezi live
        </Button>
        {gate.game ? (
          <Button variant="secondary" onClick={() => useUi.getState().open({ kind: 'golf', gateId: gate.id })}>
            Joacă golf
          </Button>
        ) : null}
      </div>
      {offline ? <p className="t-footnote t-2">Nu ești conectat la portal: live-ul nu are cum să vină.</p> : null}
      {near ? <p className="t-headline">Ești lângă acest portal</p> : null}
      <p className="t-body">{gate.story}</p>
      {gate.timeZone ? <p className="t-footnote t-2 t-num">Acolo e ora {cityClock(gate.timeZone)}.</p> : null}
      <p className="t-footnote t-2">Propunere Nibi: portalul nu există încă la NIBIRU. {gate.subtitle}.</p>
    </div>
  );
}

/** Which photo zone a stage's crowd stands in. */
const ZONE_OF: Record<string, string> = { main: 'galaxia' };
const CROWD_SHOTS = 6;

function StageFacts({ id }: { id: string }) {
  const [minute, setMinute] = useState(() => festivalMinute(new Date()));
  useEffect(() => {
    const t = setInterval(() => setMinute(festivalMinute(new Date())), 10_000);
    return () => clearInterval(t);
  }, []);
  const { now, next } = onStage(id, minute);
  const sets = setsOf(id);
  const all = useShots((s) => s.shots);
  const shots = useMemo(
    () =>
      all
        .filter((s) => s.zoneId === (ZONE_OF[id] ?? 'centru'))
        .sort((a, b) => b.takenAt - a.takenAt)
        .slice(0, CROWD_SHOTS),
    [all, id],
  );
  return (
    <div className="mp-facts">
      {now ? (
        <>
          <p className="mp-live t-footnote t-num">
            <i className="mp-pulse" aria-hidden="true" />
            Cântă acum, până la {now.end}
          </p>
          <p className="mp-artist">{now.artist}</p>
          <div className="mp-progress" role="progressbar" aria-label="Cât a trecut din concert" aria-valuenow={Math.round(now.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${now.progress * 100}%` }} />
          </div>
        </>
      ) : (
        <p className="t-body">Nu cântă nimeni acum.</p>
      )}
      {next ? (
        <p className="mp-next">
          <span className="t-body">Urmează {next.artist}</span>
          <span className="t-footnote t-2 t-num">de la {next.start}</span>
        </p>
      ) : null}
      {sets.length ? (
        <section className="mp-block">
          <h3 className="t-headline">Programul serii</h3>
          <ul className="mp-sets">
            {sets.map((s) => (
              <li key={s.start} data-on={s.start === now?.start || undefined}>
                <span className="t-footnote t-2 t-num mp-sets__time">
                  {s.start}–{s.end}
                </span>
                <span className="t-body">{s.artist}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <p className="t-footnote t-2 t-num">
        {sets.length ? `Program real din ${EVENING.label}, reluat pentru demo. ` : `În seara reluată pentru demo, ${EVENING.label}, aici nu a fost program publicat. `}
        Ora festivalului: {clockOf(minute)}.
      </p>
      {shots.length ? (
        <section className="mp-block">
          <h3 className="t-headline">Din public</h3>
          <div className="mp-crowd">
            <ShotGrid shots={shots} onOpen={(_, i) => useUi.getState().open({ kind: 'viewer', shotIds: shots.map((s) => s.id), index: i })} />
          </div>
        </section>
      ) : null}
      <UpcomingList events={upcoming(today(), 5, id)} />
    </div>
  );
}
