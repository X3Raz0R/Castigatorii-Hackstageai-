# Nibi — architecture and working rules

Nibi is the festival app for **Nibiru / Beach, Please!**: find your friends on a 3D map, hear and
watch what is on each stage, walk a route to it, chat and call, and use the **Portal gates** —
all designed to keep working on one bar of signal.

Hackathon build: Android only, 12 hours, two real phones plus a laptop acting as the Portal.

## Repo layout

| Path | What | Owner |
|---|---|---|
| `shared/` | Contracts used by every part: `contracts.ts` (types, `Backend` interface, room/topic names), `wire.ts` (16-byte location packet), `rtc.ts` (LiveKit token). No dependencies. | Claude 1 |
| `app/` | Phone app: Vite + React 19 + TypeScript 7, wrapped with Capacitor 9 for Android. | Claude 1 |
| `supabase/` | `schema.sql` and the production token function. | Claude 1 |
| `portal/` | Portal kiosk web app (laptop + webcam + big screen): sponsor T-shirt filter, blur, delay, obscene-gesture detector. | Claude 2 |
| `video/` | Remotion pitch video. | Claude 2 |
| `pitch/` | Deck. | Claude 2 |
| `docs/` | This file, `HANDOFF.md`, `venue-research.md`. | both |

Never edit another owner's folder. If a contract in `shared/` has to change, change it in one
commit and say so in `docs/HANDOFF.md` under "Contract changes".

## Stack (versions are newer than most training data — read the types in `node_modules`)

- React 19.3, TypeScript 7 (`erasableSyntaxOnly`: no enums, no parameter properties;
  `verbatimModuleSyntax`: use `import type` for types), Vite 8.
- State: zustand 5. Animation: `motion` 15 (`import { motion } from 'motion/react'`).
- Map: `maplibre-gl` 6. Icons: `lucide-react`. Fonts: Inter Variable (UI), Unbounded Variable (brand).
- Realtime media: `livekit-client`. Messaging transport: `mqtt` over WebSocket. Data: `@supabase/supabase-js`.
- Local persistence: `idb-keyval`. QR: `jsqr` (scan), `qrcode` (render). Vision: `@mediapipe/tasks-vision`.
- Native: Capacitor 9 (`geolocation`, `app`, `network`, `haptics`, `status-bar`, `filesystem`, `preferences`).

Imports: `@/…` = `app/src/…`, `@shared/…` = `shared/…`.

**Only the Android/location agent may run `npm install`.** Everyone else uses what is installed
or writes the small thing by hand. Concurrent installs corrupt `node_modules`.

## Low-bandwidth principles (this is the pitch — keep them true)

1. Everything static ships inside the app: map geometry, programme, artist images, song snippets.
2. A location update is **16 bytes** (`shared/wire.ts`) on a retained MQTT topic. No JSON, no polling.
3. The app is offline-first: writes go to a local outbox and flush when the link allows.
   Text sends on any link; photos and voice wait for `online` (not `weak`).
4. Video is the only heavy feature and is always optional: adaptive, lowest layer first,
   falls back to audio, never autoplays on a `weak` link.
5. The UI shows the link state and the bytes used, so the claim is visible in the demo.

## The Backend seam

All network access goes through `backend` (`@/lib/backend`), typed by `Backend` in
`shared/contracts.ts`. `mock` (simulated friends, localStorage, cross-tab via BroadcastChannel)
is used when `.env.local` has no keys; `cloud` when it does. UI code never imports Supabase,
MQTT or LiveKit token code directly. LiveKit rooms are joined through `@/lib/rtc`.

## App structure and file ownership

```
app/src/
  main.tsx, App.tsx              shell: onboarding gate, tab host, overlay host      [foundation-ui]
  styles/tokens.css, base.css    design tokens                                        [foundation-ui]
  ui/                            primitives (see Design system)                       [foundation-ui]
  lib/i18n.ts                    useStrings()                                         [foundation-ui]
  state/ui.ts                    tabs, overlays, toasts                               [foundation-ui]
  features/settings/             settings sheet                                       [foundation-ui]

  lib/env.ts, ids.ts, geo.ts, storage.ts, platform.ts, hash.ts                        [foundation-data]
  lib/backend/index.ts, mock.ts, sim.ts                                               [foundation-data]
  state/session.ts, friends.ts, link.ts, chat.ts (+ skeletons of map/player/call)     [foundation-data]
  data/ (skeleton + API)                                                              [foundation-data]

  lib/rtc/                       LiveKit wrappers: useLiveRoom, VideoTile, LiveView   [foundation-rtc]

  features/map/  state/map.ts  data/venues.ts stages.ts gates.ts walkways.ts          [map]
  features/stage/  state/player.ts  data/lineup.ts  scripts/fetch-snippets.mjs        [stage]
  features/onboarding/  features/ticket/  features/friends/  lib/qr/  lib/contacts.ts [identity]
  features/chat/  (may extend state/chat.ts)                                          [chat]
  features/call/  state/call.ts                                                       [call]
  features/portal/                                                                    [portal-app]
  lib/backend/cloud/   ../supabase/                                                   [cloud]
  features/location/   app/android/  capacitor.config.ts  native plugins             [android]
```

