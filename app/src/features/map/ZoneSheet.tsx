import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
import type { Shot } from '@shared/v2';
import { zoneById } from '@/data/zones';
import { clock, countRo, dayLabel, groupByHour } from '@/features/albums/layout';
import type { HourGroup } from '@/features/albums/layout';
import { ShotGrid } from '@/features/albums/ShotGrid';
import { useShots } from '@/state/shots';
import { useUi } from '@/state/ui';
import { Button, EmptyState, Sheet, haptic } from '@/ui';
import './map.css';


const TALL = ['92%'] as const;
/** Room above and below the ends of the time rail, px. */
const RAIL_PAD = 38;

export function ZoneSheet({ zoneId }: { zoneId: string }) {
  const zone = zoneById(zoneId);
  const all = useShots((s) => s.shots);
  const shots = useMemo(() => all.filter((s) => s.zoneId === zoneId), [all, zoneId]);
  const hours = useMemo(() => groupByHour(shots), [shots]);
  const ids = useMemo(() => hours.flatMap((h) => h.shots.map((s) => s.id)), [hours]);
  const openShot = useCallback((shot: Shot) => useUi.getState().open({ kind: 'viewer', shotIds: ids, index: ids.indexOf(shot.id) }), [ids]);
  const list = useRef<HTMLDivElement>(null);

  if (shots.length === 0) {
    return (
      <Sheet title={zone?.name ?? 'Zonă'}>
        <EmptyState
          title="Nicio poză aici încă"
          body="Prima poză făcută aici apare pe hartă."
          action={
            <Button
              size="lg"
              onClick={() => {
                useUi.getState().closeAll();
                useUi.getState().setFace('camera');
              }}
            >
              Deschide camera
            </Button>
          }
        />
      </Sheet>
    );
  }
  return (
    <Sheet title={zone?.name ?? 'Zonă'} subtitle={countRo(shots.length, 'poză', 'poze')} detents={TALL} padded={false}>
      <div ref={list} className="mp-zone" data-rail={hours.length > 1 || undefined}>
        {hours.length > 1 ? <TimeRail hours={hours} list={list} /> : null}
        {hours.map((h, i) => (
          <section key={h.key} className="mp-zone__hour" data-hour={i}>
            <h3 className="mp-zone__head">
              {h.newDay ? <span className="t-headline">{dayLabel(h.at)}</span> : null}
              <span className="t-footnote t-2 t-num">{clock(h.at)}</span>
            </h3>
            <ShotGrid shots={h.shots} seed={i} onOpen={openShot} />
          </section>
        ))}
      </div>
    </Sheet>
  );
}

/** The slim strip on the right: one tick per hour, and a handle that scrolls the photos. */
function TimeRail({ hours, list }: { hours: HourGroup[]; list: RefObject<HTMLDivElement | null> }) {
  const rail = useRef<HTMLDivElement>(null);
  const handle = useRef<HTMLDivElement>(null);
  const held = useRef(false);
  const last = useRef(0);
  const [index, setIndex] = useState(0);
  const ticks = hours.length - 1;

  const scroller = (): HTMLElement | null => rail.current?.closest<HTMLElement>('.nb-sheet__scroll') ?? null;

  /** Scroll offset at which each hour reaches the top; the last one is the end of the list. */
  const stops = useCallback((): number[] => {
    const box = scroller();
    if (!box || !list.current) return [0, 0];
    const max = box.scrollHeight - box.clientHeight;
    return Array.from(list.current.querySelectorAll<HTMLElement>('[data-hour]'), (el, i) => (i === ticks ? max : Math.min(max, el.offsetTop)));
  }, [list, ticks]);

  useEffect(() => {
    const box = scroller();
    const el = rail.current;
    if (!box || !el) return;
    const follow = (): void => {
      const at = stops();
      const y = box.scrollTop;
      let i = 0;
      while (i < ticks - 1 && y >= at[i + 1]) i++;
      const span = at[i + 1] - at[i];
      const pos = i + (span > 0 ? Math.max(0, Math.min(1, (y - at[i]) / span)) : 0);
      if (handle.current) handle.current.style.transform = `translateY(${RAIL_PAD + (pos / ticks) * (el.clientHeight - 2 * RAIL_PAD)}px)`;
      const hour = Math.round(pos);
      if (hour !== last.current) {
        last.current = hour;
        setIndex(hour);
        if (held.current) haptic('light');
      }
    };
    const fit = (): void => {
      el.style.height = `${box.clientHeight}px`;
      el.style.marginBottom = `${-box.clientHeight}px`;
      follow();
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(box);
    box.addEventListener('scroll', follow, { passive: true });
    return () => {
      ro.disconnect();
      box.removeEventListener('scroll', follow);
    };
  }, [stops, ticks]);

  const scrub = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const el = rail.current;
    const box = scroller();
    if (!held.current || !el || !box) return;
    const y = (e.clientY - el.getBoundingClientRect().top - RAIL_PAD) / (el.clientHeight - 2 * RAIL_PAD);
    const pos = Math.max(0, Math.min(1, y)) * ticks;
    const i = Math.min(Math.floor(pos), ticks - 1);
    const at = stops();
    box.scrollTop = at[i] + (at[i + 1] - at[i]) * (pos - i);
  };
  const release = (): void => {
    held.current = false;
    delete rail.current?.dataset.held;
  };
  const time = clock((hours[index] ?? hours[0]).at);

  return (
    <div
      ref={rail}
      className="mp-rail"
      data-sheet-no-drag=""
      role="slider"
      tabIndex={0}
      aria-label="Ora pozelor"
      aria-orientation="vertical"
      aria-valuemin={0}
      aria-valuemax={ticks}
      aria-valuenow={index}
      aria-valuetext={time}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        held.current = true;
        e.currentTarget.dataset.held = '';
        scrub(e);
      }}
      onPointerMove={scrub}
      onPointerUp={release}
      onPointerCancel={release}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
        const box = scroller();
        if (!step || !box) return;
        e.preventDefault();
        box.scrollTop = stops()[Math.max(0, Math.min(ticks, index + step))];
      }}
    >
      {hours.map((h, i) => (
        <span key={h.key} className="mp-rail__tick" style={{ top: `calc(${RAIL_PAD}px + (100% - ${2 * RAIL_PAD}px) * ${i / ticks})` }} />
      ))}
      <div ref={handle} className="mp-rail__handle">
        <span className="mp-rail__time t-num">{time}</span>
      </div>
    </div>
  );
}
