import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { BatteryMedium, Check, Copy, MessageCircle, Navigation, Phone, Trash2, UserX, Video, X } from 'lucide-react';
import type { CallMedia, LocationFix, UserId } from '@shared/contracts';
import { venueAt } from '@/data';
import { copyText } from '@/features/ticket/share';
import { errorCode } from '@/features/onboarding/net';
import { useLang, useStrings } from '@/lib/i18n';
import { useCall } from '@/state/call';
import { useChat } from '@/state/chat';
import { useFriends } from '@/state/friends';
import { useLink } from '@/state/link';
import { useMap } from '@/state/map';
import { useUi } from '@/state/ui';
import { Avatar, Button, Chip, EmptyState, ListRow, Section, Sheet, Spinner, cx, haptic } from '@/ui';
import { isMoving } from './format';
import { DirectionArrow, HERE_M, rowStatus } from './parts';
import { strings } from './strings';
import { crewRow, useNow } from './useCrew';
import './friends.css';

function Action({ icon, label, onPress, busy, disabled, tone }: { icon: ReactNode; label: string; onPress(): void; busy?: boolean; disabled?: boolean; tone?: 'accent' }) {
  return (
    <button
      type="button"
      className={cx('fr-action', tone === 'accent' && 'fr-action--accent')}
      onClick={() => {
        haptic('light');
        onPress();
      }}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
    >
      <span className="fr-action__icon" aria-hidden="true">
        {busy ? <Spinner size={20} /> : icon}
      </span>
      <span className="fr-action__label t-footnote">{label}</span>
    </button>
  );
}

/** Keeps the fix before the latest one, to tell walking from standing still. */
function usePrevious(fix: LocationFix | null): LocationFix | null {
  const prev = useRef<{ cur: LocationFix | null; prev: LocationFix | null }>({ cur: fix, prev: null });
  if (prev.current.cur !== fix) prev.current = { cur: fix, prev: prev.current.cur };
  return prev.current.prev;
}