A feature owns its folder. To use another feature, import only its documented entry points
below or call a store action. Do not edit files outside your ownership; if something you need
is missing, add a clearly marked `TODO(integration): …` comment in **your** file and work around it.

### Fixed entry points (the shell imports exactly these)

| Where | File | Export |
|---|---|---|
| no session | `features/onboarding/Onboarding.tsx` | `Onboarding()` |
| tab `map` | `features/map/MapScreen.tsx` | `MapScreen()` |
| tab `chat` | `features/chat/ChatTab.tsx` | `ChatTab()` |
| tab `crew` | `features/friends/CrewTab.tsx` | `CrewTab()` |
| tab `ticket` | `features/ticket/TicketTab.tsx` | `TicketTab()` |
| always mounted | `features/location/LocationHost.tsx` | `LocationHost()` |
| always mounted | `features/call/CallHost.tsx` | `CallHost()` — incoming-call banner, ringtone |
| always mounted | `features/stage/PlayerHost.tsx` | `PlayerHost()` — the `<audio>` element + now-playing pill |
| overlay `stage` | `features/stage/StageSheet.tsx` | `StageSheet({ stageId })` |
| overlay `gate` | `features/portal/GateSheet.tsx` | `GateSheet({ gateId })` |
| overlay `portalCall` | `features/portal/PortalCallScreen.tsx` | `PortalCallScreen({ gateId })` |
| overlay `friend` | `features/friends/FriendSheet.tsx` | `FriendSheet({ userId })` |
| overlay `addFriend` | `features/friends/AddFriendSheet.tsx` | `AddFriendSheet()` |
| overlay `conversation` | `features/chat/ConversationScreen.tsx` | `ConversationScreen({ convId })` |
| overlay `camera` | `features/chat/SnapCamera.tsx` | `SnapCamera({ convId })` |
| overlay `call` | `features/call/CallScreen.tsx` | `CallScreen()` |
| overlay `stageCam` | `features/stage/StageCamScreen.tsx` | `StageCamScreen()` — a phone acting as a stage camera |
| overlay `settings` | `features/settings/SettingsSheet.tsx` | `SettingsSheet()` |
| map marker | `features/friends/FriendBubble.tsx` | `FriendBubble({ profile, fix, stale, selected })` |
| map marker | `features/stage/StageBubble.tsx` | `StageBubble({ stage, artist, playing, live })` |
| map marker | `features/portal/GateBubble.tsx` | `GateBubble({ gate, selected })` |

Open overlays with `useUi.getState().open({ kind: 'stage', stageId })`; close with `close()`.
Overlays stack (a conversation can open the camera on top).

### Store APIs other features may call

```ts
// state/session.ts
useSession: { me: Profile | null; ticket: Ticket | null; lang: 'en' | 'ro'; invisible: boolean;
              demoCrowd: boolean; signIn(profile, ticket); signOut(); setLang(l); setInvisible(b); setDemoCrowd(b) }
// state/friends.ts
useFriends: { friends: Friend[]; fixes: Record<UserId, LocationFix>; myFix: LocationFix | null;
              setMyFix(fix); accepted(): Friend[]; byId(id): Friend | undefined }
// state/link.ts
useLink:    { status: LinkStatus; usage: DataUsage }
// state/chat.ts
useChat:    { conversations: Conversation[]; messages: Record<convId, Message[]>; unread: Record<convId, number>;
              load(); openDm(userId): Promise<Conversation>; createGroup(name, ids); loadMessages(convId);
              send(convId, body: MessageBody): void;          // optimistic + outbox
              sendMedia(convId, kind, blob, meta): void;      // queued until link is 'online'
              markRead(convId) }
// state/map.ts
useMap:     { venueId: string; selected: PoiRef | null; route: { target: PoiRef } | null;
              setVenue(id); select(ref | null); routeTo(target: PoiRef); clearRoute(); focus(ref: PoiRef) }
// state/player.ts
usePlayer:  { stageId: string | null; artistId: string | null; progress: number;   // 0..1
              play(stageId, artistId); stop() }
// state/call.ts
useCall:    { call: ActiveCall | null; start(friendId, media: CallMedia); accept(); decline(); hangup() }
// ActiveCall = { callId, peerId, room, media, direction: 'in' | 'out', phase: 'ringing' | 'connecting' | 'live' | 'ended' }
// state/ui.ts
useUi:      { tab: 'map' | 'chat' | 'crew' | 'ticket'; setTab(t); overlays: Overlay[]; open(o); close(); toast(msg, tone?) }
// data/
venues, stages, gates: arrays;  venueById, stageById, gateById;  resolvePoi(ref): { position: LngLat; label: string } | null
artists, slots;  nowPlaying(stageId, at?): { artist: Artist; slot: Slot } | null;  scheduleFor(stageId): Slot[]
```

