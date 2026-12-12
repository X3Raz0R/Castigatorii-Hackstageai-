# Nibi

A camera-first festival app for Nibiru, and the big round portals it throws photos onto. Open the
app and it is already the camera; flick the phone up and the photo lands on the portal. The same
portal is also a photo mosaic, a golf course and a mirror that changes you.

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

Live camera, nine sponsor looks with invented brands, drawn on the laptop without internet. `S` real
beside changed, `B` type your own brand, `Space` a 3-2-1 photo taken home by QR, `N` sponsor report,
`V` a recorded film when there is no camera.

`R` is the realistic mirror: the camera goes through a video model on fal.ai, Decart Lucy 2.6
($0.02/s) or, with `E`, Eden Live 5B by VAST ($0.0035/s). It needs internet and `FAL_KEY` in
`.env.local`. In this mode video leaves the laptop, so people must agree before standing in front.

**How it earns.** A sponsor buys a look: €1,500–3,000 an evening, €7,500–15,000 a week or
€30,000–60,000 a season. These are our estimates, not tested prices
([`docs/PORTAL-COSTS.md`](docs/PORTAL-COSTS.md)). The report counts mirror appearances
("apariții în oglindă"), not unique people.

## Real and simulated

- **Built:** camera, throw, mosaic, golf, 3D map, mirror. What ran on a real phone is ticked in
  [`pitch/script-ro.md`](pitch/script-ro.md), section 4.
- **Simulated:** friends, positions and routes on the map. All mirror brands are invented.
- **Not proven:** the realistic mirror. Wired and tested only against a simulated model; it has not
  yet run with a real key.
- **Not built:** live video between portals, automatic photo filter, sending reports to sponsors.

## Credits

three.js, MapLibre GL, React, Capacitor, MediaPipe Tasks Vision (body tracking, on the laptop),
@fal-ai/client (realistic mirror). Mixkit stock film, free licence, for testing the mirror; not in
git. Full list with licences: [`pitch/submission.md`](pitch/submission.md).
