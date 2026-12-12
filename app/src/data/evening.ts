/**
 * The real NIBIRU programme of one evening, and what is announced for 2027. Generated from
 * docs/nibiru/programme.json (published times, sources listed there). Stage ids as in stages.ts.
 */
export interface FestivalSet {
  stageId: string;
  artist: string;
  /** Local time, HH:MM; before noon = after midnight of the same evening. */
  start: string;
  end: string;
}

export const EVENING = { date: '2026-08-27', label: '27 august 2026' } as const;

// prettier-ignore
export const EVENING_SETS: readonly FestivalSet[] = [
  { stageId: 'main', artist: 'Albwho', start: '23:00', end: '23:45' },
  { stageId: 'main', artist: 'Dirty Nano', start: '23:45', end: '00:30' },
  { stageId: 'main', artist: 'Steve Aoki', start: '00:45', end: '02:15' },
  { stageId: 'main', artist: 'Goldcher', start: '02:15', end: '03:00' },
  { stageId: 'main', artist: 'Pado Belu B2B Deny', start: '03:00', end: '03:45' },
  { stageId: 'essence', artist: 'Theo Rose', start: '23:00', end: '23:25' },
  { stageId: 'essence', artist: 'Irina Rimes', start: '23:55', end: '00:30' },
  { stageId: 'garden', artist: 'Vanilla', start: '22:30', end: '23:05' },
  { stageId: 'garden', artist: 'Jean de la Craiova', start: '00:15', end: '01:15' },
  { stageId: 'space', artist: 'Film «Teambuilding 2»', start: '20:30', end: '22:30' },
  { stageId: 'space', artist: 'Tussin', start: '01:00', end: '02:00' },
];

/** An announced 2027 event: [date, name, artists, stage id or '' when no stage is published]. */
type Row = [date: string, name: string, artists: string, stageId: string];

