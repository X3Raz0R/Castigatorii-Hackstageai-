import { useState } from 'react';
import type { ReactNode } from 'react';
import { DoorOpen, LocateFixed, Music } from 'lucide-react';
import type { LngLat, MessageBody } from '@shared/contracts';
import { gatesOf, nowPlaying, stagesOf, useVenuesRevision } from '@/data';
import { useStrings } from '@/lib/i18n';
import { useChat } from '@/state/chat';
import { useFriends } from '@/state/friends';
import { useMap } from '@/state/map';
import { useSession } from '@/state/session';
import { useUi } from '@/state/ui';
import { ListRow, Section, Sheet, Spinner, haptic } from '@/ui';
import { strings } from './strings';
import { firstName } from './timeline';

export interface SharePinSheetProps {
  convId: string;
  onClose(): void;
}

/** A fix older than this is where I was, not where I am. */
const FRESH_FIX_MS = 2 * 60_000;
const LOCATE_TIMEOUT_MS = 10_000;

interface Spot {
  position: LngLat;
  acc: number;
}

/** One-shot position for when the location feature has no recent fix yet. */
function locateOnce(): Promise<Spot> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('unsupported'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ position: [pos.coords.longitude, pos.coords.latitude], acc: pos.coords.accuracy }),
      (err) => reject(err),
      { enableHighAccuracy: true, timeout: LOCATE_TIMEOUT_MS, maximumAge: 30_000 },
    );
  });
}

function Tile({ color, children }: { color: string; children: ReactNode }) {
  return (
    <span className="chat-new__tile" style={{ background: 'var(--fill-3)', color }}>
      {children}
    </span>
  );
}

/** The "+" menu: send where I am, or a stage or gate, as a pin friends can walk to. */
export function SharePinSheet({ convId, onClose }: SharePinSheetProps) {
  const t = useStrings(strings);
  // Hackstage geometry moves when the venue is anchored to the phone.
  useVenuesRevision();
  const venueId = useMap((s) => s.venueId);
  const myFix = useFriends((s) => s.myFix);
  const me = useSession((s) => s.me);
  const [locating, setLocating] = useState(false);

  const stages = stagesOf(venueId);
  const gates = gatesOf(venueId);
  const fresh = myFix && Date.now() - myFix.ts < FRESH_FIX_MS ? myFix : null;

  const send = (pin: Omit<Extract<MessageBody, { kind: 'pin' }>, 'kind' | 'venueId'>): void => {
    useChat.getState().send(convId, { kind: 'pin', venueId, ...pin });
    haptic('success');
    onClose();
  };

  const sendMine = async (): Promise<void> => {
    if (locating) return;
    const label = t.myLocationLabel(firstName(me?.name ?? '') || t.you);
    if (fresh) {
      send({ lat: fresh.lat, lng: fresh.lng, label });
      return;
    }
    setLocating(true);
    try {
      const spot = await locateOnce();
      send({ lat: spot.position[1], lng: spot.position[0], label });
    } catch (err) {
      // GeolocationPositionError.PERMISSION_DENIED === 1
      const denied = typeof err === 'object' && err !== null && 'code' in err && err.code === 1;
      // Better an older position than none, as long as there is one.
      if (!denied && myFix) send({ lat: myFix.lat, lng: myFix.lng, label });
      else useUi.getState().toast(denied ? t.locationDenied : t.locationFailed, denied ? 'warn' : 'error');
    } finally {
      setLocating(false);
    }
  };

  return (
    <Sheet detents={['60%', '92%']} onClose={onClose} title={t.shareTitle} subtitle={t.shareSubtitle}>
      <div className="chat-new">
      <Section>
        <ListRow
          leading={
            <Tile color="var(--me)">
              <LocateFixed />
            </Tile>
          }
          title={t.myLocation}
          subtitle={fresh ? t.myLocationAccuracy(Math.max(1, Math.round(fresh.acc))) : t.myLocationFinding}
          chevron={false}
          onPress={() => void sendMine()}
          value={locating ? <Spinner size={18} /> : undefined}
        />
      </Section>

      {stages.length > 0 ? (
        <Section title={t.stages}>
          {stages.map((stage) => {
            const on = nowPlaying(stage.id);
            return (
              <ListRow
                key={stage.id}
                leading={
                  <Tile color={stage.color}>
                    <Music />
                  </Tile>
                }
                title={stage.name}
                subtitle={on ? t.nowOnStage(on.artist.name) : undefined}
                chevron={false}
                onPress={() =>
                  send({ lat: stage.position[1], lng: stage.position[0], label: stage.name, poiId: stage.id })
                }
              />
            );
          })}
        </Section>
      ) : null}

      {gates.length > 0 ? (
        <Section title={t.gates}>
          {gates.map((gate) => (
            <ListRow
              key={gate.id}
              leading={
                <Tile color={gate.color}>
                  <DoorOpen />
                </Tile>
              }
              title={gate.name}
              subtitle={gate.subtitle}
              chevron={false}
              onPress={() => send({ lat: gate.position[1], lng: gate.position[0], label: gate.name, poiId: gate.id })}
            />
          ))}
        </Section>
      ) : null}
      </div>
    </Sheet>
  );
}
