// Stills for the slides: node scripts/visuals.mjs ../prezentare/vizuale-ppt
import { bundle } from '@remotion/bundler'; import { openBrowser, renderStill, selectComposition } from '@remotion/renderer'; import { mkdirSync } from 'node:fs'; import { resolve } from 'node:path';
const out = resolve(process.argv[2]); mkdirSync(out, { recursive: true });
const VR = ['inel-tokyo', 'inel-sute-de-poze', 'inel-pozele-tuturor', 'inel-oglinda-tu', 'inel-oglinda-suc', 'inel-oglinda-disco', 'inel-oglinda-planete', 'inel-golf', 'inel-cosmos'], VP = ['telefon-camera', 'telefon-gest', 'telefon-pe-portal', 'telefon-harta', 'telefon-colt', 'telefon-golf'], VS = ['aproape-poza-ta', 'fundal-gramada-poze', 'grila-62-la-suta', 'carusel-poze', 'harta-nibiru', 'logo-inchis', 'logo-deschis', 'logo-pe-roz', 'cuvant-tokyo', 'cuvant-oglinda', 'cuvant-golf'];
const serveUrl = await bundle({ entryPoint: resolve('src/index.ts'), publicDir: resolve('public'), outDir: resolve('.bundle-v') }); const b = await openBrowser('chrome', { chromiumOptions: { gl: 'angle' } });
for (const [id, names] of [['VR', VR], ['VP', VP], ['VS', VS]]) for (const name of names) {
  if (process.argv[3] && !process.argv[3].split(',').includes(name)) continue;
  const jpg = name === 'fundal-gramada-poze' || name === 'aproape-poza-ta' || name === 'harta-nibiru', inputProps = { name }, composition = await selectComposition({ serveUrl, id, inputProps, puppeteerInstance: b });
  await renderStill({ serveUrl, composition, inputProps, output: `${out}/${name}.${jpg ? 'jpg' : 'png'}`, imageFormat: jpg ? 'jpeg' : 'png', jpegQuality: jpg ? 92 : undefined, scale: id === 'VS' && name !== 'harta-nibiru' ? 1.5 : 1, puppeteerInstance: b, chromiumOptions: { gl: 'angle' } });
}
await b.close({ silent: true }); console.log('ok');
