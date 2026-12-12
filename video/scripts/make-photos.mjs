/**
 * Draws every sample "photo" used by the video and the deck. Nothing is fetched or
 * AI-image-generated: each picture is an SVG silhouette scene written here, then
 * grained and saved as JPEG. Overwrite a file in public/photos/ with a real photo of the
 * same name and the film uses it.
 *
 * Run: npm run photos
 */
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const OUT = fileURLToPath(new URL('../public/photos/', import.meta.url));
mkdirSync(OUT, { recursive: true });

let seed = 7;
const rnd = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const R = (a, b) => a + rnd() * (b - a);
const times = (n, f) => [...Array(n)].map((_, i) => f(i)).join('');

const sky = (id, stops) =>
  `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops
    .map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`)
    .join('')}</linearGradient>`;
const blur = (id, s) =>
  `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${s}"/></filter>`;

/**
 * One standing person seen from behind. (x, y) = feet, h = height in px.
 * Arms: [left, right], each 'down' | 'up' | 'hug' | 'wide' | 'hip'.
 */
function person({ x, y, h, arms = ['down', 'down'], hair = 'short', skirt = false, fill = '#120c12', lean = 0, jump = false }) {
  const u = h / 8; // head units
  const sh = u * 0.98; // half shoulder
  const headY = -h + u * 0.55;
  const limb = (d, width) =>
    `<path d="${d}" stroke="${fill}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
  const arm = (s, kind) => {
    const sx = s * sh * 0.8;
    const sy = -h + u * 1.72;
    // shoulder, elbow, wrist
    const p = {
      down: [[sx, sy], [s * sh * 1.18, sy + u * 1.45], [s * sh * 1.1, sy + u * 2.6]],
      up: [[sx, sy], [s * sh * 1.5, sy - u * 0.85], [s * sh * 1.28, sy - u * 2.0]],
      wide: [[sx, sy], [s * sh * 1.95, sy - u * 0.55], [s * sh * 2.55, sy - u * 1.5]],
      hug: [[sx, sy], [s * sh * 1.75, sy + u * 0.12], [s * sh * 2.35, sy + u * 0.18]],
      hip: [[sx, sy], [s * sh * 1.72, sy + u * 1.2], [s * sh * 0.8, sy + u * 2.05]],
    }[kind];
    const [a, b, c] = p;
    const len = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
    const dir = [(c[0] - b[0]) / len, (c[1] - b[1]) / len];
    const tip = [c[0] + dir[0] * u * 0.3, c[1] + dir[1] * u * 0.3];
    const thumb = [c[0] + dir[0] * u * 0.12 - s * dir[1] * u * 0.24, c[1] + dir[1] * u * 0.12 + s * dir[0] * u * 0.24];
    return (
      limb(`M${a} L${b}`, u * 0.4) +
      limb(`M${b} L${c}`, u * 0.3) +
      limb(`M${c} L${tip}`, u * 0.25) +
      (kind === 'up' || kind === 'wide' ? limb(`M${c} L${thumb}`, u * 0.11) : '')
    );
  };
  const hip = -u * 3.95;
  const torso = `<path d="M${-u * 0.28} ${-h + u} C${-sh * 0.7} ${-h + u * 1.32} ${-sh} ${-h + u * 1.34} ${-sh} ${-h + u * 1.8}
    L${-u * 0.74} ${-h + u * 3.2} L${-u * 0.8} ${hip} L${u * 0.8} ${hip} L${u * 0.74} ${-h + u * 3.2} L${sh} ${-h + u * 1.8}
    C${sh} ${-h + u * 1.34} ${sh * 0.7} ${-h + u * 1.32} ${u * 0.28} ${-h + u} Z" fill="${fill}"/>`;
  const legs = jump
    ? limb(`M${-u * 0.42} ${hip} L${-u * 1.35} ${-u * 2.7} L${-u * 0.95} ${-u * 1.2}`, u * 0.66) +
      limb(`M${u * 0.42} ${hip} L${u * 1.5} ${-u * 2.95} L${u * 1.9} ${-u * 1.55}`, u * 0.66)
    : limb(`M${-u * 0.42} ${hip} L${-u * 0.5} ${-u * 2} L${-u * 0.52} ${-u * 0.2}`, u * 0.64) +
      limb(`M${u * 0.42} ${hip} L${u * 0.5} ${-u * 2} L${u * 0.56} ${-u * 0.2}`, u * 0.64);
  const sk = skirt
    ? `<path d="M${-u * 0.7} ${hip - u * 0.5} L${-u * 1.15} ${-u * 2.5} L${u * 1.15} ${-u * 2.5} L${u * 0.7} ${hip - u * 0.5}Z" fill="${fill}"/>`
    : '';
  const hairs = {
    short: '',
    long: `<path d="M${-u * 0.52} ${headY} a${u * 0.52} ${u * 0.58} 0 0 1 ${u * 1.04} 0 C${u * 0.66} ${headY + u * 0.9} ${u * 0.5} ${headY + u * 1.5} ${u * 0.42} ${headY + u * 1.75} L${-u * 0.44} ${headY + u * 1.7} C${-u * 0.56} ${headY + u * 1.3} ${-u * 0.64} ${headY + u * 0.8} ${-u * 0.52} ${headY}Z" fill="${fill}"/>`,
    bun: `<circle cx="${u * 0.04}" cy="${headY - u * 0.62}" r="${u * 0.27}" fill="${fill}"/>`,
    cap: `<path d="M${-u * 0.5} ${headY} a${u * 0.5} ${u * 0.56} 0 0 1 ${u} 0z" fill="${fill}"/>`,
    curly: times(7, (i) => {
      const a = Math.PI + (i * Math.PI) / 6;
      return `<circle cx="${Math.cos(a) * u * 0.42}" cy="${headY - u * 0.05 + Math.sin(a) * u * 0.42}" r="${u * 0.27}" fill="${fill}"/>`;
    }),
  }[hair];
  return `<g transform="translate(${x} ${y}) rotate(${lean})">
    ${legs}${sk}${torso}${arm(-1, arms[0])}${arm(1, arms[1])}
    <rect x="${-u * 0.2}" y="${headY + u * 0.2}" width="${u * 0.4}" height="${u * 0.6}" fill="${fill}"/>
    <ellipse cx="0" cy="${headY}" rx="${u * 0.42}" ry="${u * 0.53}" fill="${fill}"/>${hairs}</g>`;
}

