// Contact sheet: node scripts/sheet.mjs A 1,2.5,4 out.jpg
import { bundle } from '@remotion/bundler'; import { openBrowser, renderStill, selectComposition } from '@remotion/renderer';
import { mkdirSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs'; import { execFileSync } from 'node:child_process'; import { resolve } from 'node:path';
const [id, times, out, cols = '4'] = process.argv.slice(2); const list = times.split(',').map(Number); const dir = resolve(`.sheet-${id}`); rmSync(dir, { recursive: true, force: true }); mkdirSync(dir);
const serveUrl = await bundle({ entryPoint: resolve('src/index.ts'), publicDir: resolve('public') });
const b = await openBrowser('chrome', { chromiumOptions: { gl: 'angle' } }); const composition = await selectComposition({ serveUrl, id, puppeteerInstance: b });
let k = 0; await Promise.all([0, 1, 2, 3].map(async () => { while (k < list.length) { const i = k++; await renderStill({ serveUrl, composition, frame: Math.min(3599, Math.round(list[i] * 60)), output: `${dir}/${String(i).padStart(2, '0')}.jpeg`, imageFormat: 'jpeg', scale: 1 / 3, puppeteerInstance: b, chromiumOptions: { gl: 'angle' }, timeoutInMilliseconds: 60000 }); } }));
await b.close({ silent: true });
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `${dir}/%02d.jpeg`, '-vf', `tile=${cols}x${Math.ceil(list.length / +cols)}:padding=6`, '-frames:v', '1', '-update', '1', out]); rmSync(dir, { recursive: true, force: true }); console.log('ok', out);
