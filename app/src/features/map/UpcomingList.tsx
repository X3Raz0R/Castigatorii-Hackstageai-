import type { upcoming } from '@/data';

/** Local calendar day, YYYY-MM-DD. */
export function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const day = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'short' });

/** The next events NIBIRU has announced. */
export function UpcomingList({ events }: { events: ReturnType<typeof upcoming> }) {
  if (events.length === 0) return null;
  return (
    <section className="mp-block">
      <h3 className="t-headline">Urmează în 2027</h3>
      <ul className="mp-sets">
        {events.map((e) => (
          <li key={e.date + e.name}>
            <span className="t-footnote t-2 t-num mp-sets__time">{day.format(new Date(`${e.date}T12:00`))}</span>
            <span>
              <span className="t-body">{e.name}</span>
              {e.artists ? <span className="t-footnote t-2 mp-sets__more">{e.artists}</span> : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
