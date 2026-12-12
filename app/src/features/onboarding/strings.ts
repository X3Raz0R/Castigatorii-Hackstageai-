export const strings = {
  en: {
    back: 'Back',
    stepOf: (n: number, total: number) => `Step ${n} of ${total}`,
    language: 'Language',

    welcome: {
      promise: 'Find your people at the festival.',
      sub: 'Friends on a live map, every stage one tap away — built to work on one bar of signal.',
      start: 'Get started',
      needTicket: 'You will need your festival ticket.',
    },

    ticket: {
      title: 'Scan your ticket',
      sub: 'The QR on your Beach, Please! ticket is your sign-in. It stays in the app as your pass.',
      scanHint: 'Hold the ticket QR inside the frame',
      manual: 'Type the code instead',
      scanInstead: 'Scan the QR instead',
      codeLabel: 'Ticket code',
      codeHint: 'Printed under the QR, for example BP26-GA-8F3K2M.',
      continue: 'Continue',
      demo: 'Use a demo ticket',
      checking: 'Checking your ticket…',
      offlineBanner: 'You are offline. We need a moment of signal to check the ticket.',
      retry: 'Try again',
      errors: {
        not_ticket: 'That is not a festival ticket. Scan the QR printed on your ticket.',
        friend_code: 'That is a friend code. You can add friends right after signing in.',
        gate_code: 'That is a Portal gate code. Scan the QR on your ticket first.',
        invalid: 'This ticket code is not valid. Check it and try again.',
        used: 'This ticket already belongs to another account that we could not load.',
        offline: 'No signal right now. We kept the code and will try again as soon as you are back online.',
        unknown: 'We could not check the ticket. Try again.',
      },
    },

    profile: {
      title: 'What do friends call you?',
      sub: 'Your name and photo are what friends see on the map.',
      nameLabel: 'Name',
      namePlaceholder: 'Your name',
      nameShort: 'Use at least 2 characters.',
      photoAdd: 'Add a photo',
      selfie: 'Take a selfie',
      choose: 'Choose a photo',
      remove: 'Remove photo',
      photoHint: 'Optional — your initials work too.',
      photoFailed: 'We could not use that picture. Try another one.',
      phoneLabel: 'Phone number (optional)',
      phonePlaceholder: '07xx xxx xxx',
      phoneHint:
        'Lets friends who already have your number find you. The number is scrambled on this phone (SHA-256) and only that fingerprint is sent — never the number itself.',
      phoneInvalid: 'That does not look like a phone number.',
      continue: 'Continue',
      errors: {
        offline: 'No signal right now. Nothing is lost — try again in a moment.',
        ticket_used: 'This ticket was just claimed by another account. Go back and scan it again to restore it.',
        ticket_invalid: 'The ticket is no longer valid. Go back and scan it again.',
        unknown: 'We could not create your profile. Try again.',
      },
    },

    camera: {
      title: 'Selfie',
      shutter: 'Take photo',
      cancel: 'Cancel',
      starting: 'Starting camera…',
    },

    location: {
      title: 'Let your friends find you',
      titleBack: (name: string) => `Welcome back, ${name}`,
      sub: 'Nibi is a map of your crew. It only works if it knows where you are.',
      points: {
        who: { title: 'Friends only', body: 'Your position is always shared with the friends you accepted — and nobody else.' },
        when: {
          title: 'While open, and once a minute when closed',
          body: 'Every few seconds with the app open. In the background, one ping every 60 seconds.',
        },
        cost: { title: '16-byte location payload', body: 'About 45 bytes as an MQTT message. Small enough to get through on one bar, and easy on the battery.' },
        off: { title: 'You stay in control', body: 'Go invisible in settings whenever you want.' },
      },
      allow: 'Allow location',
      skip: 'Not now',
      retry: 'Ask again',
      continueAnyway: 'Continue without location',
      denied:
        'Location is off. Nibi still works, but friends will not see you and distances stay empty. You can turn it on later in your phone settings.',
      unavailable: 'Location is switched off on this phone. Turn it on in quick settings, then ask again.',
    },

    done: {
      title: (name: string) => `You are in, ${name}`,
      titleBack: (name: string) => `Good to see you, ${name}`,
      idLabel: 'Your Nibi ID',
      idHint: 'Friends add you with this code or your QR. Both live in the Ticket tab.',
      open: 'Open the map',
    },
  },

  ro: {
    back: 'Înapoi',
    stepOf: (n: number, total: number) => `Pasul ${n} din ${total}`,
    language: 'Limbă',

    welcome: {
      promise: 'Găsește-ți oamenii la festival.',
      sub: 'Prietenii pe o hartă live, fiecare scenă la o atingere — gândit să meargă cu o singură liniuță de semnal.',
      start: 'Începe',
      needTicket: 'Ai nevoie de biletul de festival.',
    },

    ticket: {
      title: 'Scanează biletul',
      sub: 'Codul QR de pe biletul Beach, Please! e autentificarea ta. Rămâne în aplicație ca permis.',
      scanHint: 'Ține codul QR al biletului în cadru',
      manual: 'Scrie codul în schimb',
      scanInstead: 'Scanează codul QR',
      codeLabel: 'Codul biletului',
      codeHint: 'E tipărit sub codul QR, de exemplu BP26-GA-8F3K2M.',
      continue: 'Continuă',
      demo: 'Folosește un bilet demo',
      checking: 'Verific biletul…',
      offlineBanner: 'Ești offline. Avem nevoie de puțin semnal ca să verificăm biletul.',
      retry: 'Încearcă din nou',
      errors: {
        not_ticket: 'Acesta nu e un bilet de festival. Scanează codul QR tipărit pe bilet.',
        friend_code: 'Acesta e codul unui prieten. Poți adăuga prieteni imediat după autentificare.',
        gate_code: 'Acesta e codul unei porți Portal. Scanează întâi codul QR de pe bilet.',
        invalid: 'Codul biletului nu e valid. Verifică-l și încearcă din nou.',
        used: 'Biletul aparține deja altui cont, pe care nu l-am putut încărca.',
        offline: 'Nu e semnal acum. Am păstrat codul și încercăm din nou imediat ce revii online.',
        unknown: 'Nu am putut verifica biletul. Încearcă din nou.',
      },
    },

    profile: {
      title: 'Cum îți spun prietenii?',
      sub: 'Numele și poza sunt ce văd prietenii pe hartă.',
      nameLabel: 'Nume',
      namePlaceholder: 'Numele tău',
      nameShort: 'Folosește cel puțin 2 caractere.',
      photoAdd: 'Adaugă o poză',
      selfie: 'Fă un selfie',
      choose: 'Alege o poză',
      remove: 'Șterge poza',
      photoHint: 'Opțional — merg și inițialele.',
      photoFailed: 'Nu am putut folosi imaginea. Încearcă alta.',
      phoneLabel: 'Număr de telefon (opțional)',
      phonePlaceholder: '07xx xxx xxx',
      phoneHint:
        'Îi ajută pe prietenii care au deja numărul tău să te găsească. Numărul e amestecat pe telefon (SHA-256) și se trimite doar acea amprentă — niciodată numărul.',
      phoneInvalid: 'Nu pare a fi un număr de telefon.',
      continue: 'Continuă',
      errors: {
        offline: 'Nu e semnal acum. Nu s-a pierdut nimic — încearcă din nou imediat.',
        ticket_used: 'Biletul tocmai a fost revendicat de alt cont. Întoarce-te și scanează-l din nou ca să îl recuperezi.',
        ticket_invalid: 'Biletul nu mai e valid. Întoarce-te și scanează-l din nou.',
        unknown: 'Nu am putut crea profilul. Încearcă din nou.',
      },
    },

    camera: {
      title: 'Selfie',
      shutter: 'Fă poza',
      cancel: 'Renunță',
      starting: 'Pornesc camera…',
    },

    location: {
      title: 'Lasă-ți prietenii să te găsească',
      titleBack: (name: string) => `Bine ai revenit, ${name}`,
      sub: 'Nibi e o hartă a găștii tale. Merge doar dacă știe unde ești.',
      points: {
        who: { title: 'Doar prietenii', body: 'Poziția ta e mereu partajată cu prietenii acceptați — și cu nimeni altcineva.' },
        when: {
          title: 'Cât e deschisă și o dată pe minut când e închisă',
          body: 'La câteva secunde cu aplicația deschisă. În fundal, un semnal la fiecare 60 de secunde.',
        },
        cost: { title: 'Locație în 16 octeți', body: 'Cam 45 de octeți ca mesaj MQTT. Destul de mic ca să treacă pe o liniuță de semnal și blând cu bateria.' },
        off: { title: 'Tu deții controlul', body: 'Devii invizibil din setări oricând vrei.' },
      },
      allow: 'Permite locația',
      skip: 'Nu acum',
      retry: 'Întreabă din nou',
      continueAnyway: 'Continuă fără locație',
      denied:
        'Locația e oprită. Nibi merge în continuare, dar prietenii nu te vor vedea, iar distanțele rămân goale. O poți porni mai târziu din setările telefonului.',
      unavailable: 'Locația e oprită pe acest telefon. Pornește-o din setările rapide, apoi întreabă din nou.',
    },

    done: {
      title: (name: string) => `Ai intrat, ${name}`,
      titleBack: (name: string) => `Ne bucurăm să te vedem, ${name}`,
      idLabel: 'ID-ul tău Nibi',
      idHint: 'Prietenii te adaugă cu acest cod sau cu QR-ul tău. Le găsești în fila Bilet.',
      open: 'Deschide harta',
    },
  },
};
