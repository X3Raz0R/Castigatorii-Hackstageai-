export const uiStrings = {
  en: {
    back: 'Back',
    close: 'Close',
    clear: 'Clear text',
    resize: 'Resize sheet',
  },
  ro: {
    back: 'Înapoi',
    close: 'Închide',
    clear: 'Șterge textul',
    resize: 'Redimensionează panoul',
  },
};

/** Shell chrome: tab bar, link chip, crash fallbacks. */
export const shellStrings = {
  en: {
    tabs: { map: 'Map', chat: 'Chat', crew: 'Crew', ticket: 'Ticket' },
    tabsLabel: 'Sections',
    openSettings: 'Profile and settings',
    link: { online: 'Online', weak: 'Weak signal', offline: 'Offline' },
    linkAria: (status: string, used: string) => `Connection: ${status}. Data used: ${used}.`,
    crashTitle: 'Something broke here',
    crashBody: 'The rest of the app is fine. Try this part again.',
    retry: 'Try again',
    close: 'Close',
    bootFailed: 'Started with problems — some things may be missing.',
  },
  ro: {
    tabs: { map: 'Hartă', chat: 'Chat', crew: 'Gașcă', ticket: 'Bilet' },
    tabsLabel: 'Secțiuni',
    openSettings: 'Profil și setări',
    link: { online: 'Online', weak: 'Semnal slab', offline: 'Offline' },
    linkAria: (status: string, used: string) => `Conexiune: ${status}. Date folosite: ${used}.`,
    crashTitle: 'Ceva s-a stricat aici',
    crashBody: 'Restul aplicației merge. Încearcă din nou partea asta.',
    retry: 'Încearcă din nou',
    close: 'Închide',
    bootFailed: 'Pornire cu probleme — unele lucruri pot lipsi.',
  },
};
