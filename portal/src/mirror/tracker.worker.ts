/**
 * Finds people in a camera picture, off the page's thread. It hands the picture
 * back with what it saw, so masks and heads always sit on the very same frame.
 */
import { FaceLandmarker, FilesetResolver, ImageSegmenter, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { Body, Face, Seen } from './types.ts';

const PEOPLE = 4;
const post = (m: unknown, move: Transferable[] = []): void => (self as unknown as Worker).postMessage(m, move);

let pose: PoseLandmarker;
let face: FaceLandmarker;
let segment: ImageSegmenter;
/** The segmenter answers at the size it is asked: at full size, reading the masks back takes 0.4 s. */
const MASK = 256;
const input = new OffscreenCanvas(MASK, MASK);
const inputInk = input.getContext('2d')!;
const small = new OffscreenCanvas(64, 64);
const ink = small.getContext('2d', { willReadFrequently: true })!;

async function start(base: string): Promise<void> {
  const files = await FilesetResolver.forVisionTasks(base.replace(/\/$/, ''), true);
  // The library uses up this global with every model, and a module loads only once: hand it back each time.
  const engine: unknown = ((await import(/* @vite-ignore */ files.wasmLoaderPath.toString())) as { default: unknown }).default;
  const again = (): void => void Object.assign(self, { ModuleFactory: engine });
  const at = (name: string) => ({ modelAssetPath: base + name, delegate: 'GPU' as const });
  again();
  pose = await PoseLandmarker.createFromOptions(files, {
    baseOptions: at('pose_landmarker_lite.task'),
    runningMode: 'VIDEO',
    numPoses: PEOPLE,
    minPoseDetectionConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  again();
  face = await FaceLandmarker.createFromOptions(files, {
    baseOptions: at('face_landmarker.task'),
    runningMode: 'VIDEO',
    numFaces: PEOPLE,
    outputFaceBlendshapes: true,
    outputFacialTransformationMatrixes: true,
  });
  again();
  segment = await ImageSegmenter.createFromOptions(files, {
    baseOptions: at('selfie_multiclass_256x256.tflite'),
    runningMode: 'VIDEO',
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  });
}

function facesOf(frame: ImageBitmap, t: number): Face[] {
  const r = face.detectForVideo(frame, t);
  return r.faceLandmarks.map((pts, i) => {
    const m = r.facialTransformationMatrixes[i]?.data;
    const shapes = new Map(r.faceBlendshapes[i]?.categories.map((c) => [c.categoryName, c.score]));
    const top = pts[10];
    const chin = pts[152];
    return {
      x: (top.x + chin.x) / 2,
      y: (top.y + chin.y) / 2,
      size: Math.hypot(top.x - chin.x, top.y - chin.y) / 2,
      // Column-major rotation.
      yaw: m ? Math.atan2(m[8], m[10]) : 0,
      pitch: m ? Math.asin(Math.max(-1, Math.min(1, -m[9]))) : 0,
      roll: Math.atan2(chin.x - top.x, chin.y - top.y),
      mouth: shapes.get('jawOpen') ?? 0,
      blinkL: shapes.get('eyeBlinkLeft') ?? 0,
      blinkR: shapes.get('eyeBlinkRight') ?? 0,
      smile: ((shapes.get('mouthSmileLeft') ?? 0) + (shapes.get('mouthSmileRight') ?? 0)) / 2,
    };
  });
}

function look(frame: ImageBitmap, t: number): Omit<Seen, 'frame' | 'ms'> {
  const bodies: Body[] = pose.detectForVideo(frame, t).landmarks.map((pts) => ({
    pose: Float32Array.from(pts.flatMap((p) => [p.x, p.y, p.z, p.visibility ?? 1])),
    shirtLight: 0.5,
  }));
  const faces = facesOf(frame, t);

  let mask: Uint8Array | null = null;
  let maskSize = 0;
  inputInk.drawImage(frame, 0, 0, MASK, MASK);
  const found = segment.segmentForVideo(input, t);
  const layers = found.confidenceMasks?.map((m) => m.getAsUint8Array());
  if (layers && layers.length >= 5) {
    // background, hair, body skin, face skin, clothes, others
    const [back, hair, body, skin, clothes] = layers;
    maskSize = found.confidenceMasks![0].width;
    mask = new Uint8Array(back.length * 4);
    for (let i = 0, o = 0; i < back.length; i++, o += 4) {
      mask[o] = clothes[i];
      mask[o + 1] = Math.max(body[i], skin[i]);
      mask[o + 2] = hair[i];
      mask[o + 3] = 255 - back[i];
    }
    ink.drawImage(frame, 0, 0, 64, 64);
    const px = ink.getImageData(0, 0, 64, 64).data;
    for (const b of bodies) {
      const p = (i: number) => [b.pose[i * 4] * 64, b.pose[i * 4 + 1] * 64];
      const xs = [p(11), p(12), p(23), p(24)].map((v) => v[0]);
      const ys = [p(11), p(12), p(23), p(24)].map((v) => v[1]);
      let sum = 0;
      let n = 0;
      for (let y = Math.max(0, Math.min(...ys) | 0); y < Math.min(64, Math.max(...ys)); y++) {
        for (let x = Math.max(0, Math.min(...xs) | 0); x < Math.min(64, Math.max(...xs)); x++) {
          const at = (((y + 0.5) / 64) * maskSize) | 0;
          if (clothes[at * maskSize + ((((x + 0.5) / 64) * maskSize) | 0)] < 150) continue;
          const o = (y * 64 + x) * 4;
          sum += (px[o] * 0.3 + px[o + 1] * 0.59 + px[o + 2] * 0.11) / 255;
          n++;
        }
      }
      if (n > 8) b.shirtLight = sum / n;
    }
  }
  found.close();
  return { mask, maskSize, bodies, faces };
}

self.onmessage = async ({ data }: MessageEvent<{ base: string } | { frame: ImageBitmap; t: number }>) => {
  if ('base' in data) {
    try {
      await start(data.base);
      post({ ready: true });
    } catch (err) {
      post({ error: String(err) });
    }
    return;
  }
  const began = performance.now();
  try {
    const seen = look(data.frame, data.t);
    post({ frame: data.frame, ...seen, ms: performance.now() - began }, [data.frame, ...(seen.mask ? [seen.mask.buffer] : [])]);
  } catch (err) {
    console.error('[mirror]', err);
    post({ frame: data.frame, mask: null, maskSize: 0, bodies: [], faces: [], ms: 0 }, [data.frame]);
  }
};
