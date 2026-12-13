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
stau portaluri mari, rotunde: faci un gest în sus cu telefonul și poza ta apare pe ecranul lor. Pe lângă zidul de poze
mai sunt un joc de golf și o oglindă în care porți lookul unui sponsor.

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
- **Zidul de poze.** Portalul cel mare adună pozele aruncate în cercuri, în jurul logo-ului. Cu fiecare poză,
  cercul se umple.
- **Golf.** Telefonul e crosa, portalul e terenul.
- **Oglinda.** Camera portalului te arată schimbat, live: nouă lookuri de sponsor, toate inventate, cu tricou, cap sau fundal nou și
  un produs care apare când ridici mâna. Totul se desenează pe laptop, fără internet. Poți vedea realul lângă schimbat, poți scrie
  propriul brand și, după un 3-2-1, îți iei poza acasă cu un cod QR. Fără cameră, oglinda rulează pe o filmare.
- **Oglinda realistă, experimentală.** Camera pleacă la Eden Live 14B (VAST) de pe fal.ai și se întoarce ca video live în look-ul ales, 16 cadre pe secundă, cu vreo secundă întârziere.
  Are nevoie de internet, iar imaginea pleacă de pe laptop, deci cerem acordul înainte. A rulat cu o cheie reală pe o
  filmare și pe o cameră simulată, nu cu o cameră reală și un om în față.