export function FriendSheet({ userId }: { userId: UserId }) {
  const t = useStrings(strings);
  const lang = useLang();
  const friend = useFriends((s) => s.friends.find((f) => f.profile.id === userId));
  const fix = useFriends((s) => s.fixes[userId] ?? null);
  const myFix = useFriends((s) => s.myFix);
  const link = useLink((s) => s.status);
  const now = useNow(10_000);
  const previous = usePrevious(fix);
  const [busy, setBusy] = useState<'chat' | 'respond' | 'remove' | null>(null);
  const [confirm, setConfirm] = useState(false);
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  if (!friend) {
    return (
      <Sheet ariaLabel={t.notFriendTitle}>
        <EmptyState
          icon={<UserX />}
          title={t.notFriendTitle}
          body={t.notFriendBody}
          action={
            <Button variant="secondary" onClick={() => useUi.getState().close()}>
              {t.close}
            </Button>
          }
        />
      </Sheet>
    );
  }

  const p = friend.profile;
  const accepted = friend.status === 'accepted';
  const row = crewRow(friend, accepted ? fix : null, myFix, now);
  const status = rowStatus(row, now, t, lang);
  const moving = !row.stale && isMoving(previous, fix, now);

  const message = async () => {
    if (busy) return;
    setBusy('chat');
    try {
      const conv = await useChat.getState().openDm(p.id);
      const ui = useUi.getState();
      ui.close();
      ui.open({ kind: 'conversation', convId: conv.id });
    } catch {
      haptic('error');
      useUi.getState().toast(t.chatFailed, 'warn');
    } finally {
      if (alive.current) setBusy(null);
    }
  };

  const call = (media: CallMedia) => {
    if (link === 'offline') {
      haptic('warning');
      useUi.getState().toast(t.callOffline, 'warn');
      return;
    }
    let chosen = media;
    if (media === 'video' && link === 'weak') {
      chosen = 'audio';
      useUi.getState().toast(t.callWeak, 'info');
    }
    useUi.getState().close();
    useCall.getState().start(p.id, chosen);
  };

  const takeMeThere = () => {
    const map = useMap.getState();
    // Route on the map the friend is actually in; switching clears the route, so it goes first.
    const there = useFriends.getState().fixes[p.id];
    const venue = there ? venueAt([there.lng, there.lat]) : null;
    if (venue && venue.id !== map.venueId) map.setVenue(venue.id);
    map.routeTo({ kind: 'friend', id: p.id });
    useUi.getState().setTab('map');
    useUi.getState().close();
  };

  const respond = async (accept: boolean) => {
    if (busy) return;
    setBusy('respond');
    try {
      await useFriends.getState().respond(p.id, accept);
      haptic(accept ? 'success' : 'light');
      if (accept) useUi.getState().toast(t.nowFriends(p.name), 'ok');
      else useUi.getState().close();
    } catch (err) {
      haptic('error');
      useUi.getState().toast(errorCode(err) === 'offline' ? t.errors.offline : t.responseFailed, 'warn');
    } finally {
      if (alive.current) setBusy(null);
    }
  };

  const remove = async () => {
    if (busy) return;
    setBusy('remove');
    try {
      await useFriends.getState().remove(p.id);
      haptic('success');
      useUi.getState().toast(t.removed(p.name), 'info');
      useUi.getState().close();
    } catch (err) {
      haptic('error');
      useUi.getState().toast(errorCode(err) === 'offline' ? t.errors.offline : t.responseFailed, 'warn');
      if (alive.current) setBusy(null);
    }
  };

  const copyId = async () => {
    const ok = await copyText(p.id);
    if (ok) haptic('success');
    useUi.getState().toast(ok ? t.copied : t.errors.unknown, ok ? 'ok' : 'warn');
  };

  const showArrow = accepted && row.reach !== null && row.distance !== null && row.distance >= HERE_M;

  return (
    <Sheet ariaLabel={p.name} className="fr-sheet">
      <div className="fr-profile">
        <div className={cx('fr-profile__face', moving && 'is-moving', row.stale && 'is-stale')}>
          <Avatar name={p.name} photo={p.photo} hue={p.hue} size="xl" ring />
        </div>
        <h2 className="t-title fr-profile__name">{p.name}</h2>
        <button type="button" className="fr-profile__id t-footnote t-num" onClick={() => void copyId()} aria-label={`${t.copyId}: ${p.id}`}>
          <span>{p.id}</span>
          <Copy size={13} strokeWidth={2.4} aria-hidden="true" />
        </button>

        {accepted ? (
          <div className="fr-profile__where">
            {showArrow && row.reach ? <DirectionArrow bearing={row.reach.bearing} heading={myFix?.heading ?? null} size={18} /> : null}
            <span className={cx('fr-status t-callout', `fr-status--${status.tone}`)}>{status.text}</span>
          </div>
        ) : null}

        {accepted && fix ? (
          <div className="fr-profile__chips">
            {row.stale ? null : moving ? (
              <Chip tone="ok" dot pulse size="sm">
                {t.moving}
              </Chip>
            ) : (
              <Chip tone="ok" dot size="sm">
                {t.live}
              </Chip>
            )}
            {fix.acc > 0 ? (
              <Chip size="sm" tone="neutral">
                {t.accuracy(Math.round(fix.acc))}
              </Chip>
            ) : null}
            {fix.battery !== undefined ? (
              <Chip size="sm" tone={fix.battery <= 15 ? 'warn' : 'neutral'} icon={<BatteryMedium size={14} />}>
                {t.battery(Math.round(fix.battery))}
              </Chip>
            ) : null}
          </div>
        ) : null}
      </div>

      {friend.status === 'pending_in' ? (
        <div className="fr-pending">
          <p className="t-callout t-2">{t.pendingIn}</p>
          <div className="fr-pending__actions">
            <Button variant="secondary" icon={<X size={18} />} disabled={busy !== null} onClick={() => void respond(false)}>
              {t.decline}
            </Button>
            <Button icon={<Check size={18} />} busy={busy === 'respond'} onClick={() => void respond(true)}>
              {t.accept}
            </Button>
          </div>
        </div>
      ) : friend.status === 'pending_out' ? (
        <div className="fr-pending">
          <p className="t-callout t-2">{t.pendingOut}</p>
          <Button variant="secondary" icon={<X size={18} />} busy={busy === 'remove'} onClick={() => void remove()}>
            {t.cancelRequest}
          </Button>
        </div>
      ) : (
        <>
          <div className="fr-actions-grid">
            <Action icon={<MessageCircle size={22} />} label={t.message} busy={busy === 'chat'} onPress={() => void message()} />
            <Action icon={<Phone size={22} />} label={t.audio} disabled={link === 'offline'} onPress={() => call('audio')} />
            <Action icon={<Video size={22} />} label={t.video} disabled={link === 'offline'} onPress={() => call('video')} />
            <Action icon={<Navigation size={22} />} label={t.route} tone="accent" disabled={!fix} onPress={takeMeThere} />
          </div>
          {/* The short tile label cannot carry the reason; it goes underneath. */}
          {!fix ? <p className="fr-actions-note t-footnote t-3">{t.noRouteBody}</p> : null}

          <Section>
            {confirm ? (
              <div className="fr-confirm" role="alertdialog" aria-label={t.removeConfirm(p.name)}>
                <p className="t-headline">{t.removeConfirm(p.name)}</p>
                <p className="t-footnote t-2">{t.removeBody}</p>
                <div className="fr-confirm__actions">
                  <Button variant="secondary" disabled={busy === 'remove'} onClick={() => setConfirm(false)}>
                    {t.cancel}
                  </Button>
                  <Button variant="destructive" icon={<Trash2 size={18} />} busy={busy === 'remove'} onClick={() => void remove()}>
                    {t.remove}
                  </Button>
                </div>
              </div>
            ) : (
              <ListRow tone="destructive" title={t.remove} leading={<Trash2 size={20} />} onPress={() => setConfirm(true)} />
            )}
          </Section>
        </>
      )}
    </Sheet>
  );
}
