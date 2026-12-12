# Nibi

The festival layer for Nibiru / Beach, Please!: your crew live on a 3D map of the venue, stages
that play the artist on now, live stage cameras, walking routes, city-named gates as meeting
points, the Portal, chat and calls — built to work on one bar of signal.

Hackathon build (Android). **Start with [`docs/HANDOFF-STATE.md`](docs/HANDOFF-STATE.md)** for
what works, what is unproven and what is next.

| Path | What |
|---|---|
| `app/` | Phone app: Vite + React + TypeScript, wrapped with Capacitor for Android |
| `shared/` | Contracts shared by every part (types, 16-byte location packet, room names) |
| `supabase/` | Database schema and the production token function |
| `docs/` | Architecture, handoffs, research, setup guides |

```
cd app
npm install
node scripts/fetch-snippets.mjs   # song snippets are not in git
npm run dev                       # http://localhost:5173, phone-sized viewport
```

Without a `.env.local` at the repo root the app runs on a built-in mock backend with simulated
friends. Cloud setup: [`docs/CLOUD-SETUP.md`](docs/CLOUD-SETUP.md). Android build and install:
[`docs/ANDROID.md`](docs/ANDROID.md).
