import { useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Square } from 'lucide-react';
import { artistById, stageById } from '@/data';
import { useStrings } from '@/lib/i18n';
import { useCall } from '@/state/call';
import { attachAudio, usePlayer } from '@/state/player';
import { useUi } from '@/state/ui';
import { IconButton, spring } from '@/ui';
import { ArtistTile } from './ArtistTile';
import { EqBars } from './EqBars';
import { strings } from './strings';
import './stage.css';

/**
 * Always mounted. Owns the one <audio> element the snippet player uses, stops
 * the snippet when something more important needs the speaker, and shows the
 * now-playing pill above the tab bar on the map tab.
 */
export function PlayerHost() {
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    attachAudio(audioRef.current);
    return () => {
      usePlayer.getState().stop();
      attachAudio(null);
    };
  }, []);

  useEffect(() => {
    const stop = (): void => usePlayer.getState().stop();
    // A call (ringing in or out) always wins over a song preview.
    const offCall = useCall.subscribe((state, prev) => {
      if (state.call && state.call.phase !== 'ended' && state.call.callId !== prev.call?.callId) stop();
    });
    // Full-screen media surfaces bring their own sound.
    const offUi = useUi.subscribe((state, prev) => {
      if (state.overlays === prev.overlays) return;
      const top = state.overlays[state.overlays.length - 1];
      if (top && (top.kind === 'call' || top.kind === 'portalCall' || top.kind === 'stageCam' || top.kind === 'camera')) stop();
    });
    const onHidden = (): void => {
      if (document.hidden) stop();
    };
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      offCall();
      offUi();
      document.removeEventListener('visibilitychange', onHidden);
    };
  }, []);

  return (
    <>
      <audio ref={audioRef} preload="none" playsInline hidden />
      <NowPlayingPill />
    </>
  );
}

function NowPlayingPill() {
  const t = useStrings(strings);
  const stageId = usePlayer((s) => s.stageId);
  const artistId = usePlayer((s) => s.artistId);
  const source = usePlayer((s) => s.source);
  const onMap = useUi((s) => s.tab === 'map');

  const stage = stageId ? stageById(stageId) : undefined;
  const artist = artistId ? artistById(artistId) : undefined;
  const show = onMap && !!stage && !!artist;

  return (
    <div className="st-pill-wrap">
      <AnimatePresence>
        {show && stage && artist ? (
          <motion.div
            key="pill"
            className="st-pill glass"
            style={{ '--st-color': stage.color } as CSSProperties}
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={spring}
          >
            <button
              type="button"
              className="st-pill__main"
              aria-label={t.pillOpen(stage.name)}
              onClick={() => useUi.getState().open({ kind: 'stage', stageId: stage.id })}
            >
              <ArtistTile artist={artist} size={40} shape="circle" className="st-pill__tile" />
              <span className="st-pill__text">
                <span className="st-pill__name truncate">{artist.name}</span>
                <span className="st-pill__title truncate">
                  {source === 'beat' ? t.generatedBeat : `${artist.snippet.title} · ${stage.name}`}
                </span>
              </span>
              <EqBars size={14} />
            </button>
            <IconButton label={t.stopSnippet} variant="filled" size={36} onClick={() => usePlayer.getState().stop()}>
              <Square size={14} fill="currentColor" strokeWidth={0} />
            </IconButton>
            <PillProgress />
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

/** Its own component so the 10 Hz progress updates re-render one element, not the pill. */
function PillProgress() {
  const progress = usePlayer((s) => s.progress);
  return <span className="st-pill__progress" style={{ transform: `scaleX(${progress})` }} aria-hidden="true" />;
}