// prettier-ignore
const ROWS: Row[] = [
  ['2027-06-24', 'BDLP', '', 'garden'],
  ['2027-06-24', 'Irina Rimes', '', 'essence'],
  ['2027-06-25', 'Luis Gabriel', '', 'garden'],
  ['2027-06-26', 'Iuly Neamțu', '', 'garden'],
  ['2027-06-27', 'Alex Velea', '', 'essence'],
  ['2027-06-27', 'Tzancă Uraganu', '', 'garden'],
  ['2027-06-28', 'Smiley', '', 'essence'],
  ['2027-06-29', 'Balkan Fire', 'Leo de la Roșiori', 'main'],
  ['2027-06-30', 'Theo Rose', '', 'essence'],
  ['2027-07-01', 'Irina Rimes', '', 'essence'],
  ['2027-07-01', 'Luis Gabriel', '', 'garden'],
  ['2027-07-02', 'Tzancă Uraganu', '', 'garden'],
  ['2027-07-04', 'Alex Velea', '', 'essence'],
  ['2027-07-04', 'BDLP', '', 'garden'],
  ['2027-07-04', 'Iuly Neamțu', '', 'garden'],
  ['2027-07-05', 'Smiley', '', 'essence'],
  ['2027-07-07', 'Beach, Please! 2027', 'Lil Uzi Vert, Yeat, Swae Lee, Trippie Redd, Ken Carson', ''],
  ['2027-07-14', 'Theo Rose', '', 'essence'],
  ['2027-07-14', 'Tzancă Uraganu', '', 'garden'],
  ['2027-07-15', 'Galaxia Festival 2027', 'Becky G, Lucenzo', 'main'],
  ['2027-07-15', 'Irina Rimes', '', 'essence'],
  ['2027-07-15', 'Iuly Neamțu', '', 'garden'],
  ['2027-07-16', 'BDLP', '', 'garden'],
  ['2027-07-16', 'Costel Biju', '', 'garden'],
  ['2027-07-18', 'Alex Velea', '', 'essence'],
  ['2027-07-19', 'Alex Botea', '', 'garden'],
  ['2027-07-19', 'Smiley', '', 'essence'],
  ['2027-07-20', 'Luis Gabriel', '', 'garden'],
  ['2027-07-21', 'Theo Rose', '', 'essence'],
  ['2027-07-22', 'BDLP', '', 'garden'],
  ['2027-07-22', 'Irina Rimes', '', 'essence'],
  ['2027-07-22', 'Nebula X Festival 2027', '', 'main'],
  ['2027-07-23', 'Iuly Neamțu', '', 'garden'],
  ['2027-07-24', 'Costel Biju', '', 'garden'],
  ['2027-07-25', 'Alex Velea', '', 'essence'],
  ['2027-07-26', 'Smiley', '', 'essence'],
  ['2027-07-26', 'Tzancă Uraganu', '', 'garden'],
  ['2027-07-27', 'BDLP', '', 'garden'],
  ['2027-07-28', 'Luis Gabriel', '', 'garden'],
  ['2027-07-28', 'Theo Rose', '', 'essence'],
  ['2027-07-29', 'Irina Rimes', '', 'essence'],
  ['2027-07-30', 'Balkan Fire', 'Leo de la Roșiori', 'main'],
  ['2027-07-30', 'Iuly Neamțu', '', 'garden'],
  ['2027-07-31', 'Rock Days 2027', 'Europe, Alternosfera, Bosquito, Cargo, IRIS, Phoenix, Vița de Vie', 'main'],
  ['2027-08-01', 'Alex Velea', '', 'essence'],
  ['2027-08-01', 'Tzancă Uraganu', '', 'garden'],
  ['2027-08-02', 'Alex Botea', '', 'garden'],
  ['2027-08-02', 'BDLP', '', 'garden'],
  ['2027-08-02', 'Smiley', '', 'essence'],
  ['2027-08-03', 'Iuly Neamțu', '', 'garden'],
  ['2027-08-04', 'Luis Gabriel', '', 'garden'],
  ['2027-08-04', 'Theo Rose', '', 'essence'],
  ['2027-08-05', 'Irina Rimes', '', 'essence'],
  ['2027-08-06', 'BDLP', '', 'garden'],
  ['2027-08-06', 'Costel Biju', '', 'garden'],
  ['2027-08-06', 'K-Pop Days 2027', '', 'main'],
  ['2027-08-09', 'BDLP', '', 'garden'],
  ['2027-08-09', 'Smiley', '', 'essence'],
  ['2027-08-10', 'Luis Gabriel', '', 'garden'],
  ['2027-08-11', 'Iuly Neamțu', '', 'garden'],
  ['2027-08-11', 'Theo Rose', '', 'essence'],
  ['2027-08-12', 'Alex Botea', '', 'garden'],
  ['2027-08-12', 'Irina Rimes', '', 'essence'],
  ['2027-08-13', 'BDLP', '', 'garden'],
  ['2027-08-13', 'STARDUST 2027', '2 Unlimited, ATC, C-Block, Haddaway, Nana', 'main'],
  ['2027-08-14', 'Costel Biju', '', 'garden'],
  ['2027-08-14', 'Luis Gabriel', '', 'garden'],
  ['2027-08-15', 'Alex Velea', '', 'essence'],
  ['2027-08-15', 'Iuly Neamțu', '', 'garden'],
  ['2027-08-16', 'Smiley', '', 'essence'],
  ['2027-08-16', 'Tzancă Uraganu', '', 'garden'],
  ['2027-08-18', 'BDLP', '', 'garden'],
  ['2027-08-18', 'Theo Rose', '', 'essence'],
  ['2027-08-19', 'Balkan Fire', 'Leo de la Roșiori', 'main'],
  ['2027-08-19', 'Irina Rimes', '', 'essence'],
  ['2027-08-20', 'Iuly Neamțu', '', 'garden'],
  ['2027-08-21', 'Luis Gabriel', '', 'garden'],
  ['2027-08-22', 'Alex Velea', '', 'essence'],
  ['2027-08-22', 'BDLP', '', 'garden'],
  ['2027-08-23', 'Smiley', '', 'essence'],
  ['2027-08-23', 'Tzancă Uraganu', '', 'garden'],
  ['2027-08-24', 'Alex Botea', '', 'garden'],
  ['2027-08-24', 'Popcorn Days 2027', 'Alexandra Stan, INNA', 'main'],
  ['2027-08-25', 'Theo Rose', '', 'essence'],
  ['2027-08-26', 'Irina Rimes', '', 'essence'],
  ['2027-08-27', 'BDLP', '', 'garden'],
  ['2027-08-27', 'RETROGRADE 2027', 'Robin Thicke', 'main'],
  ['2027-08-28', 'Iuly Neamțu', '', 'garden'],
  ['2027-08-29', 'Alex Velea', '', 'essence'],
  ['2027-08-29', 'Costel Biju', '', 'garden'],
  ['2027-08-30', 'Luis Gabriel', '', 'garden'],
  ['2027-08-30', 'Smiley', '', 'essence'],
  ['2027-09-01', 'BDLP', '', 'garden'],
  ['2027-09-01', 'Theo Rose', '', 'essence'],
  ['2027-09-02', 'Alex Botea', '', 'garden'],
  ['2027-09-02', 'Irina Rimes', '', 'essence'],
  ['2027-09-03', 'Iuly Neamțu', '', 'garden'],
  ['2027-09-05', 'Alex Velea', '', 'essence'],
];

export interface Upcoming {
  date: string;
  name: string;
  artists: string;
  /** Null when its stage is not published. */
  stageId: string | null;
}

export const SEASON_2027: readonly Upcoming[] = ROWS.map(([date, name, artists, stageId]) => ({ date, name, artists, stageId: stageId || null }));
