/**
 * Finds people in a camera picture, off the page's thread. Started four times,
 * once per job: cut-out, bodies, faces, hands. Bodies, faces and hands run on the processor:
 * on the GPU they queue behind the page's own drawing and take about twice as long.
 */
import { FaceLandmarker, FilesetResolver, HandLandmarker, ImageSegmenter, PoseLandmarker } from '@mediapipe/tasks-vision';
import { LIGHT, MASK } from './types.ts';
import type { Body, Face, Found, Job, Palm } from './types.ts';

const BODIES = 4;
const FACES = 6;
const HANDS = 4;
const post = (m: Found, move: Transferable[] = []): void => (self as unknown as Worker).postMessage(m, move);

type Look = (frame: ImageBitmap, t: number) => Promise<void>;
let look: Look;

async function start(base: string, job: Job): Promise<void> {
  const files = await FilesetResolver.forVisionTasks(base.replace(/\/$/, ''), true);
  // The library looks for this global, and a module loads only once: hand it over by hand.
  const engine: unknown = ((await import(/* @vite-ignore */ files.wasmLoaderPath.toString())) as { default: unknown }).default;
  Object.assign(self, { ModuleFactory: engine });
  const at = (name: string) => ({ modelAssetPath: base + name, delegate: job === 'mask' ? ('GPU' as const) : ('CPU' as const) });
  if (job === 'bodies') {
    const options = (model: string) => ({ baseOptions: at(model), runningMode: 'VIDEO' as const, numPoses: BODIES, minPoseDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
    // The full model holds hands and elbows better for 7 ms more a picture; without its file the lite one still finds bodies.
    const pose = await PoseLandmarker.createFromOptions(files, options('pose_landmarker_full.task')).catch((err: unknown) => {
      console.warn('[mirror] full body model missing, using the lite one:', err);
      return PoseLandmarker.createFromOptions(files, options('pose_landmarker_lite.task'));
    });
    look = async (frame, t) => {
      const bodies = pose.detectForVideo(frame, t).landmarks.map(
        (pts): Body => ({ pose: Float32Array.from(pts.flatMap((p) => [p.x, p.y, p.z, p.visibility ?? 1])), shirtLight: 0.5, late: 0 }),
      );
      post({ job, t, bodies });
    };
  } else if (job === 'hands') {
    const hand = await HandLandmarker.createFromOptions(files, {
      baseOptions: at('hand_landmarker.task'),
      runningMode: 'VIDEO',
      numHands: HANDS,
      // A raised hand on a dance floor is a blur: at the usual 0.5 most are missed. A wrong one finds no wrist near it.
      minHandDetectionConfidence: 0.35,
      minHandPresenceConfidence: 0.35,
    });
    look = async (frame, t) => {
      const hands = hand.detectForVideo(frame, t).landmarks.map((pts): Palm => {
        // The palm, not the wrist: a thing is held where the fingers close.
        const palm = [0, 5, 9, 13, 17].map((i) => pts[i]);
        const [dx, dy] = [pts[9].x - pts[0].x, pts[9].y - pts[0].y];
        return { x: palm.reduce((s, p) => s + p.x, 0) / 5, y: palm.reduce((s, p) => s + p.y, 0) / 5, size: Math.hypot(dx, dy), dx, dy };
      });
      post({ job, t, hands });
    };
  } else if (job === 'faces') {
    const face = await FaceLandmarker.createFromOptions(files, {
      baseOptions: at('face_landmarker.task'),
      runningMode: 'VIDEO',
      numFaces: FACES,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
    });
    look = async (frame, t) => post({ job, t, faces: facesOf(face, frame, t) });
  } else {
    const canvas = new OffscreenCanvas(MASK, MASK);
    const segment = await ImageSegmenter.createFromOptions(files, {
      baseOptions: at('selfie_multiclass_256x256.tflite'),
      runningMode: 'VIDEO',
      canvas,
      outputConfidenceMasks: true,
      outputCategoryMask: false,
    });
    const cut = cutter(segment, canvas.getContext('webgl2')!);
    look = async (frame, t) => {
      const { mask, light } = await cut(frame, t);
      post({ job, t, mask, light }, [mask.buffer, light.buffer]);
    };
  }
}

function facesOf(face: FaceLandmarker, frame: ImageBitmap, t: number): Face[] {
  const r = face.detectForVideo(frame, t);
  return r.faceLandmarks.map((pts, i) => {
    const m = r.facialTransformationMatrixes[i]?.data;
    const shapes = new Map(r.faceBlendshapes[i]?.categories.map((c) => [c.categoryName, c.score]));
    const top = pts[10];
    const chin = pts[152];
    const [eyeA, eyeB] = [pts[33], pts[263]];
    return {
      x: (top.x + chin.x) / 2,
      y: (top.y + chin.y) / 2,
      size: Math.hypot(top.x - chin.x, top.y - chin.y) / 2,
      eyeX: (eyeA.x + eyeB.x) / 2,
      eyeY: (eyeA.y + eyeB.y) / 2,
      eyeSpan: Math.hypot(eyeA.x - eyeB.x, eyeA.y - eyeB.y) / 2,
      // Column-major rotation, turned in the order yaw, pitch, roll.
      yaw: m ? Math.atan2(m[8], m[10]) : 0,
      pitch: m ? Math.asin(Math.max(-1, Math.min(1, -m[9]))) : 0,
      roll: m ? Math.atan2(m[1], m[5]) : Math.atan2(chin.x - top.x, chin.y - top.y),
      mouth: shapes.get('jawOpen') ?? 0,
      blinkL: shapes.get('eyeBlinkLeft') ?? 0,
      blinkR: shapes.get('eyeBlinkRight') ?? 0,
      smile: ((shapes.get('mouthSmileLeft') ?? 0) + (shapes.get('mouthSmileRight') ?? 0)) / 2,
      shirtLight: 0.5,
      late: 0,
    };
  });
}

/**
 * The segmenter itself takes a few ms; asking it for six masks one by one took 180.
 * So the masks are packed into one picture on the GPU and fetched in one go,
 * without making the GPU process (which also draws the page) stand and wait.
 */
function cutter(segment: ImageSegmenter, gl: WebGL2RenderingContext): (frame: ImageBitmap, t: number) => Promise<{ mask: Uint8Array; light: Uint8Array }> {
  const shader = (type: number, text: string): WebGLShader => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, `#version 300 es\nprecision highp float;\n${text}`);
    gl.compileShader(s);
    return s;
  };
  const program = (text: string): WebGLProgram => {
    const p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, 'out vec2 uv; void main() { uv = vec2(gl_VertexID == 1 ? 2 : 0, gl_VertexID == 2 ? 2 : 0); gl_Position = vec4(uv * 2.0 - 1.0, 0, 1); }'));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, text));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'shader');
    return p;
  };
  // background, hair, body skin, face skin, clothes, others
  const pack = program(`in vec2 uv; out vec4 o; uniform sampler2D m0, m1, m2, m3, m4;
    void main() { o = vec4(texture(m4, uv).r, max(texture(m2, uv).r, texture(m3, uv).r), texture(m1, uv).r, 1.0 - texture(m0, uv).r); }`);
  const grey = program('in vec2 uv; out vec4 o; uniform sampler2D m0; void main() { o = vec4(dot(texture(m0, uv).rgb, vec3(0.3, 0.59, 0.11))); }');
  const texture = (): WebGLTexture => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  };
  const HIGH = MASK + LIGHT;
  const BYTES = MASK * HIGH * 4;
  const picture = texture();
  const sheet = texture();
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, MASK, HIGH);
  gl.bindTexture(gl.TEXTURE_2D, null);
  const desk = gl.createFramebuffer();
  const corners = gl.createVertexArray();
  const post = gl.createBuffer();

  const draw = (p: WebGLProgram, from: WebGLTexture[], y: number, size: number): void => {
    gl.useProgram(p);
    gl.viewport(0, y, size, size);
    from.forEach((t, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(gl.getUniformLocation(p, `m${i}`), i);
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  return async (frame, t) => {
    segment.segmentForVideo(frame, t, (found) => {
      const masks = found.confidenceMasks!.slice(0, 5).map((m) => m.getAsWebGLTexture());
      const flip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL) as boolean;
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, picture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, frame);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flip);
      gl.bindFramebuffer(gl.FRAMEBUFFER, desk);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sheet, 0);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(corners);
      draw(pack, masks, 0, MASK);
      draw(grey, [picture], MASK, LIGHT);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, post);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, BYTES, gl.STREAM_READ);
      gl.readPixels(0, 0, MASK, HIGH, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      gl.bindVertexArray(null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.activeTexture(gl.TEXTURE0);
    });
    const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)!;
    gl.flush();
    const began = performance.now();
    while (gl.clientWaitSync(done, 0, 0) === gl.TIMEOUT_EXPIRED && performance.now() - began < 2000) await new Promise((r) => setTimeout(r, 1));
    gl.deleteSync(done);
    const all = new Uint8Array(BYTES);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, post);
    gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, all);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    const light = new Uint8Array(LIGHT * LIGHT);
    for (let y = 0; y < LIGHT; y++) for (let x = 0; x < LIGHT; x++) light[y * LIGHT + x] = all[((MASK + y) * MASK + x) * 4];
    return { mask: all.slice(0, MASK * MASK * 4), light };
  };
}

let job: Job;
self.onmessage = async ({ data }: MessageEvent<{ base: string; job: Job } | { frame: ImageBitmap; t: number }>) => {
  if ('base' in data) {
    job = data.job;
    try {
      await start(data.base, job);
      post({ job, ready: true });
    } catch (err) {
      post({ job, error: String(err) });
    }
    return;
  }
  const { frame, t } = data;
  try {
    await look(frame, t);
  } catch (err) {
    console.error('[mirror]', job, err);
    if (job === 'mask') post({ job, t, mask: null, light: new Uint8Array(0) });
    else post(job === 'bodies' ? { job, t, bodies: [] } : job === 'hands' ? { job, t, hands: [] } : { job, t, faces: [] });
  }
  frame.close();
};
