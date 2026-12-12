import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import type { Stage } from '@shared/contracts';
import { useStrings } from '@/lib/i18n';
import { LiveView } from '@/lib/rtc';
import type { LiveViewState } from '@/lib/rtc';
import { usePlayer } from '@/state/player';
import { cx, haptic, spring } from '@/ui';
import { CROWD_POV, nextActivePov, stagePovs } from './povs';
import type { StagePov } from './povs';
import { StageVisual } from './StageVisual';
import { strings } from './strings';
import './stage.css';

const THUMB_W = 112;
const THUMB_H = 63;
const GAP = 8;
const RADIUS_BIG = 20;
const RADIUS_THUMB = 12;

/** Recording URLs that already failed to load this session: not worth asking the WebView again. */
const missing = new Set<string>();

interface RecordingViewProps {
  sources: string[];
  color: string;
  seed: string;
  onKind(kind: 'recording' | 'visual'): void;
}

/**
 * A looping, muted clip if one of the candidate files exists; the generated
 * stage visual underneath otherwise (and while the clip is still loading).
 */
function RecordingView({ sources, color, seed, onKind }: RecordingViewProps) {
  const [skip, setSkip] = useState(0);
  const [ready, setReady] = useState(false);
  const candidates = useMemo(() => sources.filter((s) => !missing.has(s)), [sources, skip]);
  const src = candidates[0];

  useEffect(() => {
    onKind(ready ? 'recording' : 'visual');
  }, [ready, onKind]);

  return (
    <div className="st-rec">
      <StageVisual color={color} seed={seed} paused={ready} />
      {src ? (
        <video
          key={src}
          className={cx(ready && 'is-ready')}
          src={src}
          muted
          loop
          autoPlay
          playsInline
          preload="auto"
          disablePictureInPicture
          onLoadedData={() => setReady(true)}
          onError={() => {
            // No such file (or not a video): remember it and try the next candidate.
            missing.add(src);
            setReady(false);
            setSkip((n) => n + 1);
          }}
        />
      ) : null}
    </div>
  );
}

export interface PovViewerProps {
  stage: Stage;
  /** A snippet is playing: the live camera's sound stays off so the two never overlap. */
  snippetPlaying: boolean;
  /** Another overlay covers the sheet: no live sound and no live connection. */
  covered?: boolean;
}

/**
 * Multi-camera hero: one large view and thumbnails of the others. Every point
 * of view is mounted exactly once and only moves between the large slot and a
 * thumbnail slot, so swapping never reconnects the live room or restarts a clip.
 */
export const PovViewer = memo(function PovViewer({ stage, snippetPlaying, covered = false }: PovViewerProps) {
  const t = useStrings(strings);
  const povs = useMemo<StagePov[]>(() => stagePovs(stage, import.meta.env.BASE_URL), [stage]);
  const livePov = povs.find((p) => p.kind === 'live');

  const [active, setActive] = useState<string>(CROWD_POV);
  const [liveState, setLiveState] = useState<LiveViewState>('idle');
  const [recKind, setRecKind] = useState<'recording' | 'visual'>('visual');
  const choice = useRef({ userPicked: false, promoted: false });

  // The live camera takes the large slot the first time it is really on air.
  useEffect(() => {
    if (!livePov) return;
    const next = nextActivePov({
      active,
      userPicked: choice.current.userPicked,
      promoted: choice.current.promoted,
      liveId: livePov.id,
      liveState,
    });
    choice.current.promoted = next.promoted;
    if (next.active !== active) setActive(next.active);
  }, [liveState, livePov, active]);

  // Live sound is about to come out of the large view: the snippet makes way.
  const liveOnAir = livePov !== undefined && active === livePov.id && liveState === 'live';
  useEffect(() => {
    if (liveOnAir) usePlayer.getState().stop();
  }, [liveOnAir]);

  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = (): void => setWidth(el.clientWidth);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const bigH = Math.round((width * 9) / 16);
  const thumbs = povs.filter((p) => p.id !== active);
  const height = bigH + (thumbs.length > 0 ? GAP + THUMB_H : 0);
  const hintX = thumbs.length * (THUMB_W + GAP);

  const pick = (id: string): void => {
    choice.current.userPicked = true;
    haptic('selection');
    setActive(id);
  };

  return (
    <div ref={boxRef} className="st-viewer" style={width > 0 ? { height } : undefined}>
      {width > 0
        ? povs.map((pov) => {
            const isBig = pov.id === active;
            const slot = thumbs.findIndex((p) => p.id === pov.id);
            const label = t[pov.label];
            const rect = isBig
              ? { x: 0, y: 0, width, height: bigH, borderRadius: RADIUS_BIG }
              : { x: slot * (THUMB_W + GAP), y: bigH + GAP, width: THUMB_W, height: THUMB_H, borderRadius: RADIUS_THUMB };
            return (
              // FLIP layout animation: the rect is static style and motion
              // animates the change with transforms, so live video is not
              // re-laid out on every frame.
              <motion.div
                key={pov.id}
                layout
                className={cx('st-viewer__tile', !isBig && 'is-thumb')}
                style={{
                  position: 'absolute',
                  left: rect.x,
                  top: rect.y,
                  width: rect.width,
                  height: rect.height,
                  borderRadius: rect.borderRadius,
                  zIndex: isBig ? 1 : 2,
                }}
                transition={spring}
              >
                {pov.kind === 'live' && pov.room ? (
                  <LiveView
                    room={pov.room}
                    label={isBig ? label : undefined}
                    audio={isBig && !snippetPlaying && !covered}
                    enabled={!covered}
                    onState={setLiveState}
                  />
                ) : (
                  <>
                    <RecordingView sources={pov.sources} color={stage.color} seed={stage.id} onKind={setRecKind} />
                    {isBig ? (
                      <motion.span layout="position" className="st-viewer__label glass t-footnote">
                        <span className="truncate">{label}</span>
                        <span>{recKind === 'recording' ? t.recorded : t.visual}</span>
                      </motion.span>
                    ) : null}
                  </>
                )}
                {isBig ? null : (
                  <>
                    <motion.span layout="position" className="st-viewer__cap">
                      {pov.kind === 'live' && liveState === 'live' ? <span className="st-viewer__cap-dot" aria-hidden="true" /> : null}
                      <span className="truncate">{label}</span>
                    </motion.span>
                    <button type="button" className="st-viewer__hit" aria-label={t.switchTo(label)} onClick={() => pick(pov.id)} />
                  </>
                )}
              </motion.div>
            );
          })
        : null}
      {width > 0 && thumbs.length > 0 && width - hintX > 120 ? (
        <div className="st-viewer__hint" style={{ left: hintX, top: bigH + GAP, height: THUMB_H, width: width - hintX }}>
          <span className="t-caption truncate">
            {t.views} · {povs.length}
          </span>
          <span className="t-footnote">{t.switchHint}</span>
        </div>
      ) : null}
    </div>
  );
});
