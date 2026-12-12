#!/usr/bin/env node
/**
 * Builds the 15-second stage snippets that ship inside the app.
 *
 *   node scripts/fetch-snippets.mjs            fetch what is missing
 *   node scripts/fetch-snippets.mjs --force    redo everything
 *   node scripts/fetch-snippets.mjs --synth    no network: generated beats only
 *   node scripts/fetch-snippets.mjs --only yeat,nane
 *
 * For every artist in src/data/lineup.ts it takes Deezer's free 30 s preview of
 * a top track, cuts the loudest 15 s, and writes mono Ogg/Opus at ~32 kbps to
 * public/snippets/<artistId>.ogg (about 60 KB each). If the preview cannot be
 * had, a distinct beat is synthesized with ffmpeg so the app always has audio.
 *
 * The .ogg files are git-ignored (licensed previews, demo use only);
 * public/snippets/manifest.json is committed.
 *
 * Needs Node 22+ and ffmpeg/ffprobe on PATH. No npm dependencies.
 */
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(here, '..');
const lineupFile = join(appRoot, 'src', 'data', 'lineup.ts');

const SNIPPET_SECONDS = 15;
const FALLBACK_START = 8;
const BITRATE = '32k';
const FADE_IN = 0.2;
const FADE_OUT = 0.7;

/**
 * Deezer artist ids, pinned because several names are ambiguous
 * ("Ian", "Oscar", "Rava" all match unrelated acts in a plain search).
 */
const DEEZER_ARTIST = {
  'lil-uzi-vert': 7101343,
  yeat: 13639985,
  'swae-lee': 7627172,
  'trippie-redd': 11934257,
  'ken-carson': 2568121,
  ian: 60253,
  azteca: 250474,
  oscar: 72794972,
  amuly: 12744863,
  nane: 5041929,
  'killa-fonic': 10277906,
  rava: 1664003,
  'albert-nbn': 105038422,
  'yny-sebi': 87265392,
};

// ───────────────────────────── arguments ─────────────────────────────

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const option = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const force = flag('--force');
const synthOnly = flag('--synth');
const only = option('--only')?.split(',').map((s) => s.trim()).filter(Boolean);
const outDir = resolve(option('--out') ?? join(appRoot, 'public', 'snippets'));

// ────────────────────────────── helpers ──────────────────────────────

/** Runs a binary without a shell; resolves with stdout as a Buffer. */
function run(bin, args) {
  return new Promise((ok, fail) => {
    const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    const out = [];
    const err = [];
    child.stdout.on('data', (d) => out.push(d));
    child.stderr.on('data', (d) => err.push(d));
    child.on('error', fail);
    child.on('close', (code) => {
      if (code === 0) ok(Buffer.concat(out));
      else fail(new Error(`${bin} exited ${code}: ${Buffer.concat(err).toString().trim().slice(-400)}`));
    });
  });
}

async function getJson(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const body = await res.json();
  if (body?.error) throw new Error(body.error.message ?? 'Deezer error');
  return body;
}

async function download(url, file) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length < 20_000) throw new Error('preview is too small to be audio');
  await writeFile(file, bytes);
}

