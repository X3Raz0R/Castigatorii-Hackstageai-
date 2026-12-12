# Nibi — instructions for any Claude working in this repo

**Current product: `docs/BRIEF-V2.md` (v2). It overrides the older docs.** v2 code: `shared/v2.ts`,
`app/`, `portal/`. Mockups: `docs/ui/`.

Then, in this order:

1. `docs/HANDOFF-STATE.md` — history of v1; useful only for the map and the Android build.
2. `docs/ARCHITECTURE.md` — product decisions, file ownership, design system, rules.
3. `shared/contracts.ts` — every shared type and the `Backend` interface.
4. `docs/SETUP-NEW-LAPTOP.md` — if this machine has not run the project before.

## How this team works (standing instructions from the human)

- **The lead session only orchestrates.** If you are the main session on the top model, plan,
  decide, write briefs and check results; every subagent or workflow agent you spawn runs on
  **Opus** (`model: 'opus'`). The human asked for this explicitly because parallel agents on the
  top model burn the subscription window in under an hour.
- Large fan-outs can also go to extra `claude` terminals opened in this folder; give each one
  a whole task from `docs/HANDOFF.md`. Type the task into the terminal yourself or ask the human
  to — messages between sessions are held for approval there and expire.
- Never ask for API keys or passwords in chat. Keys live in `.env.local` at the repo root, which
  the human fills in and which is never committed.
- The human writes in Romanian; answer in Romanian. Code, comments and docs for agents are in English.
- The human wants progress, not check-ins: decide and move, but say plainly what is untested
  or simulated. Do not claim something works on a phone unless it ran on a phone.

## Hard rules for the code

- Versions are newer than most training data (React 19.3, TypeScript 7, Vite 8, maplibre-gl 6,
  motion 15, zustand 5, Capacitor 9). Read the `.d.ts` in `node_modules` before using an API.
- All network access goes through `backend` (`app/src/lib/backend`). No feature imports
  Supabase, MQTT or LiveKit token code directly.
- Keep the low-bandwidth principles in `docs/ARCHITECTURE.md` true; they are the pitch.
- Two writers never work in the same folder. Ownership is in `docs/ARCHITECTURE.md`.
- Song snippets and the APK are not in git. After a clone run
  `node scripts/fetch-snippets.mjs` in `app/` before building.

## Skills and commands shipped with the repo

`.claude/skills/`: `frontend-design`, `ui-ux-pro-max`, `interface-design` (UI work),
`remotion-best-practices` (pitch video), `stud-ui-clean-roblox`
(unrelated to Nibi, kept at the human's request). `.claude/commands/`: `design-deslop`,
`design-review`. Use the design ones whenever you build or review UI.

## Verify before you say done

From `app/`: `npx tsc -p tsconfig.app.json --noEmit`, `npx vitest run`, `npm run build`, and for
anything visual run `npm run dev` and look at it in a phone-sized viewport.