/** Same people twice: a lit copy nudged towards the light, then the dark one on top. */
const rim = (list, light, dx, dy, fill = '#160d14') =>
  `<g transform="translate(${dx} ${dy})">${list.map((p) => person({ ...p, fill: light })).join('')}</g>` +
  list.map((p) => person({ ...p, fill })).join('');

function wheel(cx, cy, r, color, o = 1) {
  return (
    `<g stroke="${color}" fill="none" opacity="${o}"><circle cx="${cx}" cy="${cy}" r="${r}" stroke-width="${r * 0.03}"/><circle cx="${cx}" cy="${cy}" r="${r * 0.9}" stroke-width="${r * 0.012}"/>` +
    times(18, (i) => {
      const a = (i / 18) * Math.PI * 2;
      return `<line x1="${cx}" y1="${cy}" x2="${cx + Math.cos(a) * r}" y2="${cy + Math.sin(a) * r}" stroke-width="${r * 0.009}"/>`;
    }) +
    `<path d="M${cx - r * 0.5} ${cy + r * 1.35} L${cx} ${cy} L${cx + r * 0.5} ${cy + r * 1.35}" stroke-width="${r * 0.04}"/></g>` +
    times(18, (i) => {
      const a = (i / 18) * Math.PI * 2 + 0.09;
      return `<rect x="${cx + Math.cos(a) * r - r * 0.05}" y="${cy + Math.sin(a) * r}" width="${r * 0.1}" height="${r * 0.11}" rx="${r * 0.03}" fill="${color}" opacity="${o}"/>`;
    })
  );
}

const W = 1080;
const H = 1440;
const doc = (defs, body, w = W, h = H) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs>${defs}</defs>${body}</svg>`;

const waves = (y0, y1, color, n) =>
  times(n, (i) => {
    const k = i / n;
    return `<rect x="${R(-100, W)}" y="${y0 + (y1 - y0) * k ** 1.5}" width="${R(60, 420) * (0.4 + k)}" height="${1.5 + k * 5}" rx="3" fill="${color}" opacity="${R(0.08, 0.5)}"/>`;
  });

const stars = (n, h, w = W) =>
  times(n, () => `<circle cx="${R(0, w)}" cy="${R(0, h)}" r="${R(0.8, 2.6)}" fill="#fff" opacity="${R(0.25, 0.9)}"/>`);

const crowd = (y, n, u, fill, armRate) =>
  times(n, (i) => {
    const x = (i / (n - 1)) * (W + 160) - 80 + R(-u, u) * 0.6;
    const yy = y + R(-u, u) * 0.7;
    let s = `<ellipse cx="${x}" cy="${yy}" rx="${u * 0.62}" ry="${u * 0.8}" fill="${fill}"/><path d="M${x - u * 1.5} ${yy + u * 5} Q${x - u * 1.4} ${yy + u * 1.1} ${x} ${yy + u * 0.9} Q${x + u * 1.4} ${yy + u * 1.1} ${x + u * 1.5} ${yy + u * 5}Z" fill="${fill}"/>`;
    if (rnd() < armRate) {
      const d = rnd() < 0.5 ? -1 : 1;
      const hx = x + d * u * R(1.2, 2);
      const hy = yy - u * R(2.2, 3.6);
      s += `<path d="M${x + d * u * 1.1} ${yy + u * 1.7} L${x + d * u * 1.9} ${yy - u * 0.5} L${hx} ${hy}" stroke="${fill}" stroke-width="${u * 0.6}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
    }
    return s;
  });

