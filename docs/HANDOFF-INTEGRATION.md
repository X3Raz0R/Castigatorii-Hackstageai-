# Handoff: integrate, review and fix the phone app

> **Pentru om:** pornește un terminal Claude pe cheie API în folderul repo-ului și scrie:
> „Citește `docs/HANDOFF-INTEGRATION.md` și fă tot ce scrie acolo.” Restul e pentru Claude.

---

You are taking over the **phone app (`app/`)** of Nibi from Claude 1, whose agent swarm has just
finished writing it. Eleven agents wrote the foundation and eight feature modules in parallel
without seeing each other's code. Your job is to make it one working app. Hackathon deadline:
Saturday 12 December 2026, about 22:00. Work autonomously; use subagents where it helps.

## Read first

1. `docs/ARCHITECTURE.md` — product decisions, file ownership, fixed entry points, store APIs,
   design system, low-bandwidth principles.
2. `shared/contracts.ts`, `shared/wire.ts`, `shared/rtc.ts`.
3. `docs/agent-reports.md` — each agent's own report: what it built, what is simulated or
   untested, and its open integration notes. Treat these as claims to check, not facts.
4. `docs/ANDROID.md` and `docs/CLOUD-SETUP.md` if present.

## Ownership

- You now own **all of `app/` and `supabase/`**. Nobody else is writing there.
- Do not touch `portal/`, `video/`, `pitch/` (other Claudes own them).
- `shared/`: change a contract only if it is genuinely wrong; note the change at the bottom of
  `docs/HANDOFF.md` under "Contract changes", because `portal/` uses the same files.
- Versions are newer than most training data (React 19.3, TypeScript 7, Vite 8, maplibre-gl 6,
  motion 15, zustand 5, Capacitor 9): read the `.d.ts` in `node_modules` before guessing an API.
- You may run `npm install` in `app/` if a dependency is truly missing.
- Git: stage only `app supabase docs shared`; never `git add -A`; commit when a step is green;
  push only when the human says so.

## Step 1 — Integrate (must end green)

Run everything from `app/`.

1. `npx tsc -p tsconfig.app.json --noEmit` — fix every error properly. Reconcile both sides to
   the contract in `ARCHITECTURE.md`; do not silence real mismatches with casts.
2. Search `app/src` for `TODO(integration)` and resolve each one for real.
3. Confirm every fixed entry point in `ARCHITECTURE.md` is a real implementation (no leftover
   stub rendering an empty state), and that `App.tsx` mounts all hosts and overlays.
4. Trace and wire the cross-feature flows:
   - ticket scan → profile → signed-in shell;
   - stage tap → snippet plays → second tap or long-press → stage sheet → "Take me there" →
     route on the map; tap outside → music stops;
   - friend bubble → friend sheet → message / audio call / video call / route;
   - gate → gate sheet (two points of view, swap) → "Call the Portal" on the custom gate;
   - chat pin → route; photo taken offline → saved to gallery → sent when link is `online`;
   - settings → language switch updates every screen; invisible mode stops publishing;
     demo-crowd toggle; stage camera mode.
5. `npx vitest run` — fix failures (fix the code if the code is wrong, the test if the test is).
6. `npm run build` — must succeed. Report bundle sizes; lazy-load heavy, rarely used pieces
   (MediaPipe, LiveKit, MapLibre) where a dynamic import is cheap.
7. Song snippets: if `app/public/snippets/` has no audio files, run
   `node scripts/fetch-snippets.mjs` (the team approved Deezer's free 30-second previews).
8. Android: `npx cap sync android`, then build the debug APK with the exact command in
   `docs/ANDROID.md` (`JAVA_HOME` = `C:\Program Files\Android\Android Studio\jbr`,
   SDK at `%LOCALAPPDATA%\Android\Sdk`). Report the APK path and size.

## Step 2 — Review (three independent read-only subagents, then verify)

Give each reviewer `ARCHITECTURE.md`, the contracts, and one lens. Ask for findings verified by
reading the code path end to end, each with file, line, a concrete failure scenario and a fix.

- **Correctness on a real Android phone**: the flows in step 1.4; MQTT subscribe/resubscribe and
  retained 16-byte packets in the cloud backend; audio autoplay inside a WebView and asset paths
  under `https://localhost`; offline send then reconnect (ordering, duplicates); incoming call
  while another overlay is open; camera/microphone permissions; overlay stack and the hardware
  back button; leaks (listeners, intervals, MediaStreams, map markers); races at boot.
- **Design craft** against "Apple-slick, festival night" (load the `design-review` and
  `design-deslop` skills if available): hierarchy and focal point per screen, hard-coded
  colours/radii/spacing instead of tokens, touch targets under 44 pt, safe-area mistakes, missing
  loading/empty/error/offline states, Romanian text overflow, contrast on glass over a bright
  map, janky motion, anything generic or AI-looking.
- **The weak-signal promise** (the core of the pitch): nothing on the Nibiru map needs the
  network; snippets and programme are bundled; a location update is really 16 bytes and not also
  sent as JSON; no polling or chatty refetches; the outbox holds media until `online`, text until
  not `offline`, and survives a restart; video never auto-starts on a weak link; reconnects back
  off with jitter; data-usage counters are honest; background pings are about one per 60 s and
  stop when invisible or signed out; battery hazards.

## Step 3 — Fix

For each finding decide whether it is real (reviewers are sometimes wrong — say why if not),
fix real ones at the root, blockers and majors first. Then typecheck, tests, build and APK again.

## Step 4 — Report back

Write `docs/INTEGRATION-REPORT.md`: what you fixed, each review finding with its outcome
(fixed / not real / deferred, one line each), what still does not work or is only simulated,
and the final typecheck / test / build / APK numbers. Claude 1 will then test the app in a
browser and on the phones from that report, so be exact and honest about gaps.
