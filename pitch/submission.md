# Nibi: descrierea pentru formular

Text gata de copiat. Paragrafele cu **[de confirmat]** se verifică la feature freeze, înainte de trimitere
(termen: duminică, 13 decembrie 2026, 10:00).

---

## Titlu

Nibi

## Într-o frază

Nibiru e o planetă, portalurile sunt ușile ei, iar telefonul tău e cel mai mic portal.

## Track

Live & Festivals

## Descriere scurtă (sub 500 de caractere)

Nibi e o aplicație care se deschide direct pe cameră. Alegi pentru cine e poza, o faci și ajunge în albumul
găștii. Tragi de colț și se deschide harta 3D a festivalului, cu prietenii și drumul până la ei. În festival
stau portaluri mari, rotunde: faci un gest în sus cu telefonul și poza ta apare pe ecranul lor. Același portal
devine mozaic cu pozele tuturor sau joc de golf. Pentru festival, fiecare portal e un loc nou pentru un sponsor.

## Descriere lungă

**Problema.** La Nibiru vin, în medie, 42.000 de oameni pe zi ([zilesinopti.ro, 1 septembrie 2026](https://zilesinopti.ro/2026/09/01/primul-sezon-nibiru-vizitatori/)).
Grupurile se pierd, iar pozele din aceeași seară rămân împrăștiate prin conversații.

**Ce face Nibi.**

- **Camera e primul ecran.** Fără cont. Dala „Pentru” arată mereu cui îi trimiți poza: doar ție, unui grup sau
  unei persoane. Modul Double face o poză cu camera din spate și una cu cea din față.
- **Aruncarea.** Faci un gest în sus, ținând telefonul în mână, și poza intră pe portal. Poza se încarcă dinainte, deci gestul
  trimite doar un mesaj mic. Dacă senzorul nu prinde gestul, tragi poza în sus cu degetul.
- **Harta 3D.** Un cerc din colțul camerei se deschide peste tot ecranul. Vezi prietenii, pozele strânse pe zone
  și ore și drumul pe jos până la un prieten, o scenă sau un portal.
- **Creează-ți momentul.** Portalul adună pozele aruncate într-un mozaic care se rearanjează singur. Cea mai nouă
  e mereu cea mai mare.
- **Golf.** Telefonul e crosa, portalul e terenul.

**Pentru festival și sponsori.** Propunem ca un sponsor să aibă o lume într-un portal, un joc sau o ramă pe pozele aruncate. Lumile și ramele
de sponsor nu sunt construite încă. Propunem și un pilot cu un singur portal în sezonul 2027 (24 iunie – 5 septembrie, 74 de zile, [nibiru.net](https://nibiru.net/)).
Nu avem prețuri și nici estimări de venit.

**Ce e diferit.** Portalul New York–Dublin e o fereastră prin care te uiți. În al nostru pui ceva. Pe portal ajung doar
pozele aruncate intenționat, iar operatorul scoate cu o tastă poza de pe ecran.

**Cum funcționează.** Aplicația e făcută cu tehnologii web, împachetată pentru Android. Laptopul portalului rulează un
releu local (HTTP pentru poze, WebSocket pentru mesaje), iar telefoanele se conectează la hotspotul lui. Demo-ul nu
are nevoie de internet.

## Ce e real și ce e simulat **[de confirmat]**

Scrieți aici doar ce ați văzut funcționând. Aceeași listă e în `pitch/script-ro.md`, secțiunea 4.

- Pe telefon real: _de completat_
- Doar în browser: _de completat_
- Simulat: persoanele și pozele de probă; în afara festivalului, și pozițiile, drumul și pozele de pe hartă
- Nu e construit: video live între portaluri, filtru automat pentru poze, lumi și rame de sponsor, raportare pentru sponsori, versiune iPhone
- Clipul de prezentare: scenele de produs sunt simulate, cu excepția celor înlocuite cu filmări reale. Cele simulate
  au scris pe ecran „Simulare, nu filmare”.

---

## Biblioteci folosite

Din `app/package.json`, `portal/package.json` și `video/package.json`, citite pe 12 decembrie 2026, ora 15:45.
**[de confirmat]** Se reverifică înainte de trimitere, pentru că aplicația e încă în lucru.

**Aplicația (`app/`)**

| Bibliotecă | Pentru ce | Licență |
|---|---|---|
| React, React DOM 19 | interfața | MIT |
| Capacitor 9 (core, android, app, haptics, geolocation, filesystem, preferences, network, status-bar, local-notifications) | aplicația Android și accesul la telefon | MIT |
| @capacitor-community/media, contacts, background-geolocation | salvarea pozelor, contacte, locație | MIT |
| MapLibre GL 6 | motorul hărții | BSD-3-Clause |
| three.js | obiectele 3D de pe hartă | MIT |
| Motion 15 | animații | MIT |
| Zustand, idb-keyval | starea aplicației și stocarea pe telefon | MIT, Apache-2.0 |
| qrcode, jsQR | generarea și citirea codurilor QR | MIT, Apache-2.0 |
| lucide-react | pictograme | ISC |
| Inter, Unbounded (Fontsource) | fonturi | OFL-1.1 |
| ws | teste pentru legătura cu releul | MIT |
| Supabase JS, LiveKit client, MQTT.js, MediaPipe Tasks Vision | instalate pentru o versiune anterioară; demo-ul local nu are nevoie de ele | MIT, Apache-2.0, MIT, Apache-2.0 |

**Portalul și releul (`portal/`)**: three.js, ws, qrcode (MIT); Inter și Unbounded (OFL-1.1).

**Clipul (`video/`)**: Remotion 4 cu @remotion/three și @remotion/media (licența Remotion, gratuită pentru persoane
fizice și firme de cel mult 3 angajați), React Three Fiber, three.js (MIT), sharp (Apache-2.0), Inter (OFL-1.1).

**Prezentarea (`pitch/`)**: PptxGenJS (MIT).

**Dezvoltare**: TypeScript, Vite, Vitest, Oxlint.

## Date și surse externe

- Așezarea în teren a festivalului: poziții citite din harta publică de pe nibiru.net, a cărei bază e
  © contribuitorii OpenStreetMap. Desenul 3D e al nostru; nu am copiat modele sau texturi.
- Cifrele despre vizitatori: zilesinopti.ro. Datele sezonului 2027: nibiru.net.

## Unelte AI folosite

| Unealtă | Pentru ce |
|---|---|
| Claude Code (Anthropic), modele Claude, inclusiv Opus 5.5 | scrierea și verificarea codului, documentare, textele, prezentarea, clipul |

Nu am folosit generatoare de imagini, video, voce sau muzică. **[de confirmat]** cu restul echipei.

## Ce a fost generat cu AI

- **Codul** aplicației, al portalului, al releului și al clipului: scris cu Claude Code, la indicațiile echipei.
- **Ilustrațiile** (pozele de probă, portretele, orașul și planeta din portal): desenate prin cod SVG scris de Claude.
  Persoanele din ele nu există.
- **Scenele 3D** din clip și **harta 3D**: modele construite prin cod scris cu Claude.
- **Clipul de prezentare**: montaj și animație în Remotion, cod scris cu Claude. Fără voce și fără muzică.
- **Slide-urile, scriptul și textul de mai sus**: schițate cu Claude, revizuite de echipă **[de confirmat]**.

**Făcut de oameni**: ideea, deciziile de produs, schița inițială, testele pe telefoane, prezentarea pe scenă.

## Drepturi

- Fără muzică, imagini, voci sau mărci ale altora. Mărcile din imagini sunt înlocuite cu „brandul tău aici”.
- „Nibiru” și „Beach, Please!” apar doar ca nume ale locului și festivalului despre care vorbim. Nu folosim logo-urile
  lor și nu avem nicio afiliere.

## Înainte de trimitere

- [ ] Completat „Ce e real și ce e simulat”.
- [ ] **Scos din aplicație ce a rămas din versiunea 1:** `app/public/snippets/` (fragmente de piese) și titlurile de
      piese din `app/src/data/lineup.ts`. Regulamentul interzice muzica altora fără permisiune.
- [ ] Verificat că `app/public/povs/` nu conține filmări ale altora.
- [ ] Dacă în clip intră filmări reale sau poze reale, corectat „desenate în cod” din textul de final al clipului și din notele de pe slide-uri.
- [ ] Reverificat lista de biblioteci și permisiunile Android (aplicația mai cere acces la contacte, din versiunea 1).
- [ ] Linkul clipului: _de completat_. Fișierul e `video/out/nibi-pitch.mp4` și nu e în git.
- [ ] Linkul depozitului și al APK-ului: _de completat_.
