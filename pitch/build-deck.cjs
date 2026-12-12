/**
 * Builds pitch/nibi-pitch.pptx. Pictures come from the film:
 *   cd video && npm run deck-pictures
 *   node pitch/build-deck.cjs <pptxgenjs folder> <apply_theme.js>
 */
const path = require('node:path');
const [, , GEN, APPLY] = process.argv;
const pptxgen = require(GEN);
const { applyTheme } = require(APPLY);

const IMG = path.join(__dirname, '../video/out/deck');
const PHOTOS = path.join(__dirname, '../video/public/photos');
const frame = (n) => path.join(IMG, `element-${n}.jpeg`);

// docs/BRIEF-V2.md §3: base, surfaces, text, Nibiru pink.
const THEME = {
  name: 'Nibi',
  headFontFace: 'Arial',
  bodyFontFace: 'Arial',
  colors: {
    dk1: '0E0B0C', lt1: 'F7F0F2', dk2: '1B1618', lt2: 'B3A6AA',
    accent1: 'FFA0D1', accent2: '2A2225', accent3: 'FF8AC6', accent4: '2B0A1B', accent5: '8B7F83', accent6: '372D31',
    hlink: 'FFA0D1', folHlink: 'B3A6AA',
  },
};

const pres = new pptxgen();
pres.layout = 'LAYOUT_WIDE';
pres.title = 'Nibi';
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
const S = pres.SchemeColor;
const BG = S.text1; // near-black
const TEXT = S.background1;
const TEXT2 = S.background2;
const PINK = S.accent1;

const X = 0.83; // the film's 120 px left margin
const title = (o) => ({ placeholder: { options: { name: 'title', type: 'title', x: X, color: TEXT, bold: true, align: 'left', margin: 0, charSpacing: -1.2, lineSpacingMultiple: 0.95, ...o }, text: '' } });
const body = (o) => ({ placeholder: { options: { name: 'body', type: 'body', x: X, color: TEXT2, align: 'left', margin: 0, fontSize: 22, lineSpacingMultiple: 1.1, ...o }, text: '' } });
const source = { placeholder: { options: { name: 'source', type: 'body', x: X, y: 6.82, w: 11.6, h: 0.32, color: TEXT2, fontSize: 11, align: 'left', valign: 'middle', margin: 0 }, text: '' } };

pres.defineSlideMaster({ title: 'Picture', background: { color: BG }, objects: [title({ y: 0.65, w: 5.0, h: 2.05, fontSize: 44, valign: 'bottom' }), body({ y: 2.95, w: 4.45, h: 1.25, valign: 'top', fontSize: 20 }), source] });
pres.defineSlideMaster({ title: 'Cover', background: { color: BG }, objects: [title({ y: 0.65, w: 4.6, h: 2.05, fontSize: 96, valign: 'bottom', charSpacing: -3 }), body({ y: 2.95, w: 4.45, h: 1.25, valign: 'top', fontSize: 20, color: TEXT }), source] });
pres.defineSlideMaster({ title: 'Headline', background: { color: BG }, objects: [title({ y: 0.6, w: 11.6, h: 0.85, fontSize: 44, valign: 'middle' }), source] });
pres.defineSlideMaster({ title: 'Closing', background: { color: BG }, objects: [title({ y: 0.6, w: 11.6, h: 0.85, fontSize: 44, valign: 'middle' }), body({ y: 6.05, w: 11.6, h: 0.5, valign: 'top' }), source] });

function picture(sectionTitle, file, alt, masterName = 'Picture') {
  const s = pres.addSlide({ masterName, sectionTitle });
  s.addImage({ path: file, x: 0, y: 0, w: 13.333, h: 7.5, altText: alt, objectName: 'Imagine' });
  return s;
}
const fill = (s, t, b, src, notes) => {
  s.addText(t, { placeholder: 'title' });
  if (b) s.addText(b, { placeholder: 'body' });
  s.addText(src || 'Imagine ilustrată, desenată în cod cu ajutorul AI.', { placeholder: 'source' });
  s.addNotes(notes);
};

