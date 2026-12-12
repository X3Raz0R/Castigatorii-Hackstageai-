# Nibi — configurarea cloud în 5 minute

Fără nicio cheie, aplicația merge pe **backend-ul mock** (prieteni simulați, totul local).
Cu cheile de mai jos, două telefoane reale se văd unul pe altul pe hartă, își scriu și se sună.

Ai nevoie de: un cont Supabase (gratuit), un cont LiveKit Cloud (gratuit) și 5 minute.
Brokerul MQTT public merge fără cont.

---

## 1. Supabase (profiluri, prieteni, chat, poze) — 2 minute

1. Intră pe **https://supabase.com** → **Sign in** (merge cu GitHub).
2. **New project**:
   - *Name*: `nibi`
   - *Database Password*: apasă **Generate a password** (nu ai nevoie de ea mai târziu)
   - *Region*: **Central EU (Frankfurt)** — cel mai aproape de noi
   - apasă **Create new project** și așteaptă ~1 minut până dispare „Setting up project”.
3. În meniul din stânga: **SQL Editor** → **New query**.
4. Deschide fișierul `supabase/schema.sql` din repo, copiază **tot** conținutul, lipește-l în editor
   și apasă **Run** (sau Ctrl+Enter). Trebuie să apară „Success. No rows returned”.
   Poți rula fișierul de câte ori vrei: nu strică și nu șterge nimic.
5. Ia cheile: **Project Settings** (rotița din stânga jos) → **API Keys** (la unele proiecte: **API**).
   - **Project URL** — `https://xxxxxxxx.supabase.co` (e și pe pagina **Data API** / **API**)
   - cheia **anon public** (`eyJ...`). Dacă proiectul arată doar „Publishable key”
     (`sb_publishable_...`), folosește-o pe aceea: merge la fel.
   - **NU** copia `service_role` / „Secret key” — aceea nu intră niciodată în aplicație.
6. (Verificare opțională) **Database** → **Publications** → `supabase_realtime`: trebuie să fie
   bifate `messages`, `friendships`, `conversation_members`. Scriptul SQL le bifează singur.

## 2. LiveKit Cloud (apeluri audio/video, Portal, camere de scenă) — 2 minute

1. Intră pe **https://cloud.livekit.io** → **Sign up** / **Sign in**.
2. Creează un proiect (**Create project**), numele: `nibi`.
3. Copiază **Project URL**-ul: `wss://nibi-xxxxxxxx.livekit.cloud` (apare sus pe pagina proiectului
   și în **Settings**).
4. **Settings** → **Keys** → **Create key** (sau **Add new key**) → copiază **API Key** și
   **API Secret**. Secretul se vede o singură dată: copiază-l acum.

Fără LiveKit aplicația merge în continuare; doar apelurile și video-ul live arată
„nu este configurat”.

## 3. MQTT (locații de 16 octeți, semnale de apel) — 0 minute

Implicit folosim brokerul public `wss://broker.emqx.io:8084/mqtt`. **Nu trebuie făcut nimic.**

