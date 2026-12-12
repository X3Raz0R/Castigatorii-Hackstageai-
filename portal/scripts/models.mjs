/** Puts the body tracking models and their engine in public/mp, so the portal needs no internet. Not in git: 40 MB. */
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
  'face_landmarker/face_landmarker/float16/latest/face_landmarker.task',
]) {
  const name = path.split('/').at(-1);
  if (!(await missing(name))) continue;
  try {
    const res = await fetch(models + path);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await writeFile(new URL(name, out), Buffer.from(await res.arrayBuffer()));
    console.log(`[portal] ${name}`);
  } catch (err) {
    // Everything but the mirror works without them.
    console.warn(`[portal] ${name} not downloaded, the mirror stays off:`, err.message);
  }
}
