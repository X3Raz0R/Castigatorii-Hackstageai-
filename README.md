# Nibi

A camera-first festival app for Nibiru, and the big round portals it throws photos onto. Open the
app and it is already the camera; flick the phone up and the photo lands on the photo wall. There are three portals: the photo wall (the only one photos are thrown at), a golf
course and a mirror that changes you. One page at `http://localhost:5180` plays all three: keys `1`, `3`, `4`
switch, and "Vezi live" on a phone puts that phone's portal on the screen.

**Android app:** download `nibi-demo.apk` from [Releases](https://github.com/X3Raz0R/Castigatorii-Hackstageai-/releases/latest) (a debug build; the phone asks
to allow installing from this source). It needs the portal laptop on the same Wi-Fi to throw photos.

Hackathon build (Android phone + a laptop that plays the portal). **Start with
[`docs/BRIEF-V2.md`](docs/BRIEF-V2.md)**, the current product.

| Path | What |
|---|---|
| `app/` | Phone app: Vite + React + TypeScript, wrapped with Capacitor for Android |
| `portal/` | Portal page and the local relay the phones talk to |
| `shared/` | Contracts shared by every part; v2 protocol in `v2.ts` |
| `pitch/`, `POZE pitch/`, `video/` | Script, deck, submission text, captures, film |
| `docs/` | Brief, costs, research, setup guides |

```
cd app
npm install
npm run dev        # http://localhost:5173, phone-sized viewport
```

```
cd portal
npm install
npm run demo       # http://localhost:5180; the first run downloads the tracking models
```

Android build and install: [`docs/ANDROID.md`](docs/ANDROID.md).

## The portal mirror (key `4`)

Live camera, sponsor looks, drawn on the laptop without internet. `S` real
beside changed, `B` type your own brand, `Space` a 3-2-1 photo taken home by QR, `N` sponsor report,
`V` a recorded film when there is no camera.

The AI mirror is a pre-rendered film, not live: key `5` from any mode (or `R` and the "Realist, cu AI" button in the
mirror) plays it over the screen, about 24 seconds, then the screen is back where it was; `5` or `Esc` ends it sooner.
The file (`portal/public/film/oglinda-ai.mp4`) is not in git; without it the key does nothing.

**How it earns.** A sponsor buys a look: €1,500–3,000 an evening, €7,500–15,000 a week or
€30,000–60,000 a season. These are our estimates, not tested prices
([`docs/PORTAL-COSTS.md`](docs/PORTAL-COSTS.md)). The report counts mirror appearances
("apariții în oglindă"), not unique people.

## Real and simulated

- **Built:** camera, throw, photo wall, golf, 3D map, mirror. What ran on a real phone is ticked in
  [`pitch/script-ro.md`](pitch/script-ro.md), section 4.
- **Simulated:** friends, positions and routes on the map. The mirror opens on a Coca-Cola look (shirt and can), shown with the agreement the team has; its other brands are invented.
- **Not live:** the AI mirror is a film rendered ahead of time.
- **Not built:** live video between portals, automatic photo filter, sending reports to sponsors.

## Credits

three.js, MapLibre GL, React, Capacitor, MediaPipe Tasks Vision (body tracking, on the laptop).
Mixkit stock film, free licence, for testing the mirror; not in
git. Full list with licences: [`pitch/submission.md`](pitch/submission.md).
