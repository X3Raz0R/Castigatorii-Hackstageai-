import type { Age, Cardinal } from './format';

const CARDINAL_RO: Record<Cardinal, string> = { N: 'N', NE: 'NE', E: 'E', SE: 'SE', S: 'S', SW: 'SV', W: 'V', NW: 'NV' };

function agoEn(age: Age): string {
  switch (age.unit) {
    case 'now':
      return 'just now';
    case 'min':
      return `${age.n} min ago`;
    case 'hour':
      return `${age.n} h ago`;
    case 'day':
      return age.n === 1 ? 'yesterday' : `${age.n} days ago`;
  }
}

function agoRo(age: Age): string {
  switch (age.unit) {
    case 'now':
      return 'chiar acum';
    case 'min':
      return `acum ${age.n} min`;
    case 'hour':
      return `acum ${age.n} h`;
    case 'day':
      return age.n === 1 ? 'ieri' : `acum ${age.n} zile`;
  }
}

export const strings = {
  en: {
    // crew tab
    crew: 'Crew',
    add: 'Add',
    addFriend: 'Add a friend',
    requests: 'Requests',
    friends: 'Friends',
    sent: 'Sent',
    accept: 'Accept',
    decline: 'Decline',
    wantsToAdd: 'Wants to add you',
    requested: 'Waiting for them to accept',
    cancelRequest: 'Cancel request',
    ago: agoEn,
    lastSeen: (age: Age) => `Last seen ${agoEn(age)}`,
    noLocation: 'No location yet',
    here: 'Right here',
    walk: (min: number) => `${min} min walk`,
    cardinal: (c: Cardinal) => c as string,
    direction: (name: string, distance: string) => `${name} is ${distance} away`,
    waitingGps: 'Waiting for your location — distances appear as soon as GPS has a fix.',
    offline: 'Offline — showing the last positions we received.',
    loading: 'Loading your crew…',
    loadFailedTitle: 'Could not load your crew',
    loadFailedBody: 'Check your signal and try again.',
    retry: 'Try again',
    emptyTitle: 'Your crew starts here',
    emptyBody: 'Add the people you came with and they appear on the map, live.',
    how: {
      scan: { title: 'Scan their QR', body: 'Standing next to each other? Instant, no waiting.' },
      id: { title: 'Type their Nibi ID', body: 'Four characters they can shout over the music.' },
      contacts: { title: 'Find them in your contacts', body: 'Matched privately — numbers never leave your phone.' },
    },
    responseFailed: 'That did not go through. Try again.',
    nowFriends: (name: string) => `You and ${name} are now friends`,

    // add friend sheet
    tabs: { scan: 'Scan', id: 'ID', contacts: 'Contacts' },
    tabsLabel: 'How to add',
    scanHint: "Point at a friend's Nibi QR",
    scanMine: 'Your own QR is in the Ticket tab.',
    adding: 'Adding…',
    added: 'Added',
    addedBody: (name: string) => `${name} is on your map now.`,
    scanAnother: 'Scan another',
    done: 'Done',
    viewProfile: 'View profile',
    errors: {
      not_nibi: "That is not a Nibi friend code. Ask your friend to open their Ticket tab and show the 'My Nibi ID' QR.",
      ticket_code: "That is a festival ticket, not a friend code. Ask your friend for the 'My Nibi ID' QR instead.",
      gate_code: 'That is a Portal gate code. Open the gate on the map to call it.',
      self: 'That is your own code.',
      not_found: 'Nobody has that ID. Check the four characters.',
      offline: 'You are offline. Adding friends needs a moment of signal.',
      unknown: 'Something went wrong. Try again.',
    },
    idLabel: 'Nibi ID',
    idPlaceholder: '7K3F',
    idHint: 'Four characters after NIBI-. No 0, O, 1, I or L.',
    looking: 'Looking them up…',
    sendRequest: 'Send request',
    requestSent: 'Request sent',
    requestSentBody: (name: string) => `${name} will appear on your map once they accept.`,
    alreadyFriends: 'Already in your crew',
    alreadyPending: 'Request already sent',
    acceptTheirs: 'They asked first — accept',
    contactsTitle: 'Find friends from your contacts',
    contactsBody:
      'Numbers are scrambled on this phone (SHA-256) and only those fingerprints are compared. Names and numbers never leave it, and nothing is stored.',
    contactsButton: 'Check my contacts',
    contactsPick: 'Choose contacts to check',
    contactsDenied: 'Contacts access is off. You can allow it in your phone settings, or type a number below.',
    contactsUnavailable: 'Contacts are not available here. Type a number below instead.',
    phoneLabel: 'Or check one number',
    phonePlaceholder: '07xx xxx xxx',
    phoneInvalid: 'That does not look like a phone number.',
    search: 'Search',
    matches: (n: number) => (n === 1 ? '1 friend found' : `${n} friends found`),
    noMatches: 'Nobody found yet',
    noMatchesBody: 'Friends show up here once they add their phone number when they sign in to Nibi.',
    inContacts: (name: string) => `${name} in your contacts`,
    checked: (n: number) => (n === 1 ? '1 number checked' : `${n} numbers checked`),

    // friend sheet
    message: 'Message',
    audio: 'Call',
    video: 'Video',
    route: 'Route',
    remove: 'Remove friend',
    removeConfirm: (name: string) => `Remove ${name} from your crew?`,
    removeBody: 'You will stop seeing each other on the map. You can add each other again any time.',
    cancel: 'Cancel',
    removed: (name: string) => `${name} was removed`,
    live: 'Live',
    moving: 'On the move',
    accuracy: (m: number) => `±${m} m`,
    battery: (pct: number) => `${pct}% battery`,
    notFriendTitle: 'Not in your crew',
    notFriendBody: 'This person is no longer one of your friends.',
    close: 'Close',
    pendingIn: 'Wants to join your crew',
    pendingOut: 'Request sent — waiting for them to accept',
    chatFailed: 'Could not open the chat. Try again.',
    callOffline: 'You are offline — calls need signal.',
    callWeak: 'Weak signal — starting with audio only.',
    noRoute: 'No position for them yet',
    noRouteBody: 'No position from them yet. Route turns on when their phone shares one.',
    copyId: 'Copy ID',
    copied: 'ID copied',

    // map bubble
    bubbleLive: (name: string) => `${name}, live`,
    bubbleStale: (name: string, age: string) => `${name}, last seen ${age}`,
  },

  ro: {
    crew: 'Gașcă',
    add: 'Adaugă',
    addFriend: 'Adaugă un prieten',
    requests: 'Cereri',
    friends: 'Prieteni',
    sent: 'Trimise',
    accept: 'Acceptă',
    decline: 'Refuză',
    wantsToAdd: 'Vrea să te adauge',
    requested: 'Așteaptă să accepte',
    cancelRequest: 'Anulează cererea',
    ago: agoRo,
    lastSeen: (age: Age) => `Văzut ultima dată ${agoRo(age)}`,
    noLocation: 'Încă fără locație',
    here: 'Chiar aici',
    walk: (min: number) => `${min} min de mers`,
    cardinal: (c: Cardinal) => CARDINAL_RO[c],
    direction: (name: string, distance: string) => `${name} e la ${distance}`,
    waitingGps: 'Aștept locația ta — distanțele apar imediat ce GPS-ul te găsește.',
    offline: 'Offline — vezi ultimele poziții primite.',
    loading: 'Se încarcă gașca…',
    loadFailedTitle: 'Nu am putut încărca gașca',
    loadFailedBody: 'Verifică semnalul și încearcă din nou.',
    retry: 'Încearcă din nou',
    emptyTitle: 'Gașca ta începe aici',
    emptyBody: 'Adaugă oamenii cu care ai venit și apar pe hartă, live.',
    how: {
      scan: { title: 'Scanează-le codul QR', body: 'Sunteți unul lângă altul? Instant, fără așteptare.' },
      id: { title: 'Scrie ID-ul lor Nibi', body: 'Patru caractere pe care le pot striga peste muzică.' },
      contacts: { title: 'Găsește-i în contacte', body: 'Potrivire privată — numerele nu pleacă de pe telefon.' },
    },
    responseFailed: 'Nu a mers. Încearcă din nou.',
    nowFriends: (name: string) => `Tu și ${name} sunteți acum prieteni`,

    tabs: { scan: 'Scanează', id: 'ID', contacts: 'Contacte' },
    tabsLabel: 'Cum adaugi',
    scanHint: 'Îndreaptă spre codul QR Nibi al unui prieten',
    scanMine: 'Codul tău QR e în fila Bilet.',
    adding: 'Se adaugă…',
    added: 'Adăugat',
    addedBody: (name: string) => `${name} e acum pe harta ta.`,
    scanAnother: 'Scanează altul',
    done: 'Gata',
    viewProfile: 'Vezi profilul',
    errors: {
      not_nibi: 'Acesta nu e un cod de prieten Nibi. Roagă-ți prietenul să deschidă fila Bilet și să arate codul „ID-ul meu Nibi”.',
      ticket_code: 'Acesta e un bilet de festival, nu un cod de prieten. Cere-i prietenului codul „ID-ul meu Nibi”.',
      gate_code: 'Acesta e codul unei porți Portal. Deschide poarta de pe hartă ca să o apelezi.',
      self: 'Acesta e propriul tău cod.',
      not_found: 'Nimeni nu are acest ID. Verifică cele patru caractere.',
      offline: 'Ești offline. Pentru a adăuga prieteni e nevoie de puțin semnal.',
      unknown: 'Ceva nu a mers. Încearcă din nou.',
    },
    idLabel: 'ID Nibi',
    idPlaceholder: '7K3F',
    idHint: 'Patru caractere după NIBI-. Fără 0, O, 1, I sau L.',
    looking: 'Îl caut…',
    sendRequest: 'Trimite cererea',
    requestSent: 'Cerere trimisă',
    requestSentBody: (name: string) => `${name} apare pe harta ta după ce acceptă.`,
    alreadyFriends: 'E deja în gașca ta',
    alreadyPending: 'Cerere deja trimisă',
    acceptTheirs: 'Te-a adăugat primul — acceptă',
    contactsTitle: 'Găsește prieteni din contacte',
    contactsBody:
      'Numerele sunt amestecate pe acest telefon (SHA-256) și se compară doar acele amprente. Numele și numerele nu pleacă de pe el și nu se păstrează nimic.',
    contactsButton: 'Verifică-mi contactele',
    contactsPick: 'Alege contactele de verificat',
    contactsDenied: 'Accesul la contacte e oprit. Îl poți permite din setările telefonului sau scrie un număr mai jos.',
    contactsUnavailable: 'Contactele nu sunt disponibile aici. Scrie un număr mai jos.',
    phoneLabel: 'Sau verifică un număr',
    phonePlaceholder: '07xx xxx xxx',
    phoneInvalid: 'Nu pare a fi un număr de telefon.',
    search: 'Caută',
    matches: (n: number) => (n === 1 ? '1 prieten găsit' : `${n} prieteni găsiți`),
    noMatches: 'Încă nimeni',
    noMatchesBody: 'Prietenii apar aici după ce își adaugă numărul de telefon la autentificarea în Nibi.',
    inContacts: (name: string) => `${name} în contactele tale`,
    checked: (n: number) => (n === 1 ? '1 număr verificat' : `${n} numere verificate`),

    message: 'Mesaj',
    audio: 'Apel',
    video: 'Video',
    route: 'Traseu',
    remove: 'Șterge prietenul',
    removeConfirm: (name: string) => `Îl scoți pe ${name} din gașcă?`,
    removeBody: 'Nu vă mai vedeți pe hartă. Vă puteți adăuga din nou oricând.',
    cancel: 'Renunță',
    removed: (name: string) => `${name} a fost scos din gașcă`,
    live: 'Live',
    moving: 'În mișcare',
    accuracy: (m: number) => `±${m} m`,
    battery: (pct: number) => `baterie ${pct}%`,
    notFriendTitle: 'Nu e în gașca ta',
    notFriendBody: 'Această persoană nu mai e printre prietenii tăi.',
    close: 'Închide',
    pendingIn: 'Vrea să intre în gașca ta',
    pendingOut: 'Cerere trimisă — așteaptă să accepte',
    chatFailed: 'Nu am putut deschide conversația. Încearcă din nou.',
    callOffline: 'Ești offline — apelurile au nevoie de semnal.',
    callWeak: 'Semnal slab — încep doar cu audio.',
    noRoute: 'Încă nu avem poziția lui',
    noRouteBody: 'Încă nu avem poziția lui. Traseul pornește când telefonul lui o trimite.',
    copyId: 'Copiază ID-ul',
    copied: 'ID copiat',

    bubbleLive: (name: string) => `${name}, live`,
    bubbleStale: (name: string, age: string) => `${name}, văzut ultima dată ${age}`,
  },
};
