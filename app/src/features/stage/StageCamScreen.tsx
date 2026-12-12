import { useEffect, useRef, useState } from 'react';
import { CameraOff, CircleAlert, Eye, Gauge, Radio, RefreshCw, Sun, SwitchCamera, TriangleAlert } from 'lucide-react';
import { stagesOf, useVenuesRevision } from '@/data';
import { useStrings } from '@/lib/i18n';
import { useMap } from '@/state/map';
import { useUi } from '@/state/ui';
import { Button, Chip, EmptyState, IconButton, Screen, Spinner, Switch, cx, haptic } from '@/ui';
import { formatCountdown } from './schedule';
import { strings } from './strings';
import { useNow } from './useNow';
import { useStageCam } from './useStageCam';
import type { StageCam } from './useStageCam';
import './stage.css';

/** Overlay `stageCam`: this phone becomes the live "Stage cam" point of view of one stage. */
export function StageCamScreen() {
  const t = useStrings(strings);
  useVenuesRevision();
  const venueId = useMap((s) => s.venueId);
  const selected = useMap((s) => (s.selected?.kind === 'stage' ? s.selected.id : null));
  const stages = stagesOf(venueId);

  const [stageId, setStageId] = useState<string | null>(() => selected ?? stages[0]?.id ?? null);
  const [mic, setMic] = useState(false);
  const cam = useStageCam();
  const stage = stages.find((s) => s.id === stageId) ?? stages[0] ?? null;
  const onAir = cam.air !== 'off';

  // Toasts for the moments the operator might miss while looking at the stage.
  const wasLive = useRef(false);
  useEffect(() => {
    if (cam.air === 'live' && !wasLive.current && stage) {
      haptic('success');
      useUi.getState().toast(t.camLiveToast(stage.name), 'ok');
    }
    if (cam.air === 'off' && wasLive.current) useUi.getState().toast(t.camEndedToast);
    wasLive.current = cam.air === 'live' || cam.air === 'reconnecting';
  }, [cam.air, stage, t]);

  const toggleMic = (next: boolean): void => {
    setMic(next);
    if (onAir) void cam.setMic(next);
  };

  return (
    <Screen
      title={t.camTitle}
      variant="cover"
      immersive
      scroll={false}
      right={
        <IconButton label={t.camFlip} variant="glass" onClick={() => void cam.flip()} disabled={cam.preview === 'starting'}>
          <SwitchCamera size={20} />
        </IconButton>
      }
    >
      <div className="st-cam">
        <Preview cam={cam} />
        <StatusChips cam={cam} />

        <div className="st-cam__panel glass">
          {onAir && stage ? (
            <OnAir cam={cam} stageName={stage.name} />
          ) : (
            <div className="st-cam__field">
              <span className="t-caption">{t.camPickStage}</span>
              {stages.length === 0 ? (
                <span className="t-footnote t-2">{t.camNoStages}</span>
              ) : (
                <div className="st-cam__stages" data-sheet-no-drag="">
                  {stages.map((s) => (
                    <Chip
                      key={s.id}
                      dot={s.color}
                      selected={s.id === stage?.id}
                      onPress={() => {
                        haptic('selection');
                        setStageId(s.id);
                      }}
                    >
                      {s.name}
                    </Chip>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="st-cam__mic">
            <span className="st-cam__mic-text">
              <span>{t.camMic}</span>
              <span className="t-footnote">{t.camMicHint}</span>
            </span>
            <Switch checked={mic} onChange={toggleMic} label={t.camMic} />
          </div>

          <Notes cam={cam} />

          {onAir ? (
            <Button variant="destructive" size="lg" block onClick={() => cam.end()}>
              {t.camEnd}
            </Button>
          ) : (
            <Button
              variant="primary"
              size="lg"
              block
              icon={<Radio size={20} />}
              busy={cam.air === 'connecting'}
              disabled={!cam.configured || cam.preview !== 'ready' || !stage}
              onClick={() => {
                if (!stage) return;
                haptic('medium');
                void cam.goLive(stage.id, `${stage.name} · ${t.stageCam}`, mic);
              }}
            >
              {t.camGoLive}
            </Button>
          )}
        </div>
      </div>
    </Screen>
  );
}

function Preview({ cam }: { cam: StageCam }) {
  const t = useStrings(strings);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.srcObject = cam.stream;
    if (cam.stream) void el.play().catch(() => undefined);
  }, [cam.stream]);

  return (
    <>
      <div className="st-cam__preview">
        <video
          ref={videoRef}
          muted
          playsInline
          autoPlay
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            transform: cam.facing === 'user' ? 'scaleX(-1)' : undefined,
            opacity: cam.preview === 'ready' ? 1 : 0,
          }}
        />
      </div>
      {cam.preview === 'ready' ? null : (
        <div className="st-cam__state">
          {cam.preview === 'starting' ? (
            <EmptyState busy title={t.camStarting} />
          ) : (
            <EmptyState
              tone="error"
              icon={<CameraOff />}
              title={cam.preview === 'permission' ? t.camDenied : t.camNoDevice}
              body={cam.preview === 'permission' ? t.camDeniedBody : t.camNoDeviceBody}
              action={
                <Button variant="secondary" icon={<RefreshCw size={16} />} onClick={cam.retryPreview}>
                  {t.camRetry}
                </Button>
              }
            />
          )}
        </div>
      )}
    </>
  );
}

function StatusChips({ cam }: { cam: StageCam }) {
  const t = useStrings(strings);
  return (
    <div className="st-cam__status" aria-live="polite">
      {cam.air === 'live' ? (
        <Chip tone="live" dot pulse glass>
          {t.camOnAir}
        </Chip>
      ) : cam.air === 'connecting' ? (
        <Chip glass icon={<Spinner size={12} />}>
          {t.camConnecting}
        </Chip>
      ) : cam.air === 'reconnecting' ? (
        <Chip tone="warn" glass icon={<Spinner size={12} />}>
          {t.camReconnecting}
        </Chip>
      ) : cam.preview === 'ready' ? (
        <Chip tone="ok" dot glass>
          {t.camReady}
        </Chip>
      ) : null}
      {cam.air === 'live' ? (
        <Chip glass icon={<Eye size={14} />}>
          <span className="t-num">{t.camViewers(cam.viewers)}</span>
        </Chip>
      ) : null}
      {cam.air === 'live' && cam.kbps !== null ? (
        <Chip glass icon={<Gauge size={14} />}>
          <span className="t-num">{t.camBitrate(cam.kbps)}</span>
        </Chip>
      ) : null}
      <Chip glass tone={cam.awake ? 'neutral' : 'warn'} icon={<Sun size={14} />}>
        {cam.awake ? t.camAwake : t.camAwakeOff}
      </Chip>
    </div>
  );
}

function OnAir({ cam, stageName }: { cam: StageCam; stageName: string }) {
  const t = useStrings(strings);
  const now = useNow(1000);
  const elapsed = cam.liveSince ? now - cam.liveSince : 0;
  return (
    <div className="st-cam__onair">
      <span className="st-cam__onair-text">
        <span className="t-caption t-2">{cam.air === 'live' ? t.camOnAir : t.camConnecting}</span>
        <span className="truncate">{stageName}</span>
      </span>
      <span className="st-cam__timer t-num">{formatCountdown(elapsed)}</span>
    </div>
  );
}

function usePortrait(): boolean {
  const query = '(orientation: portrait)';
  const [portrait, setPortrait] = useState(() => typeof matchMedia === 'function' && matchMedia(query).matches);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const mq = matchMedia(query);
    const on = (): void => setPortrait(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return portrait;
}

function Notes({ cam }: { cam: StageCam }) {
  const t = useStrings(strings);
  const portrait = usePortrait();

  if (!cam.configured) {
    return (
      <div className="st-cam__note" role="status">
        <TriangleAlert size={18} />
        <span className="t-footnote">
          <strong>{t.camNotConfigured}</strong>
          {t.camNotConfiguredBody}
        </span>
      </div>
    );
  }
  if (cam.error && cam.error !== 'not_configured') {
    const message =
      cam.error === 'taken'
        ? t.camErrorTaken
        : cam.error === 'offline'
          ? t.camErrorOffline
          : cam.error === 'mic'
            ? t.camErrorMic
            : cam.error === 'permission'
              ? t.camDeniedBody
              : t.camError;
    return (
      <div className={cx('st-cam__note', 'st-cam__note--error')} role="alert">
        <CircleAlert size={18} />
        <span className="t-footnote">{message}</span>
      </div>
    );
  }
  if (portrait && cam.preview === 'ready') {
    return (
      <div className="st-cam__note">
        <RefreshCw size={18} />
        <span className="t-footnote">{t.camRotate}</span>
      </div>
    );
  }
  return null;
}
