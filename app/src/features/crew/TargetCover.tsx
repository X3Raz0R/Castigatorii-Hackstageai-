import { useMemo } from 'react';
import { targetKey } from '@shared/v2';
import type { Guest, Target } from '@shared/v2';
import { UserRound } from 'lucide-react';
import { ShotImage } from '@/features/albums/ShotImage';
import { useCrew } from '@/state/crew';
import { useGuest } from '@/state/guest';
import { inAlbum, useShots } from '@/state/shots';
import { cx } from '@/ui';
import './crew.css';

/** Members I can name, me first. */
export function useMembers(groupId: string): Guest[] {
  const group = useCrew((s) => s.groups.find((g) => g.id === groupId));
  const people = useCrew((s) => s.people);
  const me = useGuest((s) => s.me);
  return useMemo(() => {
    const ids = group?.memberIds ?? [];
    const others = ids.filter((id) => id !== me.id).map((id) => people[id] ?? { id, name: '', hue: 0 });
    return ids.includes(me.id) ? [me, ...others] : others;
  }, [group, people, me]);
}

function Face({ guest }: { guest: Guest }) {
  return (
    <span className={cx('cw-face', !guest.name && 'is-unnamed')} style={{ '--h': guest.hue } as React.CSSProperties}>
      {guest.name ? (Array.from(guest.name.trim())[0] ?? '').toUpperCase() : <UserRound strokeWidth={1.8} />}
    </span>
  );
}

/** Square picture of a target: its latest photos, or its people while it has none. Fills its parent. */
export function TargetCover({ target }: { target: Target }) {
  const me = useGuest((s) => s.me);
  const person = useCrew((s) => (target.kind === 'person' ? s.people[target.id] : undefined));
  const members = useMembers(target.kind === 'group' ? target.id : '');
  const shots = useShots((s) => s.shots);
  const key = targetKey(target);
  const photos = useMemo(
    () => (target.kind === 'group' ? shots.filter((s) => inAlbum(s, key, me.id)).slice(0, 4) : []),
    [shots, key, me.id],
  );

  if (target.kind === 'me') return <Face guest={me} />;
  if (target.kind === 'person') return <Face guest={person ?? { id: target.id, name: '', hue: 0 }} />;
  if (photos.length) {
    const n = photos.length === 3 ? 2 : photos.length;
    return (
      <span className={`cw-collage cw-collage--${n}`}>
        {photos.slice(0, n).map((s) => (
          <ShotImage key={s.id} shot={s} />
        ))}
      </span>
    );
  }
  const faces = members.slice(0, members.length === 3 ? 2 : 4);
  return (
    <span className={`cw-collage cw-collage--${Math.max(1, faces.length)}`}>
      {faces.map((g) => (
        <Face key={g.id} guest={g} />
      ))}
    </span>
  );
}

export function RoundFace({ guest, size }: { guest: Guest; size: number }) {
  return (
    <span className="cw-round" style={{ width: size, height: size, fontSize: size * 0.28 }}>
      <Face guest={guest} />
    </span>
  );
}

/** Two overlapping people at most: a third would cover the initials. */
export function AvatarStack({ guests }: { guests: readonly Guest[] }) {
  return (
    <span className="cw-stack" aria-hidden="true">
      {guests.slice(0, 2).map((g) => (
        <RoundFace key={g.id} guest={g} size={guests.length > 1 ? 32 : 40} />
      ))}
    </span>
  );
}
