import { useEffect, useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { CircleAlert, Map as MapIcon, MessageCircle, Ticket, Users, WifiOff } from 'lucide-react';
import { CallHost } from '@/features/call/CallHost';
import { CallScreen } from '@/features/call/CallScreen';
import { ChatTab } from '@/features/chat/ChatTab';
import { ConversationScreen } from '@/features/chat/ConversationScreen';
import { SnapCamera } from '@/features/chat/SnapCamera';
import { AddFriendSheet } from '@/features/friends/AddFriendSheet';
import { CrewTab } from '@/features/friends/CrewTab';
import { FriendSheet } from '@/features/friends/FriendSheet';
import { LocationHost } from '@/features/location/LocationHost';
import { MapScreen } from '@/features/map/MapScreen';
import { Onboarding } from '@/features/onboarding/Onboarding';
import { GateSheet } from '@/features/portal/GateSheet';
import { PortalCallScreen } from '@/features/portal/PortalCallScreen';
import { SettingsSheet } from '@/features/settings/SettingsSheet';
import { PlayerHost } from '@/features/stage/PlayerHost';
import { StageCamScreen } from '@/features/stage/StageCamScreen';
import { StageSheet } from '@/features/stage/StageSheet';
import { TicketTab } from '@/features/ticket/TicketTab';
import { useStrings } from '@/lib/i18n';
import { useChat } from '@/state/chat';
import { useFriends } from '@/state/friends';
import { useLink } from '@/state/link';
import { useSession } from '@/state/session';
import { overlayKey, useUi, wireBackButton } from '@/state/ui';
import { wireDeepLinks } from '@/lib/deepLinks';
import type { Overlay, Tab } from '@/state/ui';
import {
  Avatar,
  Button,
  EmbeddedContext,
  EmptyState,
  ErrorBoundary,
  Sheet,
  TabBar,
  ToastHost,
  cx,
  formatBytes,
  spring,
  useViewportHeight,
} from '@/ui';
import type { TabBarItem } from '@/ui';
import { shellStrings } from '@/ui/strings';

const TABS: readonly Tab[] = ['map', 'chat', 'crew', 'ticket'];

function renderTab(tab: Tab): ReactNode {
  switch (tab) {
    case 'map':
      return <MapScreen />;
    case 'chat':
      return <ChatTab />;
    case 'crew':
      return <CrewTab />;
    case 'ticket':
      return <TicketTab />;
  }
}

function renderOverlay(o: Overlay): ReactNode {
  switch (o.kind) {
    case 'stage':
      return <StageSheet stageId={o.stageId} />;
    case 'gate':
      return <GateSheet gateId={o.gateId} />;
    case 'portalCall':
      return <PortalCallScreen gateId={o.gateId} />;
    case 'friend':
      return <FriendSheet userId={o.userId} />;
    case 'addFriend':
      return <AddFriendSheet />;
    case 'conversation':
      return <ConversationScreen convId={o.convId} />;
    case 'camera':
      return <SnapCamera convId={o.convId} />;
    case 'call':
      return <CallScreen />;
    case 'stageCam':
      return <StageCamScreen />;
    case 'settings':
      return <SettingsSheet />;
  }
}

/** A crashed tab shows a retry in place; the tab bar and the other tabs keep working. */
function TabCrash({ retry }: { retry: () => void }) {
  const t = useStrings(shellStrings);
  return (
    <EmptyState
      tone="error"
      icon={<CircleAlert />}
      title={t.crashTitle}
      body={t.crashBody}
      action={
        <Button variant="secondary" onClick={retry}>
          {t.retry}
        </Button>
      }
    />
  );
}

/** A crashed overlay becomes a small sheet that can be closed, so the stack never gets stuck. */
function OverlayCrash({ retry }: { retry: () => void }) {
  const t = useStrings(shellStrings);
  return (
    <Sheet ariaLabel={t.crashTitle}>
      <EmptyState
        compact
        tone="error"
        icon={<CircleAlert />}
        title={t.crashTitle}
        body={t.crashBody}
        action={
          <Button variant="secondary" onClick={retry}>
            {t.retry}
          </Button>
        }
      />
    </Sheet>
  );
}

function LinkChip() {
  const t = useStrings(shellStrings);
  const status = useLink((s) => s.status);
  const used = useLink((s) => s.usage.bytesUp + s.usage.bytesDown);
  const usedText = formatBytes(used);
  return (
    <button
      type="button"
      className={cx('nb-linkchip glass', `nb-linkchip--${status}`)}
      aria-label={t.linkAria(t.link[status], usedText)}
      onClick={() => useUi.getState().open({ kind: 'settings' })}
    >
      {status === 'offline' ? (
        <WifiOff className="nb-linkchip__icon" size={14} strokeWidth={2.4} aria-hidden="true" />
      ) : (
        <span className="nb-linkchip__dot" aria-hidden="true" />
      )}
      <span>{t.link[status]}</span>
      <span className="nb-linkchip__sep" aria-hidden="true" />
      <span className="nb-linkchip__bytes t-num">{usedText}</span>
    </button>
  );
}

function Shell() {
  const t = useStrings(shellStrings);
  const me = useSession((s) => s.me);
  const tab = useUi((s) => s.tab);
  const overlays = useUi((s) => s.overlays);
  const unread = useChat((s) => s.unread);
  const friends = useFriends((s) => s.friends);

  const unreadTotal = useMemo(() => Object.values(unread).reduce((sum, n) => sum + (n > 0 ? n : 0), 0), [unread]);
  const requests = useMemo(() => friends.filter((f) => f.status === 'pending_in').length, [friends]);

  const items = useMemo<TabBarItem<Tab>[]>(
    () => [
      { id: 'map', label: t.tabs.map, icon: <MapIcon strokeWidth={2.1} /> },
      { id: 'chat', label: t.tabs.chat, icon: <MessageCircle strokeWidth={2.1} />, badge: unreadTotal },
      { id: 'crew', label: t.tabs.crew, icon: <Users strokeWidth={2.1} />, badge: requests },
      { id: 'ticket', label: t.tabs.ticket, icon: <Ticket strokeWidth={2.1} /> },
    ],
    [t, unreadTotal, requests],
  );

  // The Android keyboard shrinks the WebView; a floating bar above it only gets in the way.
  const height = useViewportHeight();
  const tallest = useRef(height);
  if (height > tallest.current) tallest.current = height;
  const keyboardUp = tallest.current - height > 140;

  if (!me) return null;

  return (
    <div className="nb-app nb-app-enter">
      {TABS.map((id) => {
        const active = id === tab;
        return (
          <div key={id} className={cx('nb-tab', active && 'is-active')} inert={!active} aria-hidden={!active || undefined}>
            <ErrorBoundary name={`tab:${id}`} fallback={(retry) => <TabCrash retry={retry} />}>
              {id === 'map' ? (
                renderTab(id)
              ) : (
                <div className="nb-tab__inset">
                  <EmbeddedContext value={true}>{renderTab(id)}</EmbeddedContext>
                </div>
              )}
            </ErrorBoundary>
          </div>
        );
      })}

      <div className="nb-chrome">
        <motion.button
          type="button"
          className="nb-chrome__me"
          aria-label={t.openSettings}
          whileTap={{ scale: 0.92 }}
          transition={spring}
          onClick={() => useUi.getState().open({ kind: 'settings' })}
        >
          <Avatar name={me.name} photo={me.photo} hue={me.hue} size={44} ring />
        </motion.button>
        <LinkChip />
      </div>

      <div className={cx('nb-dock', keyboardUp && 'is-hidden')}>
        <TabBar items={items} value={tab} onChange={(next) => useUi.getState().setTab(next)} label={t.tabsLabel} />
      </div>

      {/* Hosts own background behaviour (GPS, ringing, audio); a crash there must stay silent. */}
      <ErrorBoundary name="host:location" fallback={() => null}>
        <LocationHost />
      </ErrorBoundary>
      <ErrorBoundary name="host:player" fallback={() => null}>
        <PlayerHost />
      </ErrorBoundary>
      <ErrorBoundary name="host:call" fallback={() => null}>
        <CallHost />
      </ErrorBoundary>

      <AnimatePresence>
        {overlays.map((o, i) => (
          // Index + identity: stable while the overlay stays in the stack, new when replaced.
          <ErrorBoundary key={`${i}:${overlayKey(o)}`} name={`overlay:${o.kind}`} fallback={(retry) => <OverlayCrash retry={retry} />}>
            {renderOverlay(o)}
          </ErrorBoundary>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function App() {
  const signedIn = useSession((s) => s.me !== null);

  useEffect(() => {
    wireBackButton();
    wireDeepLinks();
  }, []);

  // Signing out (from settings or anywhere else) must not leave overlays over the onboarding.
  useEffect(() => {
    if (signedIn) return;
    const ui = useUi.getState();
    ui.closeAll();
    ui.setTab('map');
  }, [signedIn]);

  return (
    <MotionConfig reducedMotion="user" transition={spring}>
      {signedIn ? (
        <Shell />
      ) : (
        <ErrorBoundary name="onboarding" fallback={(retry) => <TabCrash retry={retry} />}>
          <Onboarding />
        </ErrorBoundary>
      )}
      <ToastHost />
    </MotionConfig>
  );
}
