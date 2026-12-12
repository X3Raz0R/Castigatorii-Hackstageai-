import type { Dict } from '@/lib/i18n';

export interface MapStrings {
  venueSwitch: string;
  venueNibiru: string;
  venueHackstage: string;
  recenter: string;
  compass: string;
  waitingGpsTitle: string;
  waitingGpsBody: string;
  showNibiru: string;
  noGpsYet: string;
  tilesOffline: string;
  loading: string;
  mapFailedTitle: string;
  mapFailedBody: string;
  retry: string;
  routeTo: (label: string) => string;
  walk: (distance: string, minutes: number) => string;
  measuring: string;
  targetUnknown: string;
  fromGate: (gate: string) => string;
  cancelRoute: string;
  away: (distance: string) => string;
  switchToHackstage: string;
  switchToHackstageShort: string;
  arrived: (label: string) => string;
  tapToStop: string;
  crew: string;
  noLocation: string;
  addFriends: string;
  friendAria: (name: string, distance: string | null) => string;
}

const en: MapStrings = {
  venueSwitch: 'Venue',
  venueNibiru: 'Nibiru',
  venueHackstage: 'Hackstage',
  recenter: 'Show my location',
  compass: 'Point north',
  waitingGpsTitle: 'Waiting for GPS',
  waitingGpsBody: 'Hackstage builds itself around your first location fix. Near a window it takes a few seconds.',
  showNibiru: 'Show Nibiru',
  noGpsYet: 'No GPS fix yet',
  tilesOffline: 'Street map offline · demo layout',
  loading: 'Loading map',
  mapFailedTitle: 'The map could not start',
  mapFailedBody: 'This device could not open a 3D view.',
  retry: 'Try again',
  routeTo: (label) => `To ${label}`,
  walk: (distance, minutes) => `${distance} · ${minutes} min walk`,
  measuring: 'Finding the way…',
  targetUnknown: 'Location unknown',
  fromGate: (gate) => `from ${gate} gate`,
  cancelRoute: 'End route',
  away: (distance) => `You are ${distance} away`,
  switchToHackstage: 'Switch to Hackstage',
  switchToHackstageShort: 'Switch',
  arrived: (label) => `You made it to ${label}`,
  tapToStop: 'Tap the map to stop',
  crew: 'Your crew',
  noLocation: '—',
  addFriends: 'Add friends',
  friendAria: (name, distance) => (distance ? `${name}, ${distance} away` : `${name}, location unknown`),
};

const ro: MapStrings = {
  venueSwitch: 'Locație',
  venueNibiru: 'Nibiru',
  venueHackstage: 'Hackstage',
  recenter: 'Arată unde sunt',
  compass: 'Orientează spre nord',
  waitingGpsTitle: 'Așteptăm GPS-ul',
  waitingGpsBody: 'Hackstage se construiește în jurul primei tale locații. Lângă o fereastră durează câteva secunde.',
  showNibiru: 'Arată Nibiru',
  noGpsYet: 'Încă nu avem GPS',
  tilesOffline: 'Harta străzilor e offline · plan demo',
  loading: 'Se încarcă harta',
  mapFailedTitle: 'Harta nu a pornit',
  mapFailedBody: 'Dispozitivul nu a putut deschide vederea 3D.',
  retry: 'Încearcă din nou',
  routeTo: (label) => `Spre ${label}`,
  walk: (distance, minutes) => `${distance} · ${minutes} min pe jos`,
  measuring: 'Căutăm drumul…',
  targetUnknown: 'Locație necunoscută',
  fromGate: (gate) => `de la poarta ${gate}`,
  cancelRoute: 'Oprește traseul',
  away: (distance) => `Ești la ${distance} distanță`,
  switchToHackstage: 'Treci pe Hackstage',
  switchToHackstageShort: 'Schimbă',
  arrived: (label) => `Ai ajuns la ${label}`,
  tapToStop: 'Atinge harta ca să oprești',
  crew: 'Gașca ta',
  noLocation: '—',
  addFriends: 'Adaugă prieteni',
  friendAria: (name, distance) => (distance ? `${name}, la ${distance}` : `${name}, locație necunoscută`),
};

export const strings: Dict<MapStrings> = { en, ro };
