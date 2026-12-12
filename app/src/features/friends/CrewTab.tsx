import { useState } from 'react';
import { Check, Contact, Hash, LocateFixed, QrCode, UserPlus, Users, WifiOff, X } from 'lucide-react';
import type { Friend, UserId } from '@shared/contracts';
import { errorCode } from '@/features/onboarding/net';
import { useStrings } from '@/lib/i18n';
import { useFriends } from '@/state/friends';
import { useLink } from '@/state/link';
import { useUi } from '@/state/ui';
import { Avatar, Button, EmptyState, IconButton, ListRow, Screen, Section, cx, haptic } from '@/ui';
import { DirectionArrow, HERE_M, useRowStatus } from './parts';
import { strings } from './strings';
import { useCrew } from './useCrew';
import type { CrewRow } from './useCrew';
import './friends.css';

const openAdd = () => useUi.getState().open({ kind: 'addFriend' });
const openFriend = (userId: UserId) => useUi.getState().open({ kind: 'friend', userId });

function FriendRow({ row, heading, now }: { row: CrewRow; heading: number | null; now: number }) {
  const status = useRowStatus(row, now);
  const p = row.friend.profile;
  const showArrow = row.reach !== null && row.distance !== null && row.distance >= HERE_M;
  return (
    <ListRow
      leading={<Avatar name={p.name} photo={p.photo} hue={p.hue} size="md" status={row.fix ? (row.stale ? 'stale' : 'online') : 'none'} ring />}
      title={p.name}
      subtitle={<span className={cx('fr-status', `fr-status--${status.tone}`)}>{status.text}</span>}
      // In `value`, not `trailing`, so the row stays one real button.
      value={
        showArrow && row.reach ? (
          <DirectionArrow bearing={row.reach.bearing} heading={heading} className={cx(row.stale && 'is-stale')} />
        ) : undefined
      }
      chevron={!showArrow}
      onPress={() => openFriend(p.id)}
      className="fr-row"
    />
  );
}

/** Accept / decline with a busy state per row and the error surfaced as a toast. */
function useRespond() {
  const t = useStrings(strings);
  const [busy, setBusy] = useState<{ id: UserId; action: 'accept' | 'decline' | 'cancel' } | null>(null);

  const run = async (friend: Friend, action: 'accept' | 'decline' | 'cancel') => {
    if (busy) return;
    setBusy({ id: friend.profile.id, action });
    try {
      if (action === 'cancel') await useFriends.getState().remove(friend.profile.id);
      else await useFriends.getState().respond(friend.profile.id, action === 'accept');
      if (action === 'accept') {
        haptic('success');
        useUi.getState().toast(t.nowFriends(friend.profile.name), 'ok');
      }
    } catch (err) {
      haptic('error');
      useUi.getState().toast(errorCode(err) === 'offline' ? t.errors.offline : t.responseFailed, 'warn');
    } finally {
      setBusy(null);
    }
  };
  return { busy, run };
}