const scenes = {
  // The hero: five friends from behind, arms over shoulders, looking at sea and sunset.
  friends: () =>
    doc(
      sky('s', [[0, '#2b2340'], [0.35, '#7a3f5c'], [0.58, '#e07a5f'], [0.72, '#f7b978'], [1, '#f9d7a0']]) +
        sky('w', [[0, '#d98a6a'], [0.4, '#7a4a5c'], [1, '#2a2036']]) +
        blur('b', 46) +
        blur('b2', 3),
      `<rect width="${W}" height="${H}" fill="url(#s)"/>
       <circle cx="640" cy="640" r="260" fill="#ffe2ab" opacity=".6" filter="url(#b)"/><circle cx="640" cy="640" r="104" fill="#fff0cf"/>
       <rect y="850" width="${W}" height="600" fill="url(#w)"/>${waves(856, 1180, '#ffdca8', 70)}
       <g filter="url(#b2)">${wheel(190, 610, 175, '#3a2236', 0.9)}</g>
       <path d="M0 1180 Q540 1130 1080 1190 V1440 H0Z" fill="#241722"/>` +
        rim(
          [
            { x: 190, y: 1480, h: 720, hair: 'short', arms: ['down', 'hug'] },
            { x: 362, y: 1490, h: 660, hair: 'long', arms: ['hug', 'hug'] },
            { x: 535, y: 1485, h: 745, hair: 'curly', arms: ['hug', 'hug'] },
            { x: 712, y: 1495, h: 645, hair: 'bun', arms: ['hug', 'hug'] },
            { x: 885, y: 1485, h: 710, hair: 'cap', arms: ['hug', 'up'] },
          ],
          '#ffb27a',
          5,
          -5,
          '#1b1019',
        ),
    ),

  wheel: () =>
    doc(
      sky('s', [[0, '#141a33'], [0.5, '#3d3a63'], [0.8, '#c2708a'], [1, '#f0a884']]) + blur('b2', 14),
      `<rect width="${W}" height="${H}" fill="url(#s)"/><g filter="url(#b2)" opacity=".7">${wheel(600, 610, 430, '#ffb0d6')}</g>${wheel(600, 610, 430, '#ffe9f3')}
       <path d="M0 1250 H1080 V1440 H0Z" fill="#150e18"/>${times(16, () => `<rect x="${R(0, 1000)}" y="${R(1170, 1230)}" width="${R(50, 130)}" height="120" fill="#150e18"/>`)}
       ${times(26, () => `<circle cx="${R(0, 1080)}" cy="${R(1200, 1270)}" r="${R(3, 7)}" fill="#ffd9a0" opacity="${R(0.5, 1)}"/>`)}` +
        rim(
          [
            { x: 250, y: 1440, h: 300, hair: 'long', skirt: true, arms: ['down', 'hug'] },
            { x: 352, y: 1442, h: 330, hair: 'short', arms: ['hug', 'down'] },
          ],
          '#ff9ec2',
          2,
          -2,
        ),
    ),

  stage: () =>
    doc(
      sky('s', [[0, '#0b0a14'], [1, '#2a1830']]) + blur('b', 60) + blur('b2', 10),
      `<rect width="${W}" height="${H}" fill="url(#s)"/><ellipse cx="540" cy="760" rx="620" ry="300" fill="#ff8abf" opacity=".5" filter="url(#b)"/>
       <g filter="url(#b2)">${[-62, -44, -24, -8, 10, 27, 46, 64]
         .map((a, i) => {
           const x = 200 + i * 97;
           return `<path d="M${x - 8} 690 L${x - 70} -420 H${x + 70} L${x + 8} 690Z" transform="rotate(${a} ${x} 690)" fill="${i % 3 === 0 ? '#ffd9ec' : '#ff9fce'}" opacity=".3"/>`;
         })
         .join('')}</g>
       <rect x="130" y="560" width="820" height="400" fill="#190d18"/><rect x="180" y="600" width="720" height="290" fill="#ffb9dc"/>
       <circle cx="540" cy="745" r="118" fill="none" stroke="#fff5fa" stroke-width="20"/><rect x="60" y="540" width="70" height="430" fill="#0f0911"/><rect x="950" y="540" width="70" height="430" fill="#0f0911"/>
       ${crowd(1010, 26, 24, '#3a1c33', 0.35)}${crowd(1130, 17, 38, '#210f1f', 0.5)}${crowd(1310, 10, 62, '#0f070f', 0.6)}`,
    ),

  beach: () =>
    doc(
      sky('s', [[0, '#8fb7c9'], [0.5, '#e8cdb4'], [1, '#f7d9a8']]) + sky('w', [[0, '#7fb0b8'], [1, '#3f7d8c']]) + sky('n', [[0, '#e3bf92'], [1, '#c79a6c']]),
      `<rect width="${W}" height="${H}" fill="url(#s)"/><circle cx="300" cy="400" r="62" fill="#fff6dd"/><rect y="560" width="${W}" height="380" fill="url(#w)"/>${waves(566, 900, '#fff3d9', 80)}
       <path d="M0 900 Q260 850 560 905 T1080 880 V1440 H0Z" fill="#f6ead6"/><path d="M0 922 Q260 872 560 927 T1080 902 V1440 H0Z" fill="url(#n)"/>
       ${[
         [300, 1250, 1.15, '#d95d6a'],
         [780, 1120, 0.8, '#f3efe6'],
         [980, 1030, 0.5, '#d95d6a'],
       ]
         .map(
           ([x, y, k, c]) =>
             `<g transform="translate(${x} ${y}) scale(${k})"><ellipse cx="60" cy="26" rx="210" ry="26" fill="#8c6a48" opacity=".45"/><rect x="-5" y="-300" width="10" height="325" fill="#6b4a33"/><path d="M-220 -270 Q0 -560 220 -270 Q165 -295 110 -270 Q55 -295 0 -270 Q-55 -295 -110 -270 Q-165 -295 -220 -270Z" fill="${c}"/><path d="M0 -415 Q-80 -350 -110 -270 Q-55 -295 0 -270 Q55 -295 110 -270 Q80 -350 0 -415" fill="#fff" opacity=".28"/><path d="M60 0 h190 l40 -70" stroke="#5b3d2c" stroke-width="12" fill="none" stroke-linecap="round"/></g>`,
         )
         .join('')}`,
    ),

  jump: () =>
    doc(
      sky('s', [[0, '#3a2a55'], [0.5, '#d9677a'], [0.85, '#ffb27a'], [1, '#ffd79c']]) + sky('w', [[0, '#e58f76'], [1, '#5a3350']]) + blur('b', 50),
      `<rect width="${W}" height="${H}" fill="url(#s)"/><circle cx="540" cy="960" r="300" fill="#ffe6b5" opacity=".6" filter="url(#b)"/><circle cx="540" cy="950" r="120" fill="#fff2d2"/>
       <rect y="990" width="${W}" height="220" fill="url(#w)"/>${waves(996, 1200, '#ffe0b0', 50)}<path d="M0 1190 Q540 1150 1080 1200 V1440 H0Z" fill="#1d1020"/>` +
        rim(
          [
            { x: 230, y: 1080, h: 520, hair: 'long', arms: ['wide', 'up'], jump: true, lean: -8 },
            { x: 545, y: 1000, h: 560, hair: 'curly', arms: ['wide', 'wide'], jump: true },
            { x: 850, y: 1090, h: 520, hair: 'cap', arms: ['up', 'wide'], jump: true, lean: 9 },
          ],
          '#ffbd85',
          4,
          4,
          '#1d1020',
        ),
    ),

  moon: () =>
    doc(
      sky('s', [[0, '#0a1024'], [0.6, '#1d2c4d'], [1, '#48597c']]) + sky('w', [[0, '#31446b'], [1, '#0a1122']]) + blur('b', 40),
      `<rect width="${W}" height="${H}" fill="url(#s)"/>${stars(90, 800)}
       <circle cx="730" cy="420" r="200" fill="#cfe0ff" opacity=".35" filter="url(#b)"/><circle cx="730" cy="420" r="104" fill="#f1f4ff"/><circle cx="700" cy="395" r="18" fill="#d5dcf0"/><circle cx="765" cy="450" r="26" fill="#d5dcf0"/>
       <rect y="900" width="${W}" height="560" fill="url(#w)"/>${waves(905, 1250, '#dfe8ff', 70)}
       <path d="M0 1260 Q540 1200 1080 1270 V1440 H0Z" fill="#070a14"/>` +
        rim(
          [
            { x: 420, y: 1425, h: 560, hair: 'long', arms: ['down', 'hug'], skirt: true },
            { x: 585, y: 1432, h: 610, hair: 'short', arms: ['hug', 'down'] },
          ],
          '#b7c9f5',
          4,
          -3,
          '#070a14',
        ),
    ),

  planets: () => {
    const ball = (x, y, r, a, b) =>
      `<radialGradient id="p${x}" cx=".32" cy=".3" r=".85"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></radialGradient>
       <ellipse cx="${x + r * 0.1}" cy="${y + r}" rx="${r * 0.95}" ry="${r * 0.12}" fill="#05090a" opacity=".6"/><circle cx="${x}" cy="${y}" r="${r}" fill="url(#p${x})"/>`;
    return doc(
      sky('s', [[0, '#0d1226'], [0.7, '#3a3358'], [1, '#a4637f']]) + sky('g', [[0, '#25402f'], [1, '#0c1710']]),
      `<rect width="${W}" height="${H}" fill="url(#s)"/>${stars(60, 600)}
       <rect y="900" width="${W}" height="540" fill="url(#g)"/>
       ${ball(250, 820, 110, '#9fc3e8', '#28406b')}${ball(905, 845, 80, '#e7a27a', '#6b2f2a')}${ball(590, 700, 290, '#f0cf9a', '#7d4a33')}${ball(140, 1120, 130, '#e48f8f', '#5d2440')}` +
        rim(
          [
            { x: 780, y: 1330, h: 400, hair: 'bun', arms: ['up', 'down'] },
            { x: 915, y: 1350, h: 430, hair: 'short', arms: ['down', 'hip'] },
          ],
          '#f0cf9a',
          -3,
          -3,
          '#0b0d12',
        ),
    );
  },

  lights: () =>
    doc(
      sky('s', [[0, '#120f1c'], [0.7, '#3b2230'], [1, '#5b3028']]) + blur('b', 16) + blur('b2', 60),
      `<rect width="${W}" height="${H}" fill="url(#s)"/><ellipse cx="540" cy="1180" rx="560" ry="260" fill="#ff9d5c" opacity=".35" filter="url(#b2)"/>
       ${times(5, (k) => {
         const y = 180 + k * 125;
         const r = 17 - k * 1.8;
         return (
           `<path d="M-20 ${y} Q540 ${y + 190 - k * 14} 1100 ${y - 30}" stroke="#0b070c" stroke-width="4" fill="none"/>` +
           times(13, (i) => {
             const t = i / 12;
             const bx = (1 - t) ** 2 * -20 + 2 * (1 - t) * t * 540 + t * t * 1100;
             const by = (1 - t) ** 2 * y + 2 * (1 - t) * t * (y + 190 - k * 14) + t * t * (y - 30);
             return `<circle cx="${bx}" cy="${by + r}" r="${r * 2.4}" fill="#ffb765" opacity=".45" filter="url(#b)"/><circle cx="${bx}" cy="${by + r}" r="${r}" fill="#ffe9bd"/>`;
           })
         );
       })}` +
        rim(
          [
            { x: 230, y: 1440, h: 470, hair: 'curly', arms: ['up', 'hip'] },
            { x: 430, y: 1440, h: 440, hair: 'long', arms: ['down', 'up'], skirt: true },
            { x: 640, y: 1440, h: 500, hair: 'cap', arms: ['wide', 'down'] },
            { x: 860, y: 1440, h: 455, hair: 'bun', arms: ['up', 'up'] },
          ],
          '#ffbf80',
          0,
          -5,
          '#170c12',
        ),
    ),

  road: () =>
    doc(
      sky('s', [[0, '#5a7fa0'], [0.6, '#f0c7a0'], [1, '#f6b98a']]) + sky('f', [[0, '#c9a25a'], [1, '#6d4f28']]),
      `<rect width="${W}" height="${H}" fill="url(#s)"/><circle cx="540" cy="700" r="70" fill="#fff4d8"/><rect y="760" width="${W}" height="680" fill="url(#f)"/>
       <path d="M500 760 H580 L980 1440 H100Z" fill="#3b3436"/><path d="M536 790 h8 l4 50 h-16z M530 880 h20 l6 90 h-32z M520 1030 h40 l12 160 h-64z M500 1270 h80 l18 170 h-116z" fill="#f2e6cf"/>
       ${times(90, () => {
         const x = R(0, W);
         const y = R(800, 1440);
         const k = (y - 700) / 700;
         if (Math.abs(x - 540) < 60 + (y - 760) * 0.62) return '';
         return `<circle cx="${x}" cy="${y}" r="${26 * k}" fill="#f0b429"/><circle cx="${x}" cy="${y}" r="${11 * k}" fill="#4a2c12"/>`;
       })}` +
        rim(
          [
            { x: 470, y: 1260, h: 430, hair: 'long', arms: ['up', 'down'] },
            { x: 620, y: 1280, h: 460, hair: 'short', arms: ['down', 'up'] },
          ],
          '#ffe0ad',
          3,
          -3,
          '#241a1c',
        ),
    ),
};

