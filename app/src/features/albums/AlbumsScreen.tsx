import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { targetKey } from '@shared/v2';
import type { Shot, Target } from '@shared/v2';
import { Plus } from 'lucide-react';
import { TargetCover } from '@/features/crew/TargetCover';
import { useCrew } from '@/state/crew';
import { useGuest } from '@/state/guest';
import { inAlbum, isUnseen, useShots } from '@/state/shots';
import { useUi } from '@/state/ui';
import { Button, EmptyState, IconButton, Screen, cx, haptic } from '@/ui';
import { countRo } from './layout';
import { ShotImage } from './ShotImage';
import './albums.css';

interface Album {
  target: Target;
  name: string;
  shots: Shot[];
}

/** My photos first, then groups, then people: photos lead, words follow. */
export function AlbumsScreen() {
  const { open, close } = useUi.getState();
  const myId = useGuest((s) => s.me.id);
  const shots = useShots((s) => s.shots);
  const sorted = useShots((s) => s.sorted);
  const groups = useCrew((s) => s.groups);
  const people = useCrew((s) => s.people);

  const { mine, crews, friends } = useMemo(() => {
    const album = (target: Target, name: string): Album => ({
      target,
      name,
      shots: shots.filter((s) => inAlbum(s, targetKey(target), myId)),
    });
    const newest = (a: Album, b: Album) => (b.shots[0]?.takenAt ?? 0) - (a.shots[0]?.takenAt ?? 0);
    return {
      mine: album({ kind: 'me' }, 'Ale mele'),
      crews: groups.map((g) => album({ kind: 'group', id: g.id }, g.name)).sort(newest),
      friends: Object.values(people)
        .map((p) => album({ kind: 'person', id: p.id }, p.name || 'Prieten'))
        .filter((a) => a.shots.length > 0)
        .sort(newest),
    };
  }, [shots, groups, people, myId]);

  const unseen = useMemo(() => shots.filter((s) => isUnseen(s, myId, sorted)), [shots, sorted, myId]);

  const empty = mine.shots.length === 0 && crews.length === 0 && friends.length === 0;

  return (
    <Screen
      title="Albume"
      right={
        <IconButton label="Grup nou" variant="plain" onClick={() => open({ kind: 'newGroup' })}>
          <Plus size={26} strokeWidth={2} />
        </IconButton>
      }
    >
      {empty ? (
        <EmptyState
          title="Încă nicio poză"
          body="Prima poză apare aici imediat ce o faci. Pentru poze cu prietenii, fă un grup."
          action={
            <Button size="lg" onClick={close}>
              Fă prima poză
            </Button>
          }
        />
      ) : (
        <div className="al-albums">
          {unseen.length ? <UnseenCover shots={unseen} /> : null}
          <Cover album={mine} className="al-cover--mine">
            {mine.shots.length ? <Mosaic shots={mine.shots} /> : <span className="al-cover__blank t-callout">Pozele tale vin aici</span>}
          </Cover>
          {crews.map((a, i) => (
            // An odd first one gets the whole width, the rest pair up.
            <Cover key={targetKey(a.target)} album={a} className={crews.length % 2 === 1 && i === 0 ? 'al-cover--wide' : 'al-cover--half'} />
          ))}
          {friends.map((a) => (
            <Cover key={targetKey(a.target)} album={a} className="al-cover--small" />
          ))}
        </div>
      )}
    </Screen>
  );
}

function Cover({ album, className, children }: { album: Album; className: string; children?: ReactNode }) {
  const n = album.shots.length;
  return (
    <button
      type="button"
      className={cx('al-cover', className)}
      onClick={() => {
        haptic('light');
        useUi.getState().open({ kind: 'album', albumId: targetKey(album.target) });
      }}
    >
      <span className="al-cover__art squircle">{children ?? (n ? <ShotImage shot={album.shots[0]} /> : <TargetCover target={album.target} />)}</span>
      <span className="al-cover__name truncate">{album.name}</span>
      <span className="al-cover__count t-footnote t-num">{n ? countRo(n, 'poză', 'poze') : 'Nicio poză încă'}</span>
    </button>
  );
}

/** One big photo and, when there are enough, two small ones beside it. */
function Mosaic({ shots }: { shots: Shot[] }) {
  if (shots.length < 3) return <ShotImage shot={shots[0]} />;
  return (
    <span className="al-mosaic">
      {shots.slice(0, 3).map((s) => (
        <ShotImage key={s.id} shot={s} />
      ))}
    </span>
  );
}

/** "Nevăzute": my "Doar eu" photos nobody else has seen yet. The screen's one pink accent lives here. */
function UnseenCover({ shots }: { shots: Shot[] }) {
  return (
    <button
      type="button"
      className="al-cover al-cover--unseen al-cover--mine"
      onClick={() => {
        haptic('light');
        useUi.getState().open({ kind: 'swipe' });
      }}
    >
      <span className="al-cover__art squircle">
        <span className="al-fan">
          {shots.slice(0, 3).map((s) => (
            <span key={s.id}>
              <ShotImage shot={s} />
            </span>
          ))}
        </span>
      </span>
      <span className="al-cover__name truncate">Nevăzute</span>
      <span className="al-cover__count t-footnote t-num">
        <span className="al-cover__pill">{countRo(shots.length, 'poză', 'poze')}</span>doar tu le-ai văzut
      </span>
    </button>
  );
}