Opțional, broker privat (dacă rețeaua din sală blochează brokerul public sau vrei izolare reală):
- **EMQX Cloud Serverless** (https://www.emqx.com/en/cloud) → **New Deployment** → **Serverless**
  → după creare: **Access Control** → **Authentication** → **Add** un user + parolă.
  URL-ul este `wss://<adresa-deployment>:8084/mqtt` (pe pagina **Overview**, „WebSocket over TLS”).
- sau **HiveMQ Cloud** (https://console.hivemq.cloud) → cluster gratuit → **Access Management**
  → user + parolă. URL: `wss://<cluster>.s1.eu.hivemq.cloud:8884/mqtt`.

Completezi atunci `VITE_MQTT_URL`, `VITE_MQTT_USERNAME`, `VITE_MQTT_PASSWORD`.

## 4. `.env.local` — 1 minut

În **rădăcina repo-ului** (lângă `.env.example`, nu în `app/`):

```
copy .env.example .env.local        (Windows)
cp .env.example .env.local          (macOS / Linux)
```

Completează:

```
VITE_SUPABASE_URL=https://xxxxxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ...                      (sau sb_publishable_...)

VITE_LIVEKIT_URL=wss://nibi-xxxxxxxx.livekit.cloud
VITE_LIVEKIT_API_KEY=API...
VITE_LIVEKIT_API_SECRET=...

VITE_MQTT_URL=wss://broker.emqx.io:8084/mqtt
VITE_MQTT_USERNAME=
VITE_MQTT_PASSWORD=

VITE_NIBI_NS=castigatorii-k7p3x9
```

**`VITE_NIBI_NS`** — alege ceva unic și greu de ghicit (litere, cifre, `-`, `_`), de exemplu
`castigatorii-` + 6 caractere aleatoare. **Aceeași valoare pe toate dispozitivele** (ambele telefoane,
laptopul cu Portalul). Separă topicurile MQTT și camerele LiveKit de ale altor echipe de pe același
broker public. Dacă o schimbi, începi „curat” pe MQTT/LiveKit (datele din Supabase rămân).

`.env.local` este în `.gitignore`: nu îl pune pe GitHub.

**Important:** Vite pune valorile în aplicație **la build**. După orice modificare în `.env.local`,
repornește `npm run dev` sau refă APK-ul (`npm run build` + `npx cap sync android` + build în Android Studio).

## 5. Verificare — 30 de secunde

```
cd app
node scripts/cloud-smoke.mjs
```

Scriptul verifică și afișează un tabel PASS / FAIL:

| Ce verifică | Dacă pică |
|---|---|
| Supabase răspunde, cheia e corectă | URL sau cheie greșită în `.env.local` |
| Fiecare tabel și funcție din `schema.sql` | rulează din nou `supabase/schema.sql` (pasul 1.4) |
| Bucket-ul `media` pentru poze și mesaje vocale | idem |
| MQTT: conectare + un pachet de 16 octeți dus-întors | rețeaua blochează portul 8084 → broker privat sau alt Wi-Fi/hotspot |
| LiveKit răspunde și acceptă cheia + secretul | URL / cheie / secret greșite |

Apoi în aplicație: pe telefon, chip-ul de semnal din dreapta sus arată starea reală
(online / slab / offline) și octeții consumați. Din DevTools (Chrome → `chrome://inspect`):
`__nibi.kind` trebuie să fie `"cloud"`. Dacă e `"mock"`, aplicația nu a văzut cheile Supabase
(vezi „Important” de la pasul 4).

Test cap-coadă: pe telefonul A te înregistrezi cu un bilet (ex. `BP26-GA-AAAAAA`), pe telefonul B cu
alt bilet (`BP26-GA-BBBBBB`), apoi B scanează QR-ul lui A din Crew. Amândoi apar pe hartă în câteva secunde.

---

## Scurtături de demo — spune-le cu voce tare, nu le ascunde

1. **Fără autentificare reală.** Toate tabelele au politici RLS deschise pentru cheia publică `anon`:
   oricine are URL-ul și cheia (ambele sunt în aplicație) poate citi și scrie orice. Orice cod de bilet
   bine format este valid, iar cine știe codul unui bilet revendicat poate restaura profilul.
2. **Token-urile LiveKit sunt semnate în aplicație** cu secretul inclus în build. În producție le
   semnează funcția `supabase/functions/livekit-token` (vezi mai jos) și secretul nu părăsește serverul.
3. **Brokerul MQTT este public.** Izolarea este doar namespace-ul `VITE_NIBI_NS`; oricine îl ghicește
   poate citi locațiile (16 octeți, fără nume) din acel namespace.
4. **Bucket-ul `media` este public**: oricine are link-ul unei poze o poate deschide.

## Calea de producție (nu e necesară pentru demo)

`supabase/functions/livekit-token/index.ts` emite același token pe server, cu reguli (un utilizator intră
doar în apelurile lui, Portalul și camerele de scenă au nevoie de un secret separat):

```
npx supabase login
npx supabase link --project-ref <ref-ul din URL-ul proiectului>
npx supabase functions deploy livekit-token --no-verify-jwt
npx supabase secrets set LIVEKIT_URL=wss://... LIVEKIT_API_KEY=... LIVEKIT_API_SECRET=... NIBI_NS=<ca VITE_NIBI_NS> PORTAL_SECRET=<aleator>
```

Apoi `rtcToken` din `app/src/lib/backend/cloud/index.ts` apelează
`sb.functions.invoke('livekit-token', …)` în loc de `mintRtcToken`, și `VITE_LIVEKIT_API_SECRET`
dispare din `.env.local`. Pentru utilizatori reali mai trebuie: Supabase Auth și politici RLS per utilizator.

## Probleme frecvente

| Simptom | Cauză / rezolvare |
|---|---|
| `__nibi.kind` este `"mock"` | cheile Supabase lipsesc din build: `.env.local` e în rădăcina repo-ului? ai repornit/refăcut build-ul? |
| „The Supabase schema is missing” | nu a rulat `schema.sql` (pasul 1.4) |
| Prietenii nu apar pe hartă, chip-ul arată „slab” | MQTT blocat de rețea; încearcă hotspot sau broker privat (pasul 3) |
| Cele două telefoane nu se văd deloc | `VITE_NIBI_NS` diferit pe dispozitive, sau nu sunt prieteni acceptați |
| Apelul arată „nu este configurat” | lipsesc `VITE_LIVEKIT_*` |
| Video negru pe telefon | pagina trebuie servită prin `https` sau `localhost` (camera și `crypto.subtle` cer context sigur) |
