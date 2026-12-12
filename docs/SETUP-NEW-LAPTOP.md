# Pornirea proiectului pe alt laptop

Tot ce ține de proiect vine cu `git clone`. Mai jos e ce trebuie instalat pe laptop și ce nu
poate sta în git.

## 1. Ce instalezi pe laptop (o singură dată)

| Unealtă | Pentru ce | Obligatoriu |
|---|---|---|
| Git | clonare | da |
| Node.js 22 (vine cu npm) | aplicația | da |
| ffmpeg (în PATH) | fragmentele audio ale artiștilor | da, dacă vrei ca scenele să cânte |
| Android Studio (aduce SDK-ul și Java) | APK-ul pentru telefoane | da, pentru telefon |
| Claude Code (`claude`) sau aplicația Claude | lucrul cu Claude | da |

În Android Studio: SDK Platform **Android 37**, Build-Tools **36**, Platform-Tools. Detalii și
comenzile exacte de build sunt în `docs/ANDROID.md`.

## 2. Clonezi și pornești

```powershell
git clone https://github.com/X3Raz0R/Castigatorii-Hackstageai-.git
```

```powershell
cd Castigatorii-Hackstageai-\app
```

```powershell
npm install
```

```powershell
node scripts/fetch-snippets.mjs
```

```powershell
npm run dev
```

Aplicația e la `http://localhost:5173`. În Chrome: F12 → modul de telefon.

Pentru APK, tot din `app`:

```powershell
node resources/android.cjs build
```

APK-ul apare în `app\android\app\build\outputs\apk\debug\app-debug.apk`.

## 3. Ce vine automat cu repo-ul

- Tot codul și toată documentația.
- Skillurile de design `ui-ux-pro-max` și `interface-design`, plus `stud-ui-clean-roblox`, în
  `.claude/skills/`. Comenzile `design-deslop` și `design-review` în `.claude/commands/`.
  Claude le vede singur când îl deschizi în folderul proiectului.
- Regulile de lucru pentru Claude, în `CLAUDE.md` (inclusiv: sesiunea principală doar
  coordonează, agenții rulează pe Opus).
- Scriptul cu care a fost construită aplicația de roiul de agenți: `docs/workflows/build-nibi-app.js`.

## 4. Ce NU este în git și de unde îl iei

| Ce | De ce lipsește | Cum îl obții |
|---|---|---|
| Fragmentele audio (`app/public/snippets/*.ogg`) | sunt bucăți din piese cu drepturi de autor, iar repo-ul e public | `node scripts/fetch-snippets.mjs` |
| APK-ul | conține aceleași fragmente audio | îl construiești (pasul 2) sau îl copiezi pe stick de pe laptopul vechi |
| `.env.local` cu cheile | secrete | îl creezi din `.env.example`; pașii sunt în `docs/CLOUD-SETUP.md` |
| `node_modules` | se reinstalează | `npm install` |
| Skillurile contului (`pptx`, `docx`, `pdf`, `deep-research` etc.) | sunt ale Anthropic și se sincronizează cu contul | apar singure după ce te loghezi în Claude cu același cont |
| Pluginurile (Remotion, video-shotcraft) | se activează pe cont, nu sunt fișiere | le activezi din Claude, pe contul cu care lucrezi |
| `lihfolk-stud-voxel` (154 MB) și `roblox-joc-nou` | sunt pentru Roblox, nu pentru Nibi; primul e un pachet fără licență clară, al doilea conține note despre echipă, iar repo-ul e public | le copiezi din `C:\Users\<tu>\.claude\skills\` de pe laptopul vechi, pe stick, în același loc pe cel nou |

## 5. Pornești Claude pe laptopul nou

```powershell
cd Castigatorii-Hackstageai-
```

```powershell
claude
```

Îi scrii: „Citește `CLAUDE.md` și `docs/HANDOFF-STATE.md` și continuă de acolo.”