/** `artist('id', 'Name', …)` rows of lineup.ts, so the list lives in one place. */
async function readArtists() {
  const source = await readFile(lineupFile, 'utf8');
  const rows = [...source.matchAll(/\bartist\(\s*'([^']+)'\s*,\s*(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)")/g)];
  const artists = rows.map((m) => ({ id: m[1], name: (m[2] ?? m[3]).replace(/\\(.)/g, '$1') }));
  if (artists.length === 0) throw new Error(`no artist(...) rows found in ${lineupFile}`);
  return artists;
}

const norm = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

/** Titles that should not be on a big screen at a demo. */
const UNSUITABLE = /fuck|bitch|shit|nigg|pula|pizd|muie/i;

/**
 * A track with a preview by this artist: the pinned artist's top tracks first,
 * then the public search. Prefers tracks where the artist is the lead (a top
 * list also holds features), skips tracks another artist already took (collabs)
 * and titles unfit for a demo.
 */
async function findTrack(artist, used) {
  const pinned = DEEZER_ARTIST[artist.id];
  const usable = (t) => t.preview && !used.has(t.id);
  const clean = (t) => !UNSUITABLE.test(t.title ?? '');
  const pick = (tracks, isLead) =>
    tracks.find((t) => usable(t) && clean(t) && isLead(t)) ??
    tracks.find((t) => usable(t) && clean(t)) ??
    tracks.find(usable) ??
    null;

  if (pinned) {
    try {
      const top = await getJson(`https://api.deezer.com/artist/${pinned}/top?limit=20`);
      const hit = pick(top.data ?? [], (t) => t.artist?.id === pinned);
      if (hit) return hit;
    } catch (err) {
      console.warn(`  top tracks failed (${err.message}), trying search`);
    }
  }
  const q = encodeURIComponent(`artist:"${artist.name}"`);
  const found = await getJson(`https://api.deezer.com/search?q=${q}&limit=20`);
  return pick(found.data ?? [], (t) => norm(t.artist?.name ?? '') === norm(artist.name));
}

/**
 * Start (seconds) of the loudest 15 s of a file, from RMS energy in half-second
 * windows of an 8 kHz mono decode. Falls back to 8 s in when it cannot tell.
 */
async function loudestStart(file) {
  const RATE = 8000;
  const HOP = RATE / 2;
  try {
    const pcm = await run('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(RATE), '-f', 's16le', '-']);
    const samples = Math.floor(pcm.length / 2);
    const duration = samples / RATE;
    if (duration <= SNIPPET_SECONDS + 0.5) return 0;
    const energy = [];
    for (let at = 0; at + HOP <= samples; at += HOP) {
      let sum = 0;
      for (let i = at; i < at + HOP; i++) {
        const v = pcm.readInt16LE(i * 2) / 32768;
        sum += v * v;
      }
      energy.push(sum / HOP);
    }
    const span = SNIPPET_SECONDS * 2;
    let best = -1;
    let bestAt = 0;
    let rolling = 0;
    for (let i = 0; i < energy.length; i++) {
      rolling += energy[i];
      if (i >= span) rolling -= energy[i - span];
      if (i >= span - 1 && rolling > best) {
        best = rolling;
        bestAt = i - span + 1;
      }
    }
    if (best <= 0) throw new Error('silent');
    return Math.max(0, Math.min(bestAt / 2, duration - SNIPPET_SECONDS));
  } catch {
    return FALLBACK_START;
  }
}

/** Cuts, normalises, fades and encodes. `input` is the ffmpeg input arguments. */
async function encode(input, out) {
  const fadeOutAt = (SNIPPET_SECONDS - FADE_OUT).toFixed(2);
  await run('ffmpeg', [
    '-y', '-v', 'error',
    ...input,
    '-t', String(SNIPPET_SECONDS),
    '-vn', '-map_metadata', '-1',
    // One loudness for every snippet, so hopping between stages never jumps in volume.
    '-af', `loudnorm=I=-15:TP=-1.5:LRA=11,afade=t=in:d=${FADE_IN},afade=t=out:st=${fadeOutAt}:d=${FADE_OUT}`,
    '-ac', '1', '-ar', '48000',
    '-c:a', 'libopus', '-b:a', BITRATE, '-vbr', 'on', '-application', 'audio',
    out,
  ]);
}

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A trap-ish loop (kick, sub, hats, a plucked lead) whose tempo, key and melody depend on the artist id. */
function synthInput(artistId) {
  const h = hash(artistId);
  const bpm = 124 + (h % 12) * 4;
  const root = [41.2, 43.65, 46.25, 49.0, 55.0, 61.74][(h >>> 4) % 6];
  const step = [3, 5, 7, 10][(h >>> 8) % 4];
  const B = (60 / bpm).toFixed(5);
  const H = (30 / bpm).toFixed(5);
  const kick = `0.9*sin(2*PI*(48*mod(t,${B})+8*(1-exp(-30*mod(t,${B})))))*exp(-9*mod(t,${B}))`;
  const sub = `0.32*sin(2*PI*${root}*t)*(0.55+0.45*sin(2*PI*t/(8*${B})))`;
  const hats = `0.09*(2*random(0)-1)*exp(-45*mod(t,${H}))`;
  const lead =
    `0.17*sin(2*PI*${root * 8}*pow(2,mod(floor(t/${H})*${step},12)/12)*t)` +
    `*(1-exp(-200*mod(t,${H})))*exp(-5*mod(t,${H}))`;
  const expr = `0.85*tanh(1.3*(${kick}+${sub}+${hats}+${lead}))`;
  return ['-f', 'lavfi', '-i', `aevalsrc=exprs='${expr}':s=48000:d=${SNIPPET_SECONDS}`];
}

async function measure(file) {
  const { size } = await stat(file);
  let durationSec = SNIPPET_SECONDS;
  try {
    const out = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
    const parsed = Number.parseFloat(out.toString());
    if (Number.isFinite(parsed) && parsed > 0) durationSec = Math.round(parsed * 100) / 100;
  } catch {
    // ffprobe missing: the encoder was told the length, keep that.
  }
  return { bytes: size, durationSec };
}

async function readManifest(file) {
  try {
    const parsed = JSON.parse(await readFile(file, 'utf8'));
    return parsed && typeof parsed.snippets === 'object' ? parsed : { snippets: {} };
  } catch {
    return { snippets: {} };
  }
}

// ──────────────────────────────── main ───────────────────────────────

async function main() {
  try {
    await run('ffmpeg', ['-version']);
  } catch {
    console.error('ffmpeg is not on PATH. Install it (winget install Gyan.FFmpeg) and run again.');
    process.exit(1);
  }

  const artists = (await readArtists()).filter((a) => !only || only.includes(a.id));
  await mkdir(outDir, { recursive: true });
  const manifestFile = join(outDir, 'manifest.json');
  const manifest = await readManifest(manifestFile);
  const work = await mkdtemp(join(tmpdir(), 'nibi-snippets-'));
  let failed = 0;
  // Deezer track ids already taken, so two artists on one collab do not share a snippet.
  // With --force every artist in this run picks again, so only the others' tracks count.
  const redone = new Set(force ? artists.map((a) => a.id) : []);
  const used = new Set(
    Object.entries(manifest.snippets)
      .filter(([id]) => !redone.has(id))
      .map(([, e]) => e.deezerTrackId)
      .filter(Boolean),
  );

  try {
    for (const artist of artists) {
      const file = `${artist.id}.ogg`;
      const out = join(outDir, file);
      const known = manifest.snippets[artist.id];
      const exists = await stat(out).then(() => true, () => false);
      if (exists && known && !force) {
        console.log(`= ${artist.name}: kept (${known.source}, ${known.bytes} B)`);
        continue;
      }
      // Its old track is free again for this artist (or anyone) to pick.
      if (known?.deezerTrackId) used.delete(known.deezerTrackId);

      let entry = null;
      if (!synthOnly) {
        try {
          const track = await findTrack(artist, used);
          if (!track) throw new Error('no track with a preview');
          const raw = join(work, `${artist.id}.mp3`);
          await download(track.preview, raw);
          const start = await loudestStart(raw);
          await encode(['-ss', start.toFixed(2), '-i', raw], out);
          used.add(track.id);
          entry = {
            title: track.title_short || track.title,
            artist: track.artist?.name ?? artist.name,
            source: 'deezer',
            deezerTrackId: track.id,
            startSec: Math.round(start * 10) / 10,
          };
        } catch (err) {
          console.warn(`! ${artist.name}: preview unavailable (${err.message}); synthesizing a beat`);
        }
      }
      if (!entry) {
        try {
          await encode(synthInput(artist.id), out);
          entry = { title: 'Nibi beat', artist: artist.name, source: 'synth' };
        } catch (err) {
          failed += 1;
          console.error(`x ${artist.name}: could not produce audio (${err.message})`);
          continue;
        }
      }

      const { bytes, durationSec } = await measure(out);
      manifest.snippets[artist.id] = { file, ...entry, durationSec, bytes };
      console.log(`+ ${artist.name}: "${entry.title}" ${entry.source} ${durationSec}s ${bytes} B`);
    }
  } finally {
    await rm(work, { recursive: true, force: true });
  }

  // Stable key order keeps the committed manifest diff small.
  const ordered = {};
  for (const id of Object.keys(manifest.snippets).sort()) ordered[id] = manifest.snippets[id];
  const output = {
    note: 'Generated by app/scripts/fetch-snippets.mjs. Audio files are git-ignored; run the script to recreate them.',
    codec: `ogg/opus mono ${BITRATE}`,
    snippets: ordered,
  };
  await writeFile(manifestFile, `${JSON.stringify(output, null, 2)}\n`);

  const entries = Object.values(ordered);
  const total = entries.reduce((sum, e) => sum + e.bytes, 0);
  const synth = entries.filter((e) => e.source === 'synth').length;
  console.log(
    `\n${entries.length} snippets, ${(total / 1024).toFixed(0)} KB in total ` +
      `(${entries.length - synth} previews, ${synth} synthesized) -> ${outDir}`,
  );
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
