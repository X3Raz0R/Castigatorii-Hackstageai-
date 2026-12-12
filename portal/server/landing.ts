/**
 * The page behind the QR codes (`/p/<gate>`, `/j/<CODE>`, `/u/<guestId>`): a phone's own camera
 * opens a plain link, and this page hands it over to the app. One small
 * response, no framework: it is read on festival Wi-Fi.
 */

export interface Landing {
  kind: 'p' | 'j' | 'u';
  /** Gate id, group code or guest id, straight from the address: never trusted. */
  id: string;
  /** Where this phone reached the relay, so the app can reach it too. */
  origin: string;
  /** Group name, when the code is known. */
  group?: string;
  /** The person's name, when the relay knows them. */
  person?: string;
  ios: boolean;
  /** The app's file is on this laptop. */
  apk: boolean;
  /** Chrome came back because the app is not on this phone. */
  missing: boolean;
  /** Font files of the built portal page. */
  fonts: string[];
}

/** Gates the wall or the map can point to; any other id gets a page without a name. */
const GATES: Record<string, { name: string; picture: string; line?: string }> = {
  'gate-tokyo': { name: 'Tokyo', picture: 'portal-tokyo.webp' },
  'gate-logo': { name: 'Brand', picture: 'nibiru-planete-seara.webp', line: 'Aruncă o poză: se așază în cerc, lângă logo.' },
  'gate-golf': { name: 'Golf', picture: 'nibiru-beer-garden-roata.webp', line: 'Telefonul tău e crosa: ochești, dai drumul și mingea pleacă în portal.' },
  'gate-boulevard': { name: 'Bulevard', picture: 'alee.webp' },
  'gate-festival': { name: 'Festival', picture: 'nibiru-central-stage-noapte.webp' },
  'gate-mirror': { name: 'Oglinda', picture: 'nibiru-space-theater-dans.webp' },
  'gate-kepra': { name: 'Planeta Kepra', picture: 'planete.webp' },
};

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** `intent:` is the one link a phone's browser may open an app with, by name. */
function intentLink(l: Landing): string {
  const path = `${l.kind}/${encodeURIComponent(l.id)}`;
  // Without the app Chrome would land in the Play Store, where Nibi is not.
  const back = encodeURIComponent(`${l.origin}/${path}?app=0`);
  return `intent://${path}?r=${encodeURIComponent(l.origin)}#Intent;scheme=nibi;package=ro.nibi.app;S.browser_fallback_url=${back};end`;
}

function fontFaces(files: string[]): string {
  const range = { latin: 'U+0000-00FF,U+2000-206F', 'latin-ext': 'U+0100-02FF,U+1E00-1EFF' };
  return files
    .map((f) => {
      const m = /^(inter|unbounded)-(latin|latin-ext)-wght-normal/.exec(f);
      if (!m) return '';
      return `@font-face{font-family:${m[1]};src:url(/assets/${f}) format("woff2");font-weight:200 900;font-display:swap;unicode-range:${range[m[2] as keyof typeof range]}}`;
    })
    .join('');
}

