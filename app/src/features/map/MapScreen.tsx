/** The 3D night map of Nibiru. Mounted for the life of the app; the shell decides how much of it shows. */
import { useEffect, useRef, useState } from 'react';
import 'maplibre-gl/dist/maplibre-gl.css';
import { startLocation } from '@/lib/location';
import { mapReveal } from '@/state/map';
import { Button } from '@/ui';
import { startEngine } from './engine';
import type { MapEngine } from './engine';
import { MapLive } from './MapLive';
import './map.css';

/** The camera gets the first moments of the app to itself. */
const START_DELAY_MS = 1200;
/** Android may take the GPU away from an app in the background; try this often before asking the user. */
const AUTO_RETRIES = 2;

export function MapScreen() {
  const container = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<MapEngine | null>(null);
  const [state, setState] = useState<'waiting' | 'ready' | 'failed'>('waiting');
  const [attempt, setAttempt] = useState(0);
  const lost = useRef(0);

  useEffect(() => {
    let started: MapEngine | null = null;
    // Separate from `started`: a map that failed to start must not be tried again on every frame.
    let tried = false;
    const start = (): void => {
      if (tried || !container.current) return;
      tried = true;
      clearTimeout(timer);
      started = startEngine(container.current, {
        onReady: () => setState('ready'),
        onFail: () => setState('failed'),
        onLost: () => {
          if (lost.current++ < AUTO_RETRIES) setAttempt((n) => n + 1);
          else setState('failed');
        },
      });
      setEngine(started);
    };
    // Building the world blocks for a moment: never while the circle is travelling, the still covers for it.
    let due = attempt > 0;
    const timer = setTimeout(() => {
      due = true;
      if (mapReveal.settled) start();
    }, START_DELAY_MS);
    const onReveal = (progress: number, settled: boolean): void => {
      if (settled && (due || progress >= 1)) start();
      if (progress >= 1) void startLocation();
    };
    const off = mapReveal.subscribe(onReveal);
    onReveal(mapReveal.progress, mapReveal.settled); // the map may already be open when this code arrives
    return () => {
      clearTimeout(timer);
      off();
      started?.destroy();
      setEngine(null);
      setState('waiting');
    };
  }, [attempt]);

  return (
    <div className="mp-root" data-state={state}>
      <div ref={container} className="mp-canvas" />
      {state === 'failed' ? (
        <div className="mp-failed">
          <p>Harta nu a pornit pe telefonul ăsta.</p>
          <Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
            Încearcă din nou
          </Button>
        </div>
      ) : null}
      {engine && state === 'ready' ? <MapLive engine={engine} /> : null}
    </div>
  );
}