// ── portal worlds, square ──────────────────────────────────────────────────────

const S = 1600;

/** A city street at night in one-point perspective. Signs carry invented glyphs, no brands. */
function tokyo() {
  const vx = 800;
  const vy = 900;
  const side = (dir) => {
    let s = '';
    for (let i = 9; i >= 0; i--) {
      const z0 = 1 / (i * 0.62 + 1);
      const z1 = 1 / (i * 0.62 + 1.55);
      const X = (z) => vx + dir * 900 * z;
      const top = R(950, 1900);
      const Yt = (z) => vy - top * z;
      const Yb = (z) => vy + 560 * z;
      const lum = 10 + i * 4;
      const back = X(z1) - dir * 160 * z1;
      s += `<path d="M${X(z1)} ${Yt(z1)} L${back} ${Yt(z1)} L${back} ${Yb(z1)} L${X(z1)} ${Yb(z1)}Z" fill="rgb(${lum + 2},${lum},${lum + 7})"/>`;
      s += `<path d="M${X(z0)} ${Yt(z0)} L${X(z1)} ${Yt(z1)} L${X(z1)} ${Yb(z1)} L${X(z0)} ${Yb(z0)}Z" fill="rgb(${lum + 10},${lum + 7},${lum + 16})"/>`;
      for (let r = 1; r < 22; r++)
        for (let c = 0; c < 5; c++) {
          if (rnd() < 0.42) continue;
          const at = (t) => 1 / (1 / z0 + (1 / z1 - 1 / z0) * t);
          const za = at((c + 0.18) / 5);
          const zb = at((c + 0.78) / 5);
          const f = r / 22;
          const Y = (z, k) => Yt(z) + (Yb(z) - Yt(z)) * k;
          const col = ['#ffd9a0', '#ffe9c9', '#bcd6ff', '#ffc7a0'][Math.floor(rnd() * 4)];
          s += `<path d="M${X(za)} ${Y(za, f)} L${X(zb)} ${Y(zb, f)} L${X(zb)} ${Y(zb, f + 0.025)} L${X(za)} ${Y(za, f + 0.025)}Z" fill="${col}" opacity="${R(0.35, 0.95)}"/>`;
        }
      if (i < 8) {
        const zs = 1 / (i * 0.62 + 1.2);
        const c = ['#ff8fb8', '#ffd27a', '#8fd0ff', '#ff9a73', '#c9f0d0'][Math.floor(rnd() * 5)];
        const sx = X(zs) - dir * 70 * zs;
        const sw = 92 * zs;
        const sh = R(380, 560) * zs;
        const sy = vy - R(300, 620) * zs;
        s += `<rect x="${sx - sw / 2}" y="${sy}" width="${sw}" height="${sh}" rx="${8 * zs}" fill="${c}"/>`;
        for (let g = 0; g < 4; g++) {
          const gy = sy + sh * (0.1 + g * 0.22);
          s += `<rect x="${sx - sw * 0.28}" y="${gy}" width="${sw * 0.56}" height="${sw * 0.1}" fill="#22121c"/><rect x="${sx - sw * 0.05}" y="${gy - sw * 0.1}" width="${sw * 0.1}" height="${sw * 0.5}" fill="#22121c"/><rect x="${sx - sw * 0.28}" y="${gy + sw * 0.26}" width="${sw * (0.3 + (g % 2) * 0.26)}" height="${sw * 0.1}" fill="#22121c"/>`;
        }
      }
    }
    return s;
  };
  const walkers = times(34, (i) => {
    const z = 0.12 + (i / 34) * 0.5;
    return person({ x: vx + R(-520, 520) * z, y: vy + 560 * z, h: 330 * z, hair: ['short', 'long', 'cap'][i % 3], fill: '#0b0910' });
  });
  return doc(
    sky('s', [[0, '#141a33'], [0.6, '#4a3560'], [1, '#e08a8f']]) + blur('b', 38) + sky('r', [[0, '#5a3b52'], [1, '#14101a']]),
    `<rect width="${S}" height="${S}" fill="url(#s)"/><ellipse cx="800" cy="880" rx="300" ry="210" fill="#ffc9a8" opacity=".8" filter="url(#b)"/>
     <path d="M0 900 H1600 V1600 H0Z" fill="url(#r)"/>${times(90, () => {
       const y = R(930, 1600);
       const c = ['#ffb58f', '#ff9fc6', '#9fc9ff'][Math.floor(rnd() * 3)];
       return `<rect x="${R(100, 1500)}" y="${y}" width="${(y - 900) * R(0.1, 0.5)}" height="${(y - 900) * 0.012 + 1}" fill="${c}" opacity="${R(0.12, 0.45)}"/>`;
     })}
     ${side(-1)}${side(1)}
     ${times(8, (i) => `<path d="M${430 + i * 100} 1330 l70 0 l${(i - 3) * 14} 120 l-84 0z" fill="#efe3e6" opacity=".35"/>`)}${walkers}`,
    S,
    S,
  );
}

