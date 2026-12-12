import { useEffect, useState } from 'react';
import { NIBIRU_CENTER } from '@/data';
import { ZONES, metresFrom, zoneAt } from '@/data/zones';
import { useCrew } from '@/state/crew';
import { Avatar, Button, Sheet } from '@/ui';
import { goThere, walkLine } from './go';
import { peopleOnMap, walkTo } from './places';
import { toLngLat } from './scene/layout';
import './map.css';

/** The zone they stand in, or the closest one. */
function whereabouts(at: [number, number]): string {
  const { east: x, north: y } = metresFrom(NIBIRU_CENTER, toLngLat(at));
  const zone = zoneAt(x, y);
  if (zone) return zone.name;
  const gap = (z: (typeof ZONES)[number]): number => Math.hypot(z.east - x, z.north - y);
  const near = ZONES.reduce((a, b) => (gap(b) < gap(a) ? b : a));
  return `Aproape de ${near.name}`;
}

function seen(at: number, now: number): string {
  const min = Math.round((now - at) / 60_000);
  return min < 1 ? 'Văzut acum' : min === 1 ? 'Văzut acum un minut' : `Văzut acum ${min} minute`;
}

export function FriendSheet({ guestId }: { guestId: string }) {
  const people = useCrew((s) => s.people);
  const locations = useCrew((s) => s.locations);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(t);
  }, []);

  const person = peopleOnMap(people, locations, now).find((p) => p.guest.id === guestId);
  const guest = person?.guest ?? people[guestId];
  const name = guest?.name || 'Prieten';
  const walk = person ? walkTo({ kind: 'friend', id: guestId }, now) : null;

  return (
    <Sheet
      ariaLabel={name}
      footer={
        walk ? (
          <Button size="lg" block onClick={() => goThere({ kind: 'friend', id: guestId })}>
            Du-mă acolo
          </Button>
        ) : undefined
      }
    >
      <div className="mp-who">
        <Avatar name={name} hue={guest?.hue} size={89} />
        <div>
          <h2 className="t-title">{name}</h2>
          {person && walk ? (
            <>
              <p className="t-body">{whereabouts(person.at(now))}</p>
              <p className="t-footnote t-2 t-num">{walkLine(walk)}</p>
              <p className="t-footnote t-2">
                {person.seenAt && !person.simulated ? seen(person.seenAt, now) : 'Poziția de pe hartă e simulată.'}
              </p>
            </>
          ) : (
            <p className="t-body t-2">Nu își arată locul acum.</p>
          )}
        </div>
      </div>
    </Sheet>
  );
}