export function landingPage(l: Landing): string {
  const gate = Object.hasOwn(GATES, l.id) ? GATES[l.id] : undefined;
  const title =
    l.kind === 'p'
      ? `Portal ${gate?.name ?? 'Nibi'}`
      : l.kind === 'u'
        ? l.person
          ? `Adaugă-l pe ${l.person} ca prieten în Nibi`
          : 'Adaugă un prieten în Nibi'
        : `Intră în ${l.group ?? 'grup'}`;
  const line = l.ios
    ? 'Nibi e deocamdată doar pentru Android. Pe iPhone nu poate fi instalat.'
    : l.missing
      ? l.apk
        ? 'Nibi nu e încă pe telefonul ăsta. Instalează-l, apoi scanează din nou codul.'
        : 'Nibi nu e încă pe telefonul ăsta.'
      : l.kind === 'p'
        ? (gate?.line ?? 'Fă o poză în Nibi și arunc-o aici, cu un gest.')
        : l.kind === 'u'
          ? 'Sunteți prieteni amândoi, pe loc: vă vedeți pe hartă și vă trimiteți poze.'
          : 'Vă vedeți pe hartă și vă trimiteți poze, doar între voi.';
  const picture = l.kind === 'p' ? (gate?.picture ?? 'portal-tokyo.webp') : 'nibiru-central-stage-noapte.webp';
  // These two show the ring itself; here only what is in it.
  const zoom = picture.startsWith('portal-') ? ';background-size:150%;background-position:50% 38%' : '';
  // Whoever lacks the app needs the second button first.
  const install = l.apk ? `<a class="${l.missing ? 'main' : 'second'}" href="/nibi.apk" download="nibi.apk">Instalează Nibi</a>` : '';
  const open = `<a class="${l.missing && l.apk ? 'second' : 'main'}" id="open" href="${esc(intentLink(l))}">Deschide în Nibi</a>`;

  return `<!doctype html>
<html lang="ro">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0e0b0c">
<title>${esc(title)}</title>
<style>${fontFaces(l.fonts)}
*{box-sizing:border-box;margin:0}
body{display:flex;flex-direction:column;min-height:100svh;padding:max(28px,env(safe-area-inset-top)) 22px max(26px,env(safe-area-inset-bottom));background:#0e0b0c;color:#f7f0f2;font-family:inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.ring{flex:none;position:relative;width:min(100%,49svh);margin:0 auto;aspect-ratio:1;border-radius:50%;background:conic-gradient(#5a5654,#77716d 6%,#55514f 11%,#cdae95 18%,#6b6663 25%,#4f4c4a 31%,#b9aea6 38%,#5b5755 44%,#93816f 49%,#5a5654 55%,#c3bab3 62%,#615c5a 69%,#575351 77%,#8a817b 81%,#f0cba9 86%,#8a7f77 91%,#5a5654);box-shadow:inset 0 0 0 1px rgb(255 240 225/.35)}
.ring i{position:absolute;inset:9.5%;border-radius:50%;background:50%/cover;box-shadow:0 0 0 2px #140e0c}
main{flex:1;display:flex;flex-direction:column;justify-content:center;padding:26px 0}
h1{font:560 31px/1.16 unbounded,inter,sans-serif;letter-spacing:-.03em;overflow-wrap:anywhere;text-wrap:balance}
p{margin-top:12px;color:#b3a6aa;font-size:17px;line-height:25px;text-wrap:pretty}
nav{display:grid;gap:10px}
a{display:grid;place-items:center;min-height:54px;border-radius:27px;font-size:17px;font-weight:600;text-decoration:none;-webkit-tap-highlight-color:transparent}
a:active{opacity:.75}
a:focus-visible{outline:2px solid #f7f0f2;outline-offset:3px}
.main{order:-1;background:#ffa0d1;color:#2b0a1b}
.second{background:#2a2225;color:#f7f0f2}
</style>
</head>
<body>
<div class="ring"><i style="background-image:url(/samples/${picture})${zoom}"></i></div>
<main><h1>${esc(title)}</h1><p>${line}</p></main>
${l.ios ? '' : `<nav>${open}${install}</nav>`}
${
  l.ios || l.missing
    ? ''
    : `<script>try{if(!sessionStorage[location.pathname]){sessionStorage[location.pathname]=1;location.href=document.getElementById('open').href}}catch{}</script>`
}
</body>
</html>`;
}

/** `/f/<id>`: the photo someone just took in front of the portal. Works on any phone, no app needed. */
export function photoPage(id: string | null): string {
  const src = id && `/media/${encodeURIComponent(id)}/main`;
  return `<!doctype html>
<html lang="ro">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#0e0b0c">
<title>Poza ta de la portal</title>
<style>
*{box-sizing:border-box;margin:0}
body{display:flex;flex-direction:column;gap:18px;min-height:100svh;padding:max(18px,env(safe-area-inset-top)) 18px max(22px,env(safe-area-inset-bottom));background:#0e0b0c;color:#f7f0f2;font-family:system-ui,sans-serif}
img{flex:1;min-height:0;width:100%;max-height:74svh;object-fit:contain;border-radius:18px}
h1{font-size:26px;line-height:1.2}
p{color:#b3a6aa;font-size:16px;line-height:24px}
a{display:grid;place-items:center;min-height:54px;border-radius:27px;background:#ffa0d1;color:#2b0a1b;font-size:17px;font-weight:600;text-decoration:none}
a:focus-visible{outline:2px solid #f7f0f2;outline-offset:3px}
</style>
</head>
<body>
${
  src
    ? `<img src="${src}" alt="Poza ta în portal"><a href="${src}" download="portal-nibi.jpg">Salvează poza</a><p>Pe iPhone, ține apăsat pe poză și alege salvarea. Merge cât ești pe Wi-Fi-ul portalului.</p>`
    : '<h1>Poza nu mai e aici</h1><p>Fă încă una în fața portalului.</p>'
}
</body>
</html>`;
}
