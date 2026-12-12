/**
 * The live video models behind the realistic mirror, all on one fal.ai account.
 * Lucy edits what it is told to and leaves the rest alone. Eden repaints the whole
 * picture; it runs on other machines, so it stands in when Lucy does not answer.
 * The key stays with the relay (POST /fal).
 */
import { createFalClient } from '@fal-ai/client';
import { lucyRealtime } from '@fal-ai/client/realtime/lucy';
import { wma } from '@fal-ai/client/realtime/wma';

export type Engine = 'lucy' | 'eden';

/** Dollars a second, fal.ai, 12 December 2026. */
export const PRICE: Record<Engine, number> = { lucy: 0.02, eden: 0.0035 };

const LUCY = 'decart/lucy-2-6/realtime';
const EDEN = 'vast/eden-live-5b-video';

export interface Ask {
  prompt: string;
  /** A garment or a product to copy, as a data URI. Only Lucy looks at it. */
  image: string | null;
}

export interface Model {
  /** `fresh`: another look, not the same one with a hand up. */
  say(ask: Ask, fresh: boolean): void;
  close(): void;
}

export interface Ears {
  picture: (stream: MediaStream) => void;
  /** Once: it did not start, or it broke off. */
  gone: (why: unknown) => void;
}

/** What the relay says about the key, before anything is opened. */
export async function keyReady(): Promise<boolean> {
  const { status } = await fetch('/fal', { method: 'POST' }).catch(() => {
    throw new Unreached('the relay is gone');
  });
  if (status === 412) return false;
  // 400: it has a key and only misses what to call.
  if (status !== 400) throw new Unreached(`the relay refused (HTTP ${status}): open the portal at http://localhost:5180, not from dev or by address`);
  return true;
}

export function openModel(engine: Engine, localStream: MediaStream, first: Ask, ears: Ears): Model {
  let refused = '';
  let unreached = false;
  const call: typeof fetch = async (url, init) => {
    const res = await fetch(url, init);
    const target = new Headers(init?.headers).get('x-fal-target-url') ?? '';
    if (/\/(session|tokens\/realtime)$/.test(target)) {
      if (res.status === 401 || res.status === 403) refused = await res.clone().text();
      unreached = res.status === 502;
    }
    return res;
  };
  const fal = createFalClient({ proxyUrl: `${location.origin}/fal`, fetch: call });
  let over = false;
  const gone = (why: unknown): void => {
    if (over) return;
    over = true;
    ears.gone(refused ? new Refused(refused) : unreached ? new Unreached(String(why)) : why);
  };
  const common = {
    localStream,
    onMedia: (stream: MediaStream) => !over && ears.picture(stream),
    onError: gone,
    onState: (state: string) => state === 'closed' && gone('closed'),
  };

  if (engine === 'lucy') {
    const words = (a: Ask) => ({ prompt: a.prompt, reference_image_url: a.image, enable_prompt_expansion: true });
    const s = fal.realtime.open(lucyRealtime({ endpoints: [LUCY] }), {
      ...common,
      endpointId: LUCY,
      input: words(first),
      tokenProvider: async () => {
        const res = await call('/fal', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-fal-target-url': 'https://rest.fal.ai/tokens/realtime' },
          // `app`, whatever the docs say (allowed_apps): the server answers 422 without it.
          body: JSON.stringify({ app: LUCY, duration: 120 }),
        });
        if (!res.ok) throw new Error(`no pass for the model: HTTP ${res.status}`);
        return ((await res.json()) as { token: string }).token;
      },
    });
    return {
      say: (a) => s.send(words(a)),
      close: () => {
        over = true;
        void s.close();
      },
    };
  }

  const s = fal.realtime.open(wma(EDEN), {
    ...common,
    receive: ['video'],
    negotiationTimeoutMs: 45_000,
    onData: (raw) => {
      const msg = JSON.parse(raw) as { type: string; error?: string; retryable?: boolean | null };
      if (msg.type !== 'error') return;
      console.warn('[eden]', msg.error);
      if (!msg.retryable) {
        gone(msg.error);
        void s.close();
      }
    },
  });
  s.send({ type: 'configure', prompt: first.prompt, enable_prompt_expansion: true });
  return {
    say: (a, fresh) => s.send({ type: fresh ? 'reset' : 'prompt', prompt: a.prompt }),
    close: () => {
      over = true;
      void s.close();
    },
  };
}

/** The account said no: a wrong key, no credit left, or no access to this model. */
export class Refused extends Error {
  get noCredit(): boolean {
    return /balance/i.test(this.message);
  }
}

/** The internet or the relay is down. Says nothing about the model, and nothing was paid. */
export class Unreached extends Error {}

/** The models want at least 512 px, and the line is slow: a small JPEG, inside the message. */
export async function asReference(photo: Blob): Promise<string> {
  const bitmap = await createImageBitmap(photo);
  const k = 768 / Math.max(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 768;
  const ink = canvas.getContext('2d')!;
  ink.fillStyle = '#fff';
  ink.fillRect(0, 0, 768, 768);
  const [w, h] = [bitmap.width * k, bitmap.height * k];
  ink.drawImage(bitmap, (768 - w) / 2, (768 - h) / 2, w, h);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.85);
}
