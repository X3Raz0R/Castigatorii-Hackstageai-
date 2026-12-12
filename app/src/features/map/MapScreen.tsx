/**
 * The home screen: a full-bleed 3D map of the venue on screen, with friends,
 * stages and gates as live markers and the glass chrome floating over it.
 */
import { useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CircleAlert, LocateFixed } from 'lucide-react';
import 'maplibre-gl/dist/maplibre-gl.css';
import { HACKSTAGE_ID, NIBIRU_ID, getHackstageAnchor, useVenuesRevision } from '@/data';
import { useStrings } from '@/lib/i18n';
import { useMap } from '@/state/map';
import { usePlayer } from '@/state/player';
import { Button, EmptyState, Spinner, cx, spring } from '@/ui';
import { Controllers } from './Controllers';
import { MapChrome } from './MapChrome';
import { Markers } from './Markers';
import { useMapEngine } from './useMapEngine';
import { strings } from './strings';
import './map.css';

function WaitingForGps() {
  const t = useStrings(strings);
  return (
    <motion.div
      className="mp-waiting"
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={spring}
    >
      <div className="mp-waiting__card glass" role="status">
        <span className="mp-waiting__beacon" aria-hidden="true">
          <span className="mp-waiting__ring" />
          <span className="mp-waiting__ring mp-waiting__ring--late" />
          <LocateFixed size={26} strokeWidth={2.2} />
        </span>
        <p className="t-headline">{t.waitingGpsTitle}</p>
        <p className="mp-waiting__body t-callout">{t.waitingGpsBody}</p>
        <Button variant="secondary" size="sm" onClick={() => useMap.getState().setVenue(NIBIRU_ID)}>
          {t.showNibiru}
        </Button>
      </div>
    </motion.div>
  );
}

export function MapScreen() {
  const t = useStrings(strings);
  const venueId = useMap((s) => s.venueId);
  const revision = useVenuesRevision();
  const playing = usePlayer((s) => s.stageId !== null);
  const container = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const engine = useMapEngine(container, venueId, revision, attempt);
  const { map } = engine;
  const waiting = venueId === HACKSTAGE_ID && getHackstageAnchor() === null;

  return (
    <div className={cx('mp-root', playing && 'is-playing')}>
      <div ref={container} className="mp-canvas" />

      {map ? (
        <>
          <Markers map={map} venueId={venueId} />
          <Controllers map={map} epoch={engine.epoch} styleVenue={engine.styleVenue} venueId={venueId} />
        </>
      ) : null}

      {engine.failed ? (
        <div className="mp-failed">
          <EmptyState
            tone="error"
            icon={<CircleAlert />}
            title={t.mapFailedTitle}
            body={t.mapFailedBody}
            action={
              <Button variant="secondary" onClick={() => setAttempt((a) => a + 1)}>
                {t.retry}
              </Button>
            }
          />
        </div>
      ) : (
        <>
          <MapChrome map={map} venueId={venueId} tilesOffline={engine.tilesOffline} />
          <AnimatePresence>{waiting ? <WaitingForGps key="waiting" /> : null}</AnimatePresence>
          {!engine.ready ? (
            <div className="mp-loading" role="status" aria-label={t.loading}>
              <Spinner size={22} />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