/** The signature: housing, picture cut to a circle, bright ring. */
function portal(s, cx, cy, r, file, alt) {
  const h = r * 1.075;
  s.addShape(pres.ShapeType.ellipse, { x: cx - h, y: cy - h, w: h * 2, h: h * 2, fill: { color: S.accent2 }, line: { color: S.accent6, width: 0.75 }, objectName: 'Ramă portal' });
  s.addImage({ path: file, x: cx - r, y: cy - r, w: r * 2, h: r * 2, rounding: true, altText: alt, objectName: 'Ecran portal' });
  s.addShape(pres.ShapeType.ellipse, { x: cx - r, y: cy - r, w: r * 2, h: r * 2, line: { color: TEXT, width: 2 }, objectName: 'Inel portal' });
}
const text = (s, t, o) => s.addText(t, { isTextBox: true, margin: 0, color: TEXT, valign: 'top', ...o });

// ── 1 ──
pres.addSection({ title: 'Povestea' });
fill(
  picture('Povestea', frame('0816'), 'Un portal rotund pe care a ajuns poza a cinci prieteni, seara, la festival', 'Cover'),
  'Nibi',
  'Nibiru e o planetă, portalurile sunt ușile ei, iar telefonul tău e cel mai mic portal.',
  'Concept pentru HACKSTAGE 2026, fără afiliere la Nibiru. Ilustrație desenată în cod cu ajutorul AI.',
  'Slide-ul stă pe ecran cât vă așezați. Nu îl citiți. Începeți direct cu slide-ul 2.',
);
// ── 2 ──
fill(
  picture('Povestea', frame('0207'), 'Un disc din 42.000 de puncte, câte unul pentru fiecare vizitator dintr-o zi; cinci sunt roz'),
  'Cinci prieteni,\nîncă 42.000\nde oameni',
  'Vă pierdeți în mulțime, iar pozele din aceeași seară ajung în șase conversații.',
  'Media pe zi la Nibiru în 2026: zilesinopti.ro, 1 septembrie 2026. Discul are exact 42.000 de puncte.',
  '„Sunteți cinci prieteni la Nibiru. În ziua aia mai sunt acolo, în medie, încă 42.000 de oameni. Vă pierdeți o dată la o oră, iar pozele din seara aia ajung în șase conversații diferite. Una dintre ele se numește «Plaja final 2».”\n\nDiscul are exact 42.000 de puncte, unul pentru fiecare vizitator. Cinci sunt roz: prietenii.\n\nAtenție: 42.000 e media pe zi, nu un maxim. „Șase conversații” e povestea noastră, nu o statistică.',
);
// ── 3 ──
fill(
  picture('Povestea', frame('1017'), 'Telefonul în prim-plan și portalul în spate arată aceeași poză în același cerc'),
  'Telefonul tău e cel mai mic portal',
  'Se deschide direct pe cameră, fără cont. Poza ajunge în albumul găștii.',
  null,
  '„Nibiru e o planetă. Noi i-am făcut uși: portaluri rotunde, mari, în festival. Iar telefonul tău e cel mai mic dintre ele. Îl cheamă Nibi.”\n\nAici trecem de la slide-uri la demo: operatorul pune portalul pe ecranul mare. Slide-urile 4-6 sunt rezerva dacă demo-ul nu pornește.',
);
// ── 4 ──
pres.addSection({ title: 'Produsul' });
fill(
  picture('Produsul', frame('0694'), 'Poza a ieșit din telefon și zboară spre portal'),
  'Un gest în sus și poza e pe portal',
  'Poza se încarcă dinainte. Gestul spune doar „arat-o acum”.',
  'Ținta de proiectare, nemăsurată încă: sub o jumătate de secundă. Ilustrație desenată în cod cu ajutorul AI.',
  'Momentul principal. În demo: spuneți „Acum, atenție la portal”, faceți gestul, apoi tăceți trei secunde.\n\nDacă gestul nu e detectat, trageți poza în sus cu degetul: „Sau așa, cu degetul.”\n\nȚinta de viteză e sub o jumătate de secundă, de la gest la imagine. Dacă ați măsurat timpul real pe telefon, spuneți cifra măsurată.',
);
// ── 5 ──
fill(
  picture('Produsul', path.join(IMG, 'map.jpg'), 'Harta 3D a festivalului, cu prietenii, pozele pe zone și drumul până la Ana'),
  'Tragi de colț,\nîi găsești',
  'Prietenii, drumul până la ei și pozele, strânse pe zone și pe ore.',
  'Desen propriu, după planul public al locului. Persoanele, pozele și ruta din imagine sunt exemple.',
  '„Tragi de colț și se deschide Nibiru. Ăsta e terenul real, desenat de noi în 3D. Suntem în București, deci pozițiile și pozele de pe hartă sunt exemple. Aici îți vezi prietenii. Aici sunt pozele, strânse pe zone și pe ore.”\n\nAtingeți Portal Tokyo, apoi „Du-mă acolo”.',
);
// ── 6 ──
{
  const s = pres.addSlide({ masterName: 'Headline', sectionTitle: 'Produsul' });
  portal(s, 3.75, 4.0, 1.95, path.join(IMG, 'mosaic.jpg'), 'Mozaic de poze în portal');
  portal(s, 9.58, 4.0, 1.95, path.join(PHOTOS, 'golf.jpg'), 'O gaură de golf pe o planetă mică, în portal');
  text(s, 'Creează-ți momentul: fiecare poză aruncată rămâne pe perete', { x: 1.35, y: 6.2, w: 4.8, h: 0.6, fontSize: 16, align: 'center', color: TEXT2 });
  text(s, 'Golf: telefonul e crosa, portalul e terenul', { x: 7.18, y: 6.2, w: 4.8, h: 0.6, fontSize: 16, align: 'center', color: TEXT2 });
  fill(s, 'Același portal e și perete, și joc', null, null,
    '„Poza nu dispare. Rămâne pe portal, lângă tot ce au lăsat ceilalți. Peretele se rearanjează singur, iar ultima poză e mereu cea mai mare. Aici ajung doar pozele pe care le arunci tu.”\n\n„Același portal poate fi și un joc. Telefonul e crosa.” Aici dați telefonul unui jurat: o singură lovitură.\n\nDacă golful nu e gata la feature freeze, spuneți „e următorul pas”.');
}
// ── 7 ──
pres.addSection({ title: 'Festivalul' });
{
  const s = pres.addSlide({ masterName: 'Headline', sectionTitle: 'Festivalul' });
  const offers = [
    ['O lume', 'Portalul arată o planetă făcută pentru sponsor, pe o perioadă.', path.join(PHOTOS, 'planet.jpg'), 'Peisaj de pe o planetă imaginară'],
    ['Un joc', 'Jucat cu telefonul, pe portal, în fața tuturor.', path.join(PHOTOS, 'golf.jpg'), 'Joc de golf pe o planetă mică'],
    ['O ramă', 'Pe pozele aruncate, pe care oamenii le păstrează.', path.join(IMG, 'frame.jpg'), 'Poza unui grup într-o ramă cu textul „brandul tău aici”'],
  ];
  offers.forEach(([name, line, file, alt], i) => {
    const cx = 2.48 + i * 4.18;
    portal(s, cx, 3.35, 1.45, file, alt);
    text(s, name, { x: cx - 1.65, y: 5.15, w: 3.3, h: 0.42, fontSize: 24, bold: true, align: 'center' });
    text(s, line, { x: cx - 1.65, y: 5.62, w: 3.3, h: 0.75, fontSize: 15, align: 'center', color: TEXT2 });
  });
  fill(s, 'Trei locuri noi pentru sponsori', null, 'Propunere pentru pilot: 1.500 – 3.000 € pe seară. Estimare, nu preț testat. Fără mărci reale în imagini.',
    '„Pentru festival, fiecare portal e un loc nou de vândut: o lume făcută pentru un sponsor, un joc sau o ramă pe poze. Nu e un banner pe lângă care treci. E ceva ce ai făcut tu, cu gașca ta.”\n\nDacă întreabă de bani: 1.500 – 3.000 € pe seară pentru un sponsor, estimare din prețuri publice ale oglinzilor închiriate (docs/PORTAL-COSTS.md), nu un preț testat. Construit azi: oglinda cu look-uri de sponsor și raportul (apariții, secunde, produse în mână). Ramele și lumile de sponsor nu sunt construite: spuneți „propunem”.\n\nMărcile din imagini sunt inventate sau scrise „brandul tău aici”.');
}
// ── 8 ──
{
  const s = pres.addSlide({ masterName: 'Headline', sectionTitle: 'Festivalul' });
  // One small ring per opening day, the first one lit.
  const cols = 11;
  for (let i = 0; i < 74; i++) {
    const d = 0.36;
    s.addShape(pres.ShapeType.ellipse, {
      x: 6.95 + (i % cols) * 0.5, y: 2.15 + Math.floor(i / cols) * 0.57, w: d, h: d,
      ...(i === 0 ? { fill: { color: PINK } } : {}),
      line: { color: i === 0 ? PINK : TEXT2, width: 1.5 }, objectName: `Ziua ${i + 1}`,
    });
  }
  text(s, [{ text: 'Peste 2.000.000', options: { bold: true, fontSize: 34, color: TEXT, breakLine: true } }, { text: 'de vizitatori în primul sezon', options: { fontSize: 18, color: TEXT2 } }], { x: X, y: 2.1, w: 5.4, h: 1.1 });
  text(s, [{ text: 'Muzeul Planetelor', options: { bold: true, fontSize: 34, color: TEXT, breakLine: true } }, { text: 'există deja, se vizitează seara. Portalurile îi duc planetele mai departe.', options: { fontSize: 18, color: TEXT2 } }], { x: X, y: 3.6, w: 5.0, h: 1.4 });
  text(s, '24 iunie – 5 septembrie 2027', { x: 6.95, y: 6.2, w: 5.4, h: 0.35, fontSize: 16, color: TEXT2 });
  fill(s, 'În 2027, Nibiru e deschis 74 de zile', null, 'Vizitatori: zilesinopti.ro, 1 septembrie 2026. Sezonul 2027 și Muzeul Planetelor: nibiru.net.',
    'Fiecare cerc e o zi din sezonul 2027. Primul, cel roz, e 24 iunie.\n\n„Nibiru are deja tema: e o planetă, cu un Muzeu al Planetelor. Noi îi dăm ușile.”\n\nCifre permise: peste 2.000.000 de vizitatori în primul sezon; peste 2.600.000 de vizite împreună cu Beach, Please!; în medie 42.000 pe zi. Articolul nu spune cine a furnizat cifrele. Dacă juriul le corectează, au dreptate.');
}
// ── 9 ──
{
  const s = pres.addSlide({ masterName: 'Closing', sectionTitle: 'Festivalul' });
  const steps = [
    ['Azi', 'Demo-ul rulează pe telefon și pe laptop, în rețeaua locală, fără internet.'],
    ['Până în iunie', 'Filtru automat pentru poze, reguli pentru minori și un test cu mulțime reală.'],
    ['24 iunie 2027', 'Un portal la Nibiru, cu un singur sponsor.'],
  ];
  // Three rings that grow from phone size to portal size.
  const r = [0.42, 0.75, 1.15];
  const cx = [X + 0.42 * 1.075, 5.35, 9.75];
  steps.forEach(([when, what], i) => {
    const cy = 3.0;
    portal(s, cx[i], cy, r[i], [path.join(IMG, 'friends-square.jpg'), path.join(IMG, 'stage-square.jpg'), path.join(PHOTOS, 'tokyo.jpg')][i], ['Poza grupului', 'Mulțimea la scenă', 'Portal Tokyo'][i]);
    const tx = cx[i] - r[i] * 1.075;
    text(s, when, { x: tx, y: 4.4, w: 3.4, h: 0.4, fontSize: 22, bold: true });
    text(s, what, { x: tx, y: 4.85, w: 3.2, h: 0.8, fontSize: 15, color: TEXT2 });
  });
  fill(s, 'Începem cu un singur portal', [{ text: 'Nibiru e o planetă, portalurile sunt ușile ei, iar telefonul tău e cel mai mic portal.', options: { color: TEXT, bold: true } }],
    'Planul e propunerea noastră, nediscutată cu organizatorul.',
    '„Noi vrem să începem cu un singur portal.” Apoi, rar, fraza de final, cu telefonul ridicat în fața portalului. Stop.\n\nCe e real azi și ce e simulat: vedeți tabelul din pitch/script-ro.md, completat după testul pe telefoane. Nu spuneți că merge ceva ce nu ați bifat acolo. Dacă demo-ul rulează doar parțial pe telefon, schimbați textul de sub „Azi”.');
}

(async () => {
  const out = path.join(__dirname, 'nibi-pitch.pptx');
  await pres.writeFile({ fileName: out });
  await applyTheme(out, THEME);
  console.log(out);
})();
