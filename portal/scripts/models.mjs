/**
 * Puts the body tracking models and their engine in public/mp, and the recordings in public/film:
 * two of people for the mirror, one for each film portal. Then the portal needs no internet. Not in git: 70 MB. */
import { copyFile, mkdir, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const out = new URL('../public/mp/', import.meta.url);
const wasm = new URL('../node_modules/@mediapipe/tasks-vision/wasm/', import.meta.url);
const models = 'https://storage.googleapis.com/mediapipe-models/';

await mkdir(out, { recursive: true });
const missing = (name) => stat(new URL(name, out)).then((s) => s.size < 1000, () => true);

for (const name of ['vision_wasm_module_internal.js', 'vision_wasm_module_internal.wasm']) {
  await copyFile(fileURLToPath(new URL(name, wasm)), fileURLToPath(new URL(name, out)));
}
for (const path of [
  'image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite',
  'pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task',
  'pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task',
  'face_landmarker/face_landmarker/float16/latest/face_landmarker.task',
  'hand_landmarker/hand_landmarker/float16/latest/hand_landmarker.task',
]) {
  const name = path.split('/').at(-1);
  if (!(await missing(name))) continue;
  try {
    const res = await fetch(models + path);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await writeFile(new URL(name, out), Buffer.from(await res.arrayBuffer()));
    console.log(`[portal] ${name}`);
  } catch (err) {
    // Everything but the mirror works without them; the mirror itself has a stand-in for two of them.
    const instead = { 'pose_landmarker_full.task': 'the mirror uses the lite body model', 'hand_landmarker.task': 'the mirror guesses hands from the body' }[name] ?? 'the mirror stays off';
    console.warn(`[portal] ${name} not downloaded, ${instead}:`, err.message);
  }
}

// Mixkit Stock Video Free License: free to use in a project, not to hand out as files, so not in git either.
const films = new URL('../public/film/', import.meta.url);
await mkdir(films, { recursive: true });
for (const [name, id] of [
  ['petrecere.mp4', 4640],
  ['neon.mp4', 1228],
  // mixkit.co/free-stock-video/night-movement-of-a-main-avenue-of-a-big-city-41161
  ['boulevard.mp4', 41161],
  // mixkit.co/free-stock-video/stage-of-an-electronic-music-festival-4188
  ['festival.mp4', 4188],
]) {
  if ((await stat(new URL(name, films)).catch(() => null))?.size > 1000) continue;
  try {
    const res = await fetch(`https://assets.mixkit.co/videos/${id}/${id}-720.mp4`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await writeFile(new URL(name, films), Buffer.from(await res.arrayBuffer()));
  } catch (err) {
    console.warn(`[portal] film ${name} not downloaded:`, err.message);
  }
}
