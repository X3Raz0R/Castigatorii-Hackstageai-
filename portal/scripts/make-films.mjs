/**
 * Changes a recording beforehand with the video model, once per look in public/brands/looks.json,
 * so the realistic mirror has something to show without a network.
 *   node scripts/make-films.mjs            says what it would cost
 *   node scripts/make-films.mjs --pay      makes the ones that are missing
 *   node scripts/make-films.mjs --pay coca makes only that one
 */
import { openAsBlob } from 'node:fs';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createDecartClient, models } from '@decartai/sdk';

const at = (path) => fileURLToPath(new URL(`../public${path}`, import.meta.url));
const PRICE = 0.04; // dollars a second, 720p
const SECONDS = { '/film/petrecere.mp4': 27.3 };

try {
  process.loadEnvFile(fileURLToPath(new URL('../../.env.local', import.meta.url)));
} catch {
  // told below
}
const only = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const looks = JSON.parse(await readFile(at('/brands/looks.json'), 'utf8'));
const jobs = [];
for (const look of looks) {
  if (only.length && !only.includes(look.id)) continue;
  for (const [from, to] of Object.entries(look.films ?? {})) {
    if (!(await stat(at(to)).catch(() => null))) jobs.push({ look, from, to });
  }
}
const cost = jobs.reduce((sum, j) => sum + (SECONDS[j.from] ?? 30) * PRICE, 0);
console.log(`${jobs.length} films to make, about $${cost.toFixed(2)}`);
if (process.argv.includes('--pay') && jobs.length) {
  if (!process.env.DECART_API_KEY) throw new Error('DECART_API_KEY is empty in .env.local');
  const client = createDecartClient({ apiKey: process.env.DECART_API_KEY });
  for (const { look, from, to } of jobs) {
    console.log(look.title);
    const result = await client.queue.submitAndPoll({
      model: models.video('lucy-2.6'),
      data: await openAsBlob(at(from), { type: 'video/mp4' }),
      prompt: `${look.always}${look.hand ? `. ${look.hand}` : ''}.`,
      onStatusChange: (job) => console.log(' ', job.status),
    });
    if (result.status !== 'completed') {
      console.warn('  failed:', result.error ?? result.status);
      continue;
    }
    await writeFile(at(to), Buffer.from(await result.data.arrayBuffer()));
  }
}