/** An imagined world: the kind a sponsor could commission for one portal. */
function planet() {
  return doc(
    sky('s', [[0, '#0c0d1c'], [0.55, '#2b2a4a'], [1, '#c98a8a']]) +
      blur('b2', 5) +
      `<radialGradient id="pl" cx=".3" cy=".28" r=".85"><stop offset="0" stop-color="#f6ddb2"/><stop offset=".5" stop-color="#d48f6a"/><stop offset="1" stop-color="#40202f"/></radialGradient><clipPath id="c"><circle cx="980" cy="560" r="330"/></clipPath>` +
      sky('g', [[0, '#b5705f'], [1, '#2a1420']]),
    `<rect width="${S}" height="${S}" fill="url(#s)"/>${stars(170, 900, S)}
     <g transform="rotate(-18 980 560)"><path d="M400 560 A580 110 0 0 1 1560 560" stroke="#f3d6b0" stroke-width="42" fill="none" opacity=".55"/><path d="M460 560 A520 90 0 0 1 1500 560" stroke="#d9a98a" stroke-width="18" fill="none" opacity=".6"/></g>
     <circle cx="980" cy="560" r="330" fill="url(#pl)"/><g clip-path="url(#c)"><g filter="url(#b2)" transform="rotate(-18 980 560)">${[-210, -120, -40, 60, 150]
       .map((d, i) => `<rect x="600" y="${560 + d}" width="760" height="${26 + i * 8}" fill="#5c2c33" opacity=".22"/>`)
       .join('')}</g></g>
     <g transform="rotate(-18 980 560)"><path d="M400 560 A580 110 0 0 0 1560 560" stroke="#f6e2c2" stroke-width="42" fill="none" opacity=".92"/><path d="M460 560 A520 90 0 0 0 1500 560" stroke="#d9a98a" stroke-width="18" fill="none" opacity=".8"/></g>
     <circle cx="380" cy="390" r="64" fill="#cfd8ee"/><circle cx="360" cy="372" r="14" fill="#a9b4d0"/>
     <path d="M0 1120 L170 1040 L330 1100 L520 985 L700 1090 L930 1010 L1180 1105 L1390 1000 L1600 1080 V1600 H0Z" fill="#7d4450"/>
     <path d="M0 1230 Q420 1120 850 1215 T1600 1180 V1600 H0Z" fill="url(#g)"/>
     ${[
       [260, 1330, 120],
       [620, 1460, 190],
       [1290, 1380, 150],
       [980, 1290, 70],
       [1480, 1520, 120],
     ]
       .map(
         ([x, y, r]) =>
           `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 0.26}" fill="#25111c" opacity=".7"/><path d="M${x - r} ${y} A${r} ${r * 0.26} 0 0 1 ${x + r} ${y}" stroke="#e0a084" stroke-width="5" fill="none" opacity=".7"/>`,
       )
       .join('')}`,
    S,
    S,
  );
}

/** Five faceless friend portraits. */
const faces = [
  { bg: '#d98a6a', skin: '#e9b48f', hair: '#3a2018', top: '#f3ead9', style: 'long' },
  { bg: '#5f7f9c', skin: '#c98f68', hair: '#17110f', top: '#22262e', style: 'curly' },
  { bg: '#8f6f9a', skin: '#f0c5a2', hair: '#b0713a', top: '#2f4a44', style: 'bun' },
  { bg: '#6f8f74', skin: '#a9714e', hair: '#120d0c', top: '#e5c15e', style: 'short' },
  { bg: '#c07a86', skin: '#edbd98', hair: '#5a3626', top: '#34405e', style: 'cap' },
];
const face = ({ bg, skin, hair, top, style }) => {
  const back = {
    long: `<path d="M150 250 Q140 90 256 88 Q372 90 362 250 L384 420 H128Z" fill="${hair}"/>`,
    curly: times(13, (i) => {
      const a = Math.PI * (0.9 + (i / 12) * 1.2);
      return `<circle cx="${256 + Math.cos(a) * 112}" cy="${212 + Math.sin(a) * 112}" r="48" fill="${hair}"/>`;
    }),
    bun: `<circle cx="256" cy="76" r="50" fill="${hair}"/>`,
    short: '',
    cap: '',
  }[style];
  const front = {
    long: `<path d="M158 236 Q160 100 262 104 Q354 110 354 236 Q330 160 250 156 Q190 160 158 236Z" fill="${hair}"/>`,
    curly: `<path d="M160 220 Q180 120 256 124 Q332 120 352 220 Q320 168 256 170 Q196 168 160 220Z" fill="${hair}"/>`,
    bun: `<path d="M160 240 Q150 106 256 104 Q362 106 352 240 Q340 162 256 154 Q172 162 160 240Z" fill="${hair}"/>`,
    short: `<path d="M156 232 Q146 100 262 96 Q370 100 356 232 Q346 176 320 160 Q240 168 190 152 Q164 180 156 232Z" fill="${hair}"/>`,
    cap: `<path d="M152 210 Q150 96 256 94 Q362 96 360 210 Z" fill="#f3ead9"/><path d="M150 204 H382 Q400 216 384 226 H150Z" fill="#d8cbb4"/>`,
  }[style];
  return doc(
    '',
    `<rect width="512" height="512" fill="${bg}"/>${back}<path d="M60 512 Q70 400 200 384 L206 330 H306 L312 384 Q442 400 452 512Z" fill="${top}"/><path d="M204 330 H308 V388 Q256 430 204 388Z" fill="${skin}"/><path d="M204 350 Q256 384 308 350 V366 Q256 400 204 366Z" fill="#000" opacity=".14"/><ellipse cx="256" cy="248" rx="96" ry="120" fill="${skin}"/>${front}
   <path d="M172 244 h72 q4 44 -34 44 q-38 0 -38 -44z M268 244 h72 q0 44 -38 44 q-38 0 -34 -44z" fill="#191214"/><path d="M240 250 h32" stroke="#191214" stroke-width="7"/><path d="M226 322 q30 20 60 0" stroke="#8a4a3a" stroke-width="6" fill="none" stroke-linecap="round"/>`,
    512,
    512,
  );
};

async function save(name, svg, w, h, grain = 16) {
  const noise = await sharp({ create: { width: w, height: h, channels: 3, background: '#808080', noise: { type: 'gaussian', mean: 128, sigma: grain } } })
    .greyscale()
    .png()
    .toBuffer();
  const vignette = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><defs><radialGradient id="v" r=".78"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".34"/></radialGradient></defs><rect width="${w}" height="${h}" fill="url(#v)"/></svg>`,
  );
  const base = await sharp(Buffer.from(svg)).resize(w, h).png().toBuffer();
  await sharp(base)
    .composite([{ input: vignette }, { input: noise, blend: 'soft-light' }])
    .flatten({ background: '#000' })
    .jpeg({ quality: 88, mozjpeg: true })
    .toFile(`${OUT}${name}.jpg`);
}

