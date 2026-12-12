# Nibiru / Beach, Please! venue research

Researched 2026-12-12 for the "Nibi" hackathon app. Purpose: facts for building our own original low-poly 3D venue map with the same general layout. Nothing here is their artwork; it is a description plus positions.

Legend used throughout:

- **[V-site]** verified on the official site (page text, or data the map page itself loads).
- **[V-code]** read from the map widget's public JavaScript bundle on the official site.
- **[V-press]** from press coverage or third-party listings (organiser-supplied figures, often advertorial).
- **[EST]** my estimate from screenshots.
- **[GUESS]** not found anywhere; plausible placeholder only.

---

## 1. Official URLs and the 3D map

| What | URL | Notes |
|---|---|---|
| Nibiru official site | https://nibiru.net/ | [V-site] `nibiru.ro` is NOT the venue: it is an unrelated book publisher. |
| **3D / interactive map** | **https://nibiru.net/harta** | [V-site] Page title "Harta Oficială NIBIRU". 3D/2D toggle. |
| 2D poster map (static image) | https://nibiru.net/harta/harta-oficiala-2026-v2.webp | [V-site] 3840x2016 illustration titled "NIBIRU – HARTA OFICIALA 2026". |
| Getting there | https://nibiru.net/cum-ajungi | [V-site] |
| About | https://nibiru.net/despre | [V-site] |
| Beach, Please! official site | https://beach-please.ro/ | [V-site] Has no site map of its own; says the map is in the app. |
| Beach, Please! line-up | https://beach-please.ro/line-up | [V-site] |
| Beach, Please! tickets | https://tickets.beach-please.ro/en | [V-site] |

`beachplease.ro` (no hyphen) was not checked; the hyphenated domain is the official one.

### Tech [V-code]

- **three.js on a single WebGL2 `<canvas class="nibiru-widget__map">`** inside a React/Next.js page. Not Mapbox, not Google Maps, not image tiles.
- The widget is a third-party product: "powered by OMNIS" (myomni.ai). Base geometry credit: "© colaboratorii OpenStreetMap".
- Geometry is **GeoJSON embedded in the JS bundle** (749 features): 221 building footprints (polygons with `height_m`), 159 ground surfaces, 346 trees, 23 sphere/dome props. Buildings are extruded footprints (`ExtrudeGeometry`); a few have special procedural models: `wheel`, `stage`, `track`, `court_b`, `court_p`, `skate`, `perimeter`, `vending`.
- Stand names/categories come from an API the page calls (`/omni/api/widget/entities`, 218 records with lat/lng; it returns 401 outside the page, so do not plan to call it from our app).
- Local projection used by the widget (useful for us, it is plain equirectangular):
  `x_east_m = (lng - 28.643956) * 111320 * cos(43.964672°)`, `y_north_m = (lat - 43.964672) * 111320`. Z is up.
- Camera: perspective, FOV 55°, near 2, far 7000. Default view: target (-45, -10) m, distance 430 m, yaw -18° (north is roughly up, rotated a little), pitch 50°. Selecting a building flies to 34–170 m distance at ~53° pitch. Orbit/zoom by drag and wheel.
- Renderer: soft shadow maps (3072 px, updated on demand), ACES filmic tone mapping, exposure ~1.05, pixel ratio capped at 1.5.
- Lighting: hemisphere light (sky `#c6d2ff`, ground `#8f80a8`, 0.45), warm directional sun `#fff1da` (1.7, casts shadows), pink fill light `#ff8ec4` (0.26), cool moon light `#9ab0d8`. Linear fog matching the horizon colour.
- **Real-time day/night cycle** keyed to Bucharest time and the sun's elevation at the site, with a gradient sky dome, 1200 stars, cloud sprites, and a pink sun disc.
- The 2D mode is not a render: it swaps the canvas for the static poster image above.

### What it looks like

Seen in night mode (screenshots taken ~10:55 Bucharest time; the widget was showing its night palette):