**Pentru festival și sponsori.** Sponsorul cumpără un look în oglindă. Estimările noastre: 1.500 – 3.000 € pe seară, 7.500 – 15.000 € pe săptămână,
30.000 – 60.000 € pe sezon. Primește cifre, niciodată fețe: apariții în oglindă (nu oameni unici), secunde petrecute și mâini ridicate.
Prețurile sunt o propunere, calculată din prețuri publice și netestată ([`docs/PORTAL-COSTS.md`](../docs/PORTAL-COSTS.md)). Propunem un pilot cu un singur portal în sezonul 2027
(24 iunie – 5 septembrie, 74 de zile, [nibiru.net](https://nibiru.net/)).

**Ce e diferit.** Portalul New York–Dublin e o fereastră prin care te uiți. În al nostru pui ceva. Pe zid ajung doar
pozele aruncate intenționat, iar operatorul scoate cu o tastă poza de pe ecran sau oprește oglinda.

**Cum funcționează.** Aplicația e făcută cu tehnologii web, împachetată pentru Android. Laptopul portalului rulează un
releu local (HTTP pentru poze, WebSocket pentru mesaje), iar telefoanele se conectează la hotspotul lui. Demo-ul nu
are nevoie de internet; doar oglinda realistă are. În oglinda obișnuită, MediaPipe urmărește corpul chiar pe laptop.

## Ce e real și ce e simulat **[de confirmat]**

Scrieți aici doar ce ați văzut funcționând. Aceeași listă e în `pitch/script-ro.md`, secțiunea 4.

- Pe telefon real: _de completat_
- Doar în browser: _de completat_
- Simulat: persoanele și pozele de probă; în afara festivalului, și pozițiile, drumul și pozele de pe hartă
- Pe laptopul portalului: oglinda cu nouă lookuri inventate, real lângă schimbat, „Brandul tău”, poza 3-2-1 prin QR, raportul pe ecran _(de bifat)_
- Testat doar cu un model simulat, niciodată cu o cheie reală: oglinda realistă
- Raportul pentru sponsor: cifre pe ecran, de la pornirea paginii. Trimiterea lui către sponsor nu e construită
- Nu e construit: video live între portaluri, filtru automat pentru poze, lumi de sponsor, rame pe pozele aruncate, versiune iPhone
- Clipul de prezentare: scenele de produs sunt simulate, cu excepția celor înlocuite cu filmări reale. Cele simulate
  au scris pe ecran „Simulare, nu filmare”.

---

## Biblioteci folosite

Din `app/package.json`, `portal/package.json` și `video/package.json`, recitite pe 12 decembrie 2026, seara.
**[de confirmat]** Se reverifică înainte de trimitere, pentru că aplicația e încă în lucru.

**Aplicația (`app/`)**

| Bibliotecă | Pentru ce | Licență |
|---|---|---|
| React, React DOM 19 | interfața | MIT |
| Capacitor 9 (core, android, app, haptics, geolocation) | aplicația Android și accesul la telefon | MIT |
| @capacitor-community/media | salvarea pozelor | MIT |
| MapLibre GL 6 | motorul hărții | BSD-3-Clause |
| three.js | obiectele 3D de pe hartă | MIT |
| Motion 15 | animații | MIT |
| Zustand, idb-keyval | starea aplicației și stocarea pe telefon | MIT, Apache-2.0 |
| qrcode, jsQR | generarea și citirea codurilor QR | MIT, Apache-2.0 |
| lucide-react | pictograme | ISC |
| Inter (Fontsource) | font | OFL-1.1 |

**Portalul și releul (`portal/`)**: three.js, ws, qrcode (MIT); Inter și Unbounded (OFL-1.1); MediaPipe Tasks Vision (Apache-2.0),
cu modelele Google pentru siluetă, corp și față, rulate pe laptop; @fal-ai/client (MIT), pentru oglinda realistă.

**Clipul (`video/`)**: Remotion 4 cu @remotion/three și @remotion/media (licența Remotion, gratuită pentru persoane
fizice și firme de cel mult 3 angajați), React Three Fiber, three.js (MIT), sharp (Apache-2.0), Inter (OFL-1.1).

**Prezentarea (`pitch/`)**: PptxGenJS (MIT).

**Dezvoltare**: TypeScript, Vite, Vitest, Oxlint.

## Date și surse externe

- Așezarea în teren a festivalului: poziții citite din harta publică de pe nibiru.net, a cărei bază e
  © contribuitorii OpenStreetMap. Desenul 3D e al nostru; nu am copiat modele sau texturi.
- Filmările cu oameni folosite la testarea oglinzii: Mixkit, licență gratuită. Nu sunt în git.
- Cifrele despre vizitatori: zilesinopti.ro. Datele sezonului 2027: nibiru.net.

## Unelte AI folosite

| Unealtă | Pentru ce |
|---|---|
| Claude Code (Anthropic), modele Claude, inclusiv Opus 5.5 | scrierea și verificarea codului, documentare, textele, prezentarea, clipul |
| _de completat: generatorul de imagini_ | pozele de exemplu: oamenii din selfie, prietenii, peisajele din portaluri |
| Eden Live 14B (VAST), FLUX.2 klein (Black Forest Labs) și Lucy 2.6 (Decart), prin fal.ai | oglinda realistă; Eden și klein au rulat cu o cheie reală pe o cameră simulată, Lucy e refuzat de Decart (limita de sesiuni a cheii fal.ai) |

Nu am folosit generatoare de voce sau muzică. **[de confirmat]** cu restul echipei.

## Ce a fost generat cu AI

- **Codul** aplicației, al portalului, al releului și al clipului: scris cu Claude Code, la indicațiile echipei.
- **Pozele de exemplu** din aplicație și din portal (selfie, prieteni, peisaje): generate cu AI. Persoanele din ele nu există.
  Ilustrațiile din clip: desenate prin cod scris de Claude. **[de confirmat]**
- **Scenele 3D** din clip și **harta 3D**: modele construite prin cod scris cu Claude.
- **Clipul de prezentare**: montaj și animație în Remotion, cod scris cu Claude. Fără voce și fără muzică.
- **Slide-urile, scriptul și textul de mai sus**: schițate cu Claude, revizuite de echipă **[de confirmat]**.

**Făcut de oameni**: ideea, deciziile de produs, schița inițială, testele pe telefoane, prezentarea pe scenă.

## Drepturi

- Fără muzică, voci sau mărci ale altora. Brandurile din oglindă sunt inventate; în celelalte imagini scrie „brandul tău aici”.
- Pozele cu Nibiru: nibiru.net și beach-please.ro, cu acordul organizatorului, și Wikimedia Commons (CC BY-SA). Autorii: [`POZE pitch/CITESTE.md`](../POZE%20pitch/CITESTE.md).
- „Nibiru” și „Beach, Please!” apar doar ca nume ale locului și festivalului despre care vorbim. Nu folosim logo-urile
  lor și nu avem nicio afiliere.

## Înainte de trimitere

- [ ] Completat „Ce e real și ce e simulat”.
- [ ] Oglinda realistă: încercată o dată cu cheia reală. Dacă nu, textul rămâne „testată doar cu un model simulat”.
- [ ] Oglinda arată doar branduri inventate în filmarea trimisă.
- [ ] Dacă în clip intră filmări reale sau poze reale, corectat „desenate în cod” din textul de final al clipului și din notele de pe slide-uri.
- [ ] Reverificat lista de biblioteci și permisiunile Android.
- [ ] Linkul clipului: _de completat_. Fișierul e `video/out/nibi-pitch.mp4` și nu e în git.
- [ ] Linkul depozitului și al APK-ului: _de completat_.
