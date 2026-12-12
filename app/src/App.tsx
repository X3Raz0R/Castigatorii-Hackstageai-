import { lazy, Suspense, useEffect } from 'react';
import type { ReactNode } from 'react';
import { AnimatePresence, MotionConfig } from 'motion/react';
import { AlbumScreen } from '@/features/albums/AlbumScreen';
import { AlbumsScreen } from '@/features/albums/AlbumsScreen';
import { SwipeScreen } from '@/features/albums/SwipeScreen';
import { ViewerScreen } from '@/features/albums/ViewerScreen';
import { CameraScreen } from '@/features/camera/CameraScreen';
import { ReviewScreen } from '@/features/camera/ReviewScreen';
import { InviteSheet } from '@/features/crew/InviteSheet';
import { MyCodeSheet } from '@/features/crew/MyCodeSheet';
import { NewGroupSheet } from '@/features/crew/NewGroupSheet';
import { ScanScreen } from '@/features/crew/ScanScreen';
import { TargetSheet } from '@/features/crew/TargetSheet';
import { GolfScreen } from '@/features/golf/GolfScreen';
import { FriendSheet } from '@/features/map/FriendSheet';
import { PlaceSheet } from '@/features/map/PlaceSheet';
import { ZoneSheet } from '@/features/map/ZoneSheet';
import { SettingsSheet } from '@/features/settings/SettingsSheet';
import { PortalLiveScreen } from '@/features/throw/PortalLiveScreen';
import { ThrowScreen } from '@/features/throw/ThrowScreen';
import { wireDeepLinks } from '@/lib/deepLinks';
import { startRelay } from '@/lib/relay';
import { CornerReveal } from '@/shell/CornerReveal';
import { overlayKey, useUi, wireBackButton } from '@/state/ui';
import type { Overlay } from '@/state/ui';
import { ErrorBoundary, ToastHost, spring } from '@/ui';

// The camera must be on screen first; the map (maplibre + three) loads right behind it.
const MapScreen = lazy(() => import('@/features/map/MapScreen').then((m) => ({ default: m.MapScreen })));

function renderOverlay(o: Overlay): ReactNode {
  switch (o.kind) {
    case 'target':
      return <TargetSheet />;
    case 'albums':
      return <AlbumsScreen />;
    case 'album':
      return <AlbumScreen albumId={o.albumId} />;
    case 'review':
      return <ReviewScreen shotId={o.shotId} />;
    case 'viewer':
      return <ViewerScreen shotIds={o.shotIds} index={o.index} />;
    case 'zone':
      return <ZoneSheet zoneId={o.zoneId} />;
    case 'place':
      return <PlaceSheet place={o.place} id={o.id} />;
    case 'friend':
      return <FriendSheet guestId={o.guestId} />;
    case 'throw':
      return <ThrowScreen shotId={o.shotId} gateId={o.gateId} />;
    case 'portalLive':
      return <PortalLiveScreen gateId={o.gateId} />;
    case 'golf':
      return <GolfScreen gateId={o.gateId} />;
    case 'swipe':
      return <SwipeScreen />;
    case 'myCode':
      return <MyCodeSheet />;
    case 'newGroup':
      return <NewGroupSheet />;
    case 'invite':
      return <InviteSheet groupId={o.groupId} />;
    case 'scan':
      return <ScanScreen />;
    case 'settings':
      return <SettingsSheet />;
  }
}

function Overlays() {
  const overlays = useUi((s) => s.overlays);
  return (
    <AnimatePresence>
      {overlays.map((o, i) => (
        <ErrorBoundary key={`${i}:${overlayKey(o)}`} name={`overlay:${o.kind}`} fallback={() => null}>
          {renderOverlay(o)}
        </ErrorBoundary>
      ))}
    </AnimatePresence>
  );
}

export function App() {
  const cameraActive = useUi((s) => s.face === 'camera' && s.overlays.length === 0);

  useEffect(() => {
    wireBackButton();
    wireDeepLinks();
    startRelay();
  }, []);

  return (
    <MotionConfig reducedMotion="user" transition={spring}>
      <div className="nb-app">
        <CornerReveal
          camera={
            <ErrorBoundary name="camera" fallback={() => null}>
              <CameraScreen active={cameraActive} />
            </ErrorBoundary>
          }
          map={
            <ErrorBoundary name="map" fallback={() => null}>
              <Suspense fallback={null}>
                <MapScreen />
              </Suspense>
            </ErrorBoundary>
          }
        />
        <Overlays />
      </div>
      <ToastHost />
    </MotionConfig>
  );
}