- **Camera angle**: high three-quarter bird's-eye, about 50° down, whole venue in frame, north roughly at the top.
- **Mood**: dark, neon, "festival at night". Deep indigo/violet surroundings, dark green lawns, slate-blue paths, small glowing buildings. Reads like a toy city.
- **Buildings**: low boxes extruded from footprints (containers and kiosks, 3.2–3.6 m; two-storey 6.4 m; landmarks 9.6 m). Flat colours per brand/category, some with lit window strips and logo faces. No textures to speak of beyond subtle ground noise.
- **Stages**: black box stages with a glowing LED face; the Arena stage shows a bright oval ring on a black wall with yellow edge lights. The Arena is a fenced rectangle with two big round lawn circles in front of the stage.
- **Landmarks**: a ferris wheel, coloured spheres for the Planets Museum (2–7 m, planet colours), two pink domes (`#f353e6`), light towers, low-poly trees along the paths.
- **Pins**: classic teardrop map pins floating above the scene, coloured disc with a white glyph (WC, arrow-into-door for entrances, white cross for medical). They stay upright and face the camera.
- **Labels**: no text labels on the 3D scene by default. Names live in the right-hand "Explorează" list (search box, category chips, "182 standuri") and in a popup when you tap a building.
- **UI chrome**: pill toggle "3D | 2D" top-left (active side pink), a vertical bar of round category filter buttons on the map's right edge, a "recenter" round button bottom-right, dark side panel with white names and pink category captions.
- **Fonts**: Helvetica Now Display everywhere (site font); bold, tight tracking, uppercase headings.

### Palette

Verified from code [V-code]:

| Use | Hex |
|---|---|
| Pin / category: toilets | `#12b6c9` |
| Pin / category: entrances | `#f2a133` |
| Pin / category: medical | `#ef4646` |
| Category: food | `#ff7a3d` |
| Category: coffee | `#a8703f` |
| Category: shopping | `#8b5cf6` |
| Category: nightlife | `#ec4aa4` |
| Category: entertainment | `#3f8fe0` |
| Category: activities | `#22b268` |
| Category: beauty | `#e470b2` |
| Category: events | `#f6c53c` |
| Category: info & services | `#6b7a90` |
| Default building wall | `#d9d0c9` |
| Sky, night (top / mid / horizon) | `#070b1c` / `#140a2e` / `#0e1428` |
| Sky, dusk | `#1e2a56` / `#743a63` / `#7a2c5e` |
| Sky, sunset | `#51689e` / `#d76a90` / `#ff7f9e` |
| Sky, day | `#3d63d0` / `#ec5fae` / `#b88ad0` |
| Sun disc gradient | `#ffdcee` → `#f472b0` |
| Decor domes | `#f353e6` |
| UI primary pink (site token `--primary`) | `#ffa0d1` |

Estimated from screenshots [EST]:

| Use | Hex (approx.) |
|---|---|
| Ground outside the venue (night) | `#2a1466` to `#4a22b0` violet |
| Camping / outer field (night) | `#141a4a` navy |
| Lawns (night) | `#1f4a2e` |
| Paths / asphalt (night) | `#4a4e6e` slate blue |
| Plaza paving (night) | `#5a5670` |
| Side panel background | `#0c0d10` |
| 2D poster: background mint | `#a8f58c` |
| 2D poster: legend panel green | `#86cc78` |
| 2D poster: stage / marker magenta | `#e6007e` |
| 2D poster: letter-badge purple | `#7b1f8c` |
| 2D poster: paths cream | `#f6ead9` |
| 2D poster: sea | `#8fd4f0` |

---

## 2. Real-world location