function HowTo() {
  const t = useStrings(strings);
  const items = [
    { icon: <QrCode size={20} />, ...t.how.scan },
    { icon: <Hash size={20} />, ...t.how.id },
    { icon: <Contact size={20} />, ...t.how.contacts },
  ];
  return (
    <ul className="fr-how">
      {items.map((item) => (
        <li key={item.title} className="fr-how__item">
          <span className="fr-how__icon" aria-hidden="true">
            {item.icon}
          </span>
          <span className="fr-how__text">
            <span className="t-headline">{item.title}</span>
            <span className="t-footnote t-2">{item.body}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function CrewTab() {
  const t = useStrings(strings);
  const { accepted, incoming, outgoing, myFix, heading, now } = useCrew();
  const loading = useFriends((s) => s.loading);
  const error = useFriends((s) => s.error);
  const link = useLink((s) => s.status);
  const { busy, run } = useRespond();
  const total = accepted.length + incoming.length + outgoing.length;

  const addButton = (
    <IconButton label={t.addFriend} variant="accent" onClick={openAdd}>
      <UserPlus size={20} strokeWidth={2.2} />
    </IconButton>
  );

  if (total === 0) {
    return (
      <Screen title={t.crew} right={addButton}>
        {loading ? (
          <EmptyState busy title={t.loading} />
        ) : error ? (
          <EmptyState
            tone={link === 'offline' ? 'offline' : 'error'}
            icon={link === 'offline' ? <WifiOff /> : <Users />}
            title={t.loadFailedTitle}
            body={t.loadFailedBody}
            action={
              <Button variant="secondary" onClick={() => void useFriends.getState().load()}>
                {t.retry}
              </Button>
            }
          />
        ) : (
          <div className="fr-empty">
            <EmptyState icon={<Users />} title={t.emptyTitle} body={t.emptyBody} compact />
            <HowTo />
            <Button block size="lg" icon={<UserPlus size={20} />} onClick={openAdd}>
              {t.addFriend}
            </Button>
          </div>
        )}
      </Screen>
    );
  }

  return (
    <Screen title={t.crew} right={addButton}>
      <div className="fr-crew">
        {link === 'offline' ? (
          <p className="fr-note t-footnote" role="status">
            <WifiOff size={16} aria-hidden="true" />
            <span>{t.offline}</span>
          </p>
        ) : !myFix && accepted.length > 0 ? (
          <p className="fr-note t-footnote" role="status">
            <LocateFixed size={16} aria-hidden="true" />
            <span>{t.waitingGps}</span>
          </p>
        ) : null}

        {incoming.length > 0 ? (
          <Section title={t.requests} action={<span className="fr-count t-num">{incoming.length}</span>}>
            {incoming.map((f) => {
              const p = f.profile;
              const mine = busy?.id === p.id;
              return (
                <ListRow
                  key={p.id}
                  leading={<Avatar name={p.name} photo={p.photo} hue={p.hue} size="md" ring />}
                  title={p.name}
                  subtitle={t.wantsToAdd}
                  trailing={
                    // The row itself opens the profile; keep taps on these buttons from reaching it.
                    <span className="fr-actions" onClick={(e) => e.stopPropagation()}>
                      <IconButton
                        label={t.decline}
                        size={36}
                        variant="filled"
                        busy={mine && busy?.action === 'decline'}
                        disabled={!!busy}
                        onClick={() => void run(f, 'decline')}
                      >
                        <X size={18} strokeWidth={2.4} />
                      </IconButton>
                      <Button
                        size="sm"
                        icon={<Check size={16} strokeWidth={2.6} />}
                        busy={mine && busy?.action === 'accept'}
                        disabled={!!busy && !mine}
                        onClick={() => void run(f, 'accept')}
                      >
                        {t.accept}
                      </Button>
                    </span>
                  }
                  onPress={() => openFriend(p.id)}
                />
              );
            })}
          </Section>
        ) : null}

        {accepted.length > 0 ? (
          <Section title={t.friends} action={<span className="fr-count t-num">{accepted.length}</span>}>
            {accepted.map((row) => (
              <FriendRow key={row.friend.profile.id} row={row} heading={heading} now={now} />
            ))}
          </Section>
        ) : (
          <Section variant="plain">
            <HowTo />
          </Section>
        )}

        {outgoing.length > 0 ? (
          <Section title={t.sent}>
            {outgoing.map((f) => {
              const p = f.profile;
              return (
                <ListRow
                  key={p.id}
                  leading={<Avatar name={p.name} photo={p.photo} hue={p.hue} size="md" />}
                  title={p.name}
                  subtitle={t.requested}
                  trailing={
                    <IconButton
                      label={t.cancelRequest}
                      size={36}
                      variant="plain"
                      busy={busy?.id === p.id}
                      disabled={!!busy}
                      onClick={() => void run(f, 'cancel')}
                    >
                      <X size={18} strokeWidth={2.4} />
                    </IconButton>
                  }
                />
              );
            })}
          </Section>
        ) : null}

        <Button block size="lg" variant="secondary" icon={<UserPlus size={20} />} onClick={openAdd}>
          {t.addFriend}
        </Button>
      </div>
    </Screen>
  );
}