/** Cut-out people for the 3D plaza, rim-lit by the portal in front of them. */
const standing = [
  { h: 900, hair: 'short', arms: ['down', 'down'] },
  { h: 840, hair: 'long', arms: ['down', 'down'], skirt: true },
  { h: 880, hair: 'curly', arms: ['hip', 'down'] },
  { h: 830, hair: 'bun', arms: ['down', 'hip'] },
  { h: 890, hair: 'cap', arms: ['down', 'up'] },
  { h: 860, hair: 'long', arms: ['up', 'up'] },
];
for (let i = 0; i < standing.length; i++) {
  const p = { ...standing[i], x: 400, y: 1190 };
  const svg = doc(
    `<filter id="d"><feMorphology operator="dilate" radius="2"/><feGaussianBlur stdDeviation="1.4"/></filter><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset=".25" stop-color="#fff"/><stop offset=".75" stop-color="#fff" stop-opacity="0"/></linearGradient><mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="800" height="1200"><rect width="800" height="1200" fill="url(#fade)"/></mask>`,
    `<g mask="url(#m)"><g filter="url(#d)" opacity=".4">${person({ ...p, fill: '#e0a79c' })}</g></g>${person({ ...p, fill: '#080506' })}`,
    800,
    1200,
  );
  await sharp(Buffer.from(svg)).png({ palette: true }).toFile(`${OUT}person-${i + 1}.png`);
}

for (const [name, make] of Object.entries(scenes)) await save(name, make(), W, H);
await save('tokyo', tokyo(), S, S, 10);
await save('planet', planet(), S, S, 10);
for (let i = 0; i < faces.length; i++) await save(`face-${i + 1}`, face(faces[i]), 512, 512, 8);
console.log('photos written to', OUT);
