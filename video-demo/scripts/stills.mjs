// node scripts/stills.mjs <out> <seconds...> : single frames for review, from one bundle and one browser.
import { bundle } from '@remotion/bundler'; import { openBrowser, renderStill, selectComposition } from '@remotion/renderer'; import { mkdirSync } from 'node:fs';
const [out, ...ts] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const serveUrl = await bundle({ entryPoint: 'src/index.ts' }), o = { chromiumOptions: { gl: 'angle' } }, b = await openBrowser('chrome', o);
const composition = await selectComposition({ serveUrl, id: 'NibiDemo', puppeteerInstance: b, ...o });
for (const t of ts) { const t0 = Date.now(); await renderStill({ composition, serveUrl, frame: Math.round(Number(t) * 60), output: `${out}/${Number(t).toFixed(2).padStart(5, '0')}.jpg`, imageFormat: 'jpeg', jpegQuality: 90, puppeteerInstance: b, timeoutInMilliseconds: 120000, onBrowserLog: (l) => l.type === 'error' && console.log(l.text.slice(0, 600)), ...o }).catch((e) => console.log(t, e.message.slice(0, 500))); console.log(t, Date.now() - t0); }
await b.close({ silent: true }); process.exit(0);
