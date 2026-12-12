import { useCallback, useMemo } from 'react';
import type { Shot, Target } from '@shared/v2';
import { UserRoundPlus } from 'lucide-react';
import { targetName, useCrew } from '@/state/crew';
import { useGuest } from '@/state/guest';
import { inAlbum, useShots } from '@/state/shots';
import { useUi } from '@/state/ui';
import { Button, EmptyState, IconButton, Screen } from '@/ui';
import { clock, countRo, dayLabel, groupByHour } from './layout';
import { ShotGrid } from './ShotGrid';
import './albums.css';

function parseAlbum(albumId: string): Target {
  if (albumId.startsWith('group:')) return { kind: 'group', id: albumId.slice('group:'.length) };
  if (albumId.startsWith('person:')) return { kind: 'person', id: albumId.slice('person:'.length) };
  return { kind: 'me' };
}

export function AlbumScreen({ albumId }: { albumId: string }) {
  const { open, closeAll } = useUi.getState();
  const target = useMemo(() => parseAlbum(albumId), [albumId]);
  const myId = useGuest((s) => s.me.id);
  const all = useShots((s) => s.shots);
  const group = useCrew((s) => (target.kind === 'group' ? s.groups.find((g) => g.id === target.id) : undefined));
  const name = useCrew((s) => (target.kind === 'me' ? 'Ale mele' : targetName(target, s)));

  const shots = useMemo(() => all.filter((s) => inAlbum(s, albumId, myId)), [all, albumId, myId]);
  const hours = useMemo(() => groupByHour(shots), [shots]);
  const ids = useMemo(() => hours.flatMap((h) => h.shots.map((s) => s.id)), [hours]);
  const openShot = useCallback((shot: Shot) => open({ kind: 'viewer', shotIds: ids, index: ids.indexOf(shot.id) }), [ids, open]);

  const facts = [shots.length ? countRo(shots.length, 'poză', 'poze') : '', group ? countRo(group.memberIds.length, 'om', 'oameni') : ''].filter(Boolean).join(', ');

  return (
    <Screen
      title={name}
      subtitle={facts || undefined}
      right={
        group && !group.sample ? (
          <IconButton label="Invită în grup" variant="plain" onClick={() => open({ kind: 'invite', groupId: group.id })}>
            <UserRoundPlus size={24} strokeWidth={1.8} />
          </IconButton>
        ) : undefined
      }
    >
      {shots.length === 0 ? (
        <EmptyState
          title="Nicio poză aici"
          body={target.kind === 'me' ? 'Pozele tale apar aici imediat ce le faci.' : `Fă o poză pentru ${name} și o văd toți cei de aici.`}
          action={
            <Button
              size="lg"
              onClick={() => {
                useCrew.getState().setTarget(target);
                closeAll();
                useUi.getState().setFace('camera');
              }}
            >
              Fă prima poză
            </Button>
          }
        />
      ) : (
        hours.map((h, i) => (
          <section key={h.key} className="al-hour">
            <h2 className="al-hour__head">
              {h.newDay ? <span className="t-headline">{dayLabel(h.at)}</span> : null}
              <span className="t-footnote t-num al-hour__time">{clock(h.at)}</span>
            </h2>
            <ShotGrid shots={h.shots} seed={i} onOpen={openShot} />
          </section>
        ))
      )}
    </Screen>
  );
}