"Take me there" from any sheet = `useMap.getState().routeTo(ref); useUi.getState().setTab('map'); useUi.getState().close()`.

## Product behaviour decided with the team

- **Sign-in**: scan the festival ticket QR (`nibi://t/<code>`), pick a name and photo, get a unique
  id (`NIBI-7K3F`). The ticket lives in the app (Ticket tab). A ticket that already has an owner
  restores that profile.
- **Friends**: scan a friend's QR (accepted instantly), type their id (request), or match phone
  contacts by hashed number (opt-in). Friends appear on the map as photo bubbles.
- **Location**: always shared with accepted friends. Foreground every 5 s moving / 20 s idle;
  when the app is closed a background ping every 60 s. Real GPS only — no fake position for the user.
- **Two venues with a switcher**: `nibiru` (our own stylized 3D map, bundled) and `hackstage`
  (real streets + 3D buildings around wherever the phone is, for the live demo in the event hall).
- **Stage icon**: one tap starts the 15 s snippet of the artist on now; a second tap or a long
  press opens the stage menu; tapping anywhere else stops the music.
- **Stage menu**: live view with several points of view (one real phone stream + one recording),
  choose which is large; programme; "take me there" draws the route.
- **Gates**: named after cities and sponsors, at the entrances and as meeting points inside.
  Each is a Portal with two points of view; pick which one is large. One **custom gate** can be
  called from the phone; its screen shows callers with automatic blur, a few seconds of delay and
  an obscene-gesture detector (built in `portal/`).
- **Chat**: 1:1 and groups, text, voice notes, meeting-point pins, Snapchat-style photos that are
  saved to the gallery and sent once the signal is good enough.
- **Calls**: audio and video between friends, falling back to audio on a weak link.
- **Languages**: English and Romanian, switch in settings.

## Design system — "Apple-slick, festival night"

Direction: iOS-native feel on Android. Calm, dark, precise; colour comes from content (stage
colours, friend photos, the map) rather than from chrome. No gradients-as-decoration, no emoji
as icons, no purple-on-black AI look, no card soup.

- **Surfaces**: background `#050507`. Raised `#111114`, `#1A1A1F`. Glass = `rgba(22,22,26,.72)` +
  `backdrop-filter: blur(28px) saturate(180%)` + 1 px hairline `rgba(255,255,255,.08)`.
- **Corners**: continuous. Radii 10 / 14 / 20 / 28 / 36 with `corner-shape: squircle` where
  supported (keep the plain `border-radius` as fallback). Pills for controls.
- **Colour**: text `#F5F5F7`, secondary `rgba(235,235,245,.62)`, tertiary `.38`.
  Accent "ember" `#FF5A2A` (primary actions, my route). Me `#0A84FF`. Live `#FF3B30`.
  OK `#30D158`. Warn `#FFD60A`. Stage and gate colours come from data.
- **Type**: Inter Variable. Large title 34/41 700 −0.022em; title 22/28 700; headline 17/22 600;
  body 17/22 400; callout 16/21; footnote 13/18; caption 11/13 600 uppercase +0.06em.
  Unbounded only for the wordmark and big numerals. Tabular numbers for times and distances.
- **Layout**: 4 pt grid, 16 pt side margins, 44 pt minimum touch target, safe-area insets everywhere.
  Map is the home screen and fills it; chrome floats over it as glass.
- **Navigation**: floating glass tab bar (Map · Chat · Crew · Ticket), avatar button top-left opens
  settings, link-status chip top-right.
- **Motion**: springs (stiffness 380, damping 32), 0.97 press scale, sheets with detents and
  drag-to-dismiss, shared-element feel where cheap. Respect `prefers-reduced-motion`.
- **States**: every list has loading, empty and error states; every async button has a busy state;
  offline is a first-class state, not an error.

UI primitives in `@/ui`: `Button`, `IconButton`, `Sheet` (detents, drag), `Screen` (full-screen
overlay with nav bar), `Avatar`, `TabBar`, `Segmented`, `ListRow`, `Section`, `TextField`,
`Switch`, `Chip`, `Spinner`, `EmptyState`, `Toast`. Use them; do not restyle per feature.

Strings: each feature keeps `strings.ts` exporting `{ en: {...}, ro: {...} }` and reads them with
`const t = useStrings(strings)`.

## Verifying your work

- Typecheck: `npx tsc -p tsconfig.app.json --noEmit` in `app/`. Other agents are writing at the
  same time, so fix only errors in files you own.
- Pure logic gets a vitest file next to it (`*.test.ts`), run with `npx vitest run <file>`.
- Do not start dev servers or open the browser; integration testing happens after the fan-out.
- Do not run git commands that change state (no commit, no stash, no checkout).

## Known demo shortcuts (say them out loud, do not hide them)

- LiveKit tokens are signed in the client with a bundled secret.
- Supabase runs with the anon key and open row policies; there is no real auth.
- The default MQTT broker is public; isolation is only the `VITE_NIBI_NS` namespace.
- Programme and artists are sample data; snippets are 30 s Deezer previews fetched by script.