- **Where**: on the Black Sea coast between Costinești and Tuzla, Constanța county, Romania. Nearest town: **Costinești** (the venue sits on its northern edge). [V-site]
- **Venue centre (best estimate): 43.964672 N, 28.643956 E.** This is the origin the official map widget projects everything from, and it falls on the central plaza. [V-code]
- NIBIRU Arena (main stage area): 43.96352 N, 28.64302 E. [V-site, from the map's event data]
- Google Maps place "NIBIRU Costinesti" (the link on the official site): pin at 43.9618116 N, 28.645624 E, which is about 330 m south-south-east of the centre, at the southern edge by Str. Henri Coandă. [V-site link → Google redirect]
- Surroundings, from the official 2D poster [V-site]: **Marea Neagră (sea) to the east**, beyond Str. Emil Costinescu and a beach strip; Str. Henri Coandă and Costinești town to the south; the Constanța–Costinești railway along the west edge, with Gara Costinești at the south-west; DN39 road further west; parking, bus station and a heliport to the north-west across the railway; camping to the north.
- Address given by a third-party listing: Strada Henri Coandă, 907090 Costinești. [V-press]
- Size: the fenced core measures roughly **525 m east–west by 450 m north–south** (from the building footprints), which matches the "21 hectares" quoted in press. The whole planned resort is quoted as 1.6 million m². [V-code + V-press]

**Confidence**: high (within ~50 m) for the centre and the Arena, because three independent sources agree (widget origin, per-stand lat/lng from the API, Google place). The shoreline position is an estimate: I put the water's edge about 350–450 m east of the centre.

---

## 3. Zones and positions

Coordinates are from the official widget's GeoJSON [V-code], converted with the projection in section 1.

- **Metres**: x = east, y = north, from the centre above.
- **Normalised**: metres ÷ 260, so the fenced venue fills the −1..1 box (x: west→east, y: south→north). Values beyond ±1 are outside the fence (camping, parking, sea).
- **Size** is the footprint's bounding box in metres (east–west × north–south).

### Stages and venues

| Zone | x, y (m) | Normalised x, y | Size (m) | Notes |
|---|---|---|---|---|
| **NIBIRU Arena** (fenced arena, poster "A") | −82, −128 | **−0.32, −0.49** | 184 × 133 | Biggest zone. Described on the map as the Beach, Please! hub and main arena. Asphalt floor, two round lawns. |
| Arena main stage ("Scena 02") | −70, −166 | −0.27, −0.64 | 66 × 41 | Largest stage. On the arena's south side, facing north. |
| **NIBIRU Central Stage** (poster "B") | 179, 36 | **0.69, 0.14** | 41 × 48 | Second stage, east side near the sea, facing west onto the promenade. |
| Beer Garden stage ("Scena 01") | −202, 131 | −0.78, 0.50 | 13 × 10 | Small secondary stage. |
| Berăria NIBIRU / Beer Garden (poster "C") | −194, 154 | −0.75, 0.59 | 66 × 75 | 1,000 seats, long tables, north-west corner. |
| The Fool, stand-up comedy (poster "D") | 40, −83 | 0.15, −0.32 | 33 × 26 | |
| NIBIRU Space Theater (poster "I") | 52, −48 | 0.20, −0.18 | 23 × 40 | Outdoor screen on the east wall of Mina Square, seats in front. |
| Mina Square (central landmark block) | 41, −43 | 0.16, −0.17 | 25 × 44 | 10 m tall, the tallest block in the centre. |
| Piațeta NIBIRU, central plaza (poster "V") | 26, 16 | 0.10, 0.06 | ~350 × 270 paved area | Dense cluster of small shops and food kiosks. |

Relative stage size: Arena stage (66 m wide) ≫ Central Stage (41 m) ≫ Beer Garden stage (13 m).

Press says the 2026 festival ran three stages: the main "Beach, Please!" stage, "The Essence" stage and "NIBIRU Arena" [V-press]. The map does not use the first two names, so which map stage carried which festival name is **not verified**. My reading: main stage = Arena stage; The Essence = Central Stage [GUESS].

### Entrances

| Zone | x, y (m) | Normalised | Size (m) | Notes |
|---|---|---|---|---|
| Poarta Acces 1 (north-west gate) | −145, 183 | **−0.56, 0.70** | 22 × 18 | Faces the parking / bus station / railway crossing. Top-up booths 01–04 beside it. |
| Poarta Acces 2 (south gate) | 77, −207 | **0.30, −0.80** | 29 × 14 | Faces Str. Henri Coandă / Costinești. Medical point, MAI and vending next to it. |

The 2D poster draws two entrance pins: one at the north-west by the railway, one at the south-east corner [V-site]. That agrees with the two gates above.

### Camping, parking, transport (outside the fence)

| Zone | x, y (m) | Normalised | Size (m) |
|---|---|---|---|
| Camping | 114, 341 | 0.44, 1.31 | 531 × 236, directly north |
| Bus Stop (Stație autobuz) | −278, 378 | −1.07, 1.45 | 165 × 226 |
| Parking 1 | −364, 647 | −1.40, 2.49 | 294 × 321 |
| Parking 2 | −659, 492 | −2.53, 1.89 | 284 × 257 |
| Railway line | x ≈ −300 to −340 | ≈ −1.2 to −1.3 | runs north–south along the west side |
| Heliport | north-west, by the parking | not in 3D data | shown only on the 2D poster |

Beach, Please! says its official camping is about 200 m from the gates [V-site].

### Food, bars, top-up

| Zone | x, y (m) | Normalised | Notes |
|---|---|---|---|
| Food row, north promenade (Pizza Vibe → Sea You Noodles, ~12 units) | −40, 134 → 88, 86 | −0.15, 0.52 → 0.34, 0.33 | Curved row of 13 × 12 m kiosks. |
| Central food + shops cluster (KFC, Taco Bell, Burgerini, Dabo…) | ~30, 20 | 0.12, 0.08 | About 130 × 80 m of small 5–14 m units. |
| East food strip (Reina → Lotto) | 92, 15 → 107, −62 | 0.36, 0.06 → 0.41, −0.24 | Runs north–south. |
| Beer Garden food (Cartofisserie, Gyros, BBQ…) | ~−200, 180 | −0.77, 0.69 | |
| Bars (numbered BAR 01–16) | 01: −184, 181 · 02: −214, 161 · 03: −93, 158 · 05: −52, 137 · 06: −53, 98 · 07: −138, 66 · 08: −94, 51 · 09: 128, 48 · 10: 39, 5 · 11: 158, −14 · 12: −89, −30 · 13: −95, −90 · 14: 82, −95 · 15: 120, −122 · 16 (VIP): −17, −142 | divide by 260 | 6–24 m boxes. BAR 12 (24 × 56) is the Red Bull bar by the arena. |
| Brand bars | Jägermeister −59, 3 · Tuborg −73, 5 · Red Bull −74, −35 · Ursus Remix 152, −75 · Ursus Beer Station 98, −70 · House of Glo −100, −80 | divide by 260 | |
| LIDL store | 210, −22 | 0.81, −0.08 | 45 × 39, far east. Two LIDL towers at −69, −22 and −115, 58. |
| Top-up points (16) | near gate 1 (−145, 215) · north-east (105, 70) · east (166, −41) · arena (−84, −55) · south-east (107, −150) | | 6 × 4 m booths. |

About 100 food entries, 15 nightlife/bar entries and 8 coffee entries are listed [V-site]. The site says "30+ restaurants".

### Toilets, medical, help

| Zone | x, y (m) | Normalised | Size (m) |
|---|---|---|---|
| WC 1 | −230, 172 | −0.88, 0.66 | 24 × 30, north-west by the Beer Garden |
| WC | 108, 78 | 0.42, 0.30 | 30 × 23, north-east, near Central Stage |
| Cort Medical (medical tent) | −262, 115 | −1.01, 0.44 | 48 × 54, west edge |
| Medical (first-aid point) | 104, −195 | 0.40, −0.75 | 4 × 6, by the south gate |
| Help Desk | 161, −50 | 0.62, −0.19 | 4 × 6 |
| MAI (police / interior ministry) | 100, −206 and −171, 182 | 0.38, −0.79 and −0.66, 0.70 | one at each gate |

The 2D poster legend also lists facilities that have no named building in the 3D data: tickets, check-in, lockers (Fanbox), ATM, deposit-return (Sistem de garanție). Their positions are not readable from the data.

### VIP

| Zone | x, y (m) | Normalised | Size (m) |
|---|---|---|---|
| Ultra VIP ("VIP Zone") | −115, −116 | −0.44, −0.45 | 23 × 27, inside the arena, west side, raised (6.4 m) |
| BAR 16 · VIP | −17, −142 | −0.07, −0.55 | 20 × 24, inside the arena, east of the stage |
| House of Glo (premium lounge) | −100, −80 | −0.38, −0.31 | 26 × 27 |

### Experiences and landmarks

| Zone | x, y (m) | Normalised | Notes |
|---|---|---|---|
| Hype Play (playground, poster "E") | 41, −170 | 0.16, −0.65 | 67 × 114, three storeys, zip-line, ninja course. Site says 3,500 m². |
| Parc de distracții (amusement park, poster "F") | ~−110, 180 | −0.42, 0.69 | Go-kart track (−119, 199), Pendul (−121, 174), Fly Tower (−107, 167), Enterprise (−94, 186), game stalls. Rides ~10 m tall. |
| Roata Panoramică (ferris wheel, poster "H") | −152, 97 | −0.58, 0.37 | |
| Muzeul Planetelor (poster "G") | ~−170, −10 | −0.65, −0.04 | ~20 coloured spheres, 2–7 m, scattered over 150 × 70 m of lawn on the west side. |
| Two pink domes | −32, −14 and 7, −29 | −0.12, −0.05 and 0.03, −0.11 | 6 m, on the central lawns. |
| Roller rink | −222, 94 | −0.85, 0.36 | 43 × 37 |
| Basketball court | −66, 82 | −0.25, 0.32 | 30 × 23 |
| Padel courts (2) | −46, 75 and −35, 70 | −0.18, 0.29 | 17 × 23 each |
| Brand totems | eMAG −143, 123 · VOYO −85, 66 · Hype Play 46, −114 | | tall sign pylons |
| Tiroliana LIDL (zip-line, poster "J") | between the two LIDL towers | ≈ −0.35, 0.07 | exact line is my inference [GUESS] |

### Beach

- "Love Beach" is labelled on the 3D map as the festival's beach zone with sunbeds and direct sea access [V-code]. Its marker is at 73, −81 (0.28, −0.31).
- A sand surface in the data sits at 157, −137 (0.60, −0.53), about 130 × 195 m, in the south-east.
- The sea itself is not modelled as a named feature. On the 2D poster it is the whole east edge. For our map: put a beach strip at x ≈ +1.1 to +1.3 and water beyond x ≈ +1.3 [EST].

### Art installations and "The Portal"

- **"The Portal" is not on the official 3D map, the 2D poster legend, the Nibiru site, or the Beach, Please! site, and two web searches found no press mention of it.** I could not verify that it exists or where it stands.
- Installations the map does show: the Planets Museum spheres, the two pink domes, the Space Theater screen, brand totems, the ferris wheel, and "Expo Reptile", "The Bus" and "Eclipse Music Spot" on the poster.
- **[GUESS] placement for our own Portal**: on the open central lawn between the two pink domes, about −12, −22 m (**−0.05, −0.08**), facing north toward the plaza. It is free ground on the main walking axis between the plaza and the arena, visible from both gates. A ring 10–12 m across would read at the same scale as the domes and planets. Move it freely; nothing ties it to that spot.

### Data caveats

- The stand API mixes real records with placeholder ones laid out on a regular grid (flagged `is_dummy` or type `agent`), and one Arena record has a clearly wrong latitude. I used the GeoJSON footprints as the source of truth and the API only to cross-check.
- The 2D poster is drawn rotated a few degrees and is not to scale. Use the metre coordinates above, not the poster, for geometry.
- This is the 2026 layout. The 2027 festival layout has not been published.

---

## 4. Dates, line-up, attendance

### Beach, Please! 2027 [V-site]

- **7–11 July 2027** (Wednesday–Sunday, five days), at Nibiru, Costinești.
- Line-up announced so far: **Lil Uzi Vert, Yeat, Swae Lee, Trippie Redd, Ken Carson**, with more to come. No days or stages assigned, and no stage names published.
- Five-day passes from €189 (General Access), up to €559 (Ultra VIP + Golden Circle). Minimum age 14.
- Camping from €49–75 for the five days (the page gives both figures).
- Founders named on the official About page: Selly (CEO, co-founder) and George Carabelea (co-founder). **Global Records is not mentioned there**; I could not confirm its role from the official site.

### Beach, Please! 2026 (fifth edition) [V-site + V-press]

- 8–12 July 2026, same site.
- Headliners: Playboi Carti, Future, Don Toliver, Tyla, Yeat, Quavo. "200+ artists".
- Stages per press: main Beach, Please! stage, The Essence, NIBIRU Arena. Wikipedia describes four stages; sources disagree.
- Attendance (all organiser figures, mostly advertorial):
  - **600,000+ visits over five days** (official About page; it does not say unique people).
  - **155,000 in a single day** (Saturday, day 3), the festival's record day.
  - 90,000 at the opening.
  - The homepage also says "150,000+ participants".
  - A third-party directory lists capacity as 99,000. No official capacity figure is published.

### Nibiru resort [V-site]

- 2027 season: **24 June – 5 September 2027** (74 days, 150+ events).
- 2026 season: 53 operating days, **over 2 million visitors**, 2.6 million visits including Beach, Please!, average 42,000 per day, 350+ events, 500 artists.
- Investment "over €50 million" [V-press].
- Other 2027 festivals at NIBIRU Arena: Galaxia (15–18 July), Nebula X (22–25 July), Rock Days (31 July–1 Aug), K-Pop Days (6–8 Aug), STARDUST (13–15 Aug), RETROGRADE (27–29 Aug).
- Official apps exist for both Nibiru and Beach, Please! (iOS and Android).

---

## 5. Brand identity

### NIBIRU [V-site]

- **Logo**: white wordmark "NIBIRU" in a wide, extended, geometric sans with cut-away strokes (the B and R are open, stencil-like), preceded by a round planet glyph made of a circle crossed by two curved swooshes. On the poster the wordmark is black.
- **Colours**: black background `#000000`, white text `#ffffff`, primary pink `#ffa0d1` (buttons, active states), pink text accent `#ffa4d7`, deeper pinks `#f872b7` / `#ed4b9b` / `#db2475`, soft purple `#c1a5fc`, sky blue `#bce7ff`, gold `#d9b24d`. Hero imagery is neon magenta, violet and cyan night aerials under haze.
- **Typography**: Helvetica Now Display in all weights. Headings bold, uppercase, slightly tight tracking. Buttons are full pills, black text on pink. Cards have 24 px radius.
- **Feel**: space / planet theme, glossy night-club pink on black, family-friendly rather than gritty.

### Beach, Please! [V-site]

- **Logo**: a neon-green inverted triangle with a hand-drawn, slanted "BEACH, PLEASE!" wordmark in white with black outline laid across it.
- **Colours**: near-black `#050505`, pure neon green `#00ff00` (every call-to-action), white text. Photography is tinted electric blue and violet; artist cards use green laser bursts.
- **Typography**: display font "Gravity", a tall condensed all-caps face in the Impact family, for headlines at very large sizes; Geist for body and UI; buttons uppercase, weight 800, full pills.
- **Feel**: loud, hip-hop, rave-poster. Tagline on the homepage calls it the world's largest hip-hop festival.

For Nibi: pink-on-black reads as Nibiru, green-on-black reads as Beach, Please!. Pick our own accent so we are not mistaken for either.

---

## 6. How this was checked

- Loaded https://nibiru.net/harta in the browser, declined non-essential cookies, and took screenshots of: the default 3D view, a zoomed 3D view of the central plaza, the 2D poster view at full width, and two close-ups of the poster legend. The descriptions in section 1 were written against those.
- Read the map widget's own data (GeoJSON in its script bundle, plus the stand list the page loads) to get real coordinates instead of eyeballing them.
- Cross-checked the centre against the Google Maps link on the official site.
- No sign-in, no form submissions, no file downloads.
- Not checked: the Beach, Please! mobile app's map, the Wikipedia article itself, and romania-insider.com (rate-limited).

## Sources

- https://nibiru.net/ · https://nibiru.net/harta · https://nibiru.net/despre
- https://beach-please.ro/ · https://beach-please.ro/line-up · https://beach-please.ro/about
- https://www.g4media.ro/beach-please-in-ziua-3-155-000-de-participanti-intr-o-singura-zi-future-si-quavo-pentru-prima-data-live-in-romania-iar-nibiru-isi-dezvaluie-viitorul.html (advertorial)
- https://www.g4media.ro/beach-please-2026-a-deschis-oficial-nibiru-in-fata-a-90-000-de-oameni-si-a-dat-startul-celei-mai-mari-editii-din-istoria-festivalului.html
- https://www.revistabiz.ro/se-deschide-beach-please-iar-apoi-se-deschide-si-nibiru-cea-mai-noua-statiune-de-pe-litoral/
- https://ra.co/news/83273
- https://festt.io/en/festivals/beach-please
- https://en.wikipedia.org/wiki/Beach,_Please!_Festival (via search summary only)
