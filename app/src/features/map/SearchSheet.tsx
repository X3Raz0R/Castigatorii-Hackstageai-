import { useMemo, useState } from 'react';
import { CircleDashed, MicVocal, Search } from 'lucide-react';
import { upcoming } from '@/data';
import { formatDistance } from '@/lib/geo';
import { useUi } from '@/state/ui';
import { Chip, ListRow, Sheet, TextField } from '@/ui';
import { CATEGORY, CategoryDot } from './categories';
import { mySpot } from './places';
import { search } from './search';
import type { Filter } from './search';
import { UpcomingList, today } from './UpcomingList';

const FILTERS: Filter[] = ['food', 'drinks', 'coffee', 'fun', 'wc', 'stage', 'gate', 'shop', 'topup', 'medical', 'services'];
const nameOf = (f: Filter): string => (f === 'stage' ? 'Scene' : f === 'gate' ? 'Portaluri' : CATEGORY[f].name);
const DETENTS = ['58%', '92%'] as const;
/** Nothing asked yet: only what is close. */
const FIRST = 20;

/** `filter` stays on the map after the sheet closes: only those pins show. */
export function SearchSheet({ filter, onFilter, onClose }: { filter: Filter | null; onFilter(f: Filter | null): void; onClose(): void }) {
  const [query, setQuery] = useState('');
  const hits = useMemo(() => search(query, filter), [query, filter]);
  // The one that is on comes first when the sheet opens; it does not jump while choosing.
  const [filters] = useState(() => (filter ? [filter, ...FILTERS.filter((f) => f !== filter)] : FILTERS));
  const browsing = !query && !filter;
  return (
    <Sheet
      ariaLabel="Caută la festival"
      detents={DETENTS}
      onClose={onClose}
      padded={false}
      header={
        <div className="mp-search">
          <TextField value={query} onChange={setQuery} ariaLabel="Caută" placeholder="Caută scene, mâncare, baruri" icon={<Search size={18} strokeWidth={2} />} shape="pill" type="search" clearable enterKeyHint="search" />
          <div className="mp-chips" data-sheet-no-drag="">
            {filters.map((f) => (
              <Chip key={f} selected={f === filter} onPress={() => onFilter(f === filter ? null : f)}>
                {nameOf(f)}
              </Chip>
            ))}
          </div>
        </div>
      }
    >
      <div className="mp-results">
        {hits.slice(0, browsing ? FIRST : undefined).map((h) => (
          <ListRow
            key={`${h.target.kind}:${h.target.id}`}
            leading={
              h.kind === 'stage' || h.kind === 'gate' ? (
                <span className="mp-dot mp-dot--own">{h.kind === 'stage' ? <MicVocal size={18} strokeWidth={2.2} /> : <CircleDashed size={18} strokeWidth={2.2} />}</span>
              ) : (
                <CategoryDot category={h.kind} size={30} />
              )
            }
            title={h.name}
            subtitle={nameOf(h.kind)}
            value={formatDistance(h.metres, 'ro')}
            chevron={false}
            onPress={() => {
              onClose();
              useUi.getState().open({ kind: 'place', place: h.target.kind === 'gate' ? 'gate' : 'stage', id: h.target.id });
            }}
          />
        ))}
        {hits.length === 0 ? <p className="t-body t-2 mp-none">Nimic cu numele ăsta la NIBIRU.</p> : null}
        {browsing ? <UpcomingList events={upcoming(today(), 5)} /> : null}
        <p className="t-footnote t-2 mp-credit">
          {mySpot().simulated ? 'Distanțe în linie dreaptă, de la o poziție simulată. ' : 'Distanțe în linie dreaptă. '}
          Harta sezonului 2026. © OpenStreetMap contributors
        </p>
      </div>
    </Sheet>
  );
}
