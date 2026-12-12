/**
 * LiveKit access tokens, minted in the client with WebCrypto (no dependencies,
 * so this file resolves from both `app/` and `portal/`).
 *
 * DEMO SHORTCUT: this signs with the API secret bundled into the app, which is
 * only acceptable for the hackathon build. In production the same grant is
 * issued by `supabase/functions/livekit-token` and the secret never leaves the
 * server. Callers go through `Backend.rtcToken`, so swapping is one function.
 *
 * Needs a secure context (https or localhost) for `crypto.subtle`.
 */
import { NibiError } from './contracts';
import type { NibiEnv, RtcGrant } from './contracts';

export interface RtcTokenRequest {
  room: string;
  /** Use the helpers in `identities` from contracts.ts. */
  identity: string;
  /** Display name shown to other participants. */
  name?: string;
  canPublish: boolean;
  /** Seconds the token stays valid. */
  ttlSec?: number;
}

export function rtcConfigured(env: NibiEnv): boolean {
  return Boolean(env.VITE_LIVEKIT_URL && env.VITE_LIVEKIT_API_KEY && env.VITE_LIVEKIT_API_SECRET);
}

/** Room names are namespaced so two teams on one LiveKit project don't collide. */
export function scopedRoom(env: NibiEnv, room: string): string {
  return env.VITE_NIBI_NS ? `${env.VITE_NIBI_NS}-${room}` : room;
}

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function encodeJson(value: unknown): string {
  return base64url(new TextEncoder().encode(JSON.stringify(value)));
}

export async function mintRtcToken(env: NibiEnv, req: RtcTokenRequest): Promise<RtcGrant> {
  if (!rtcConfigured(env)) {
    throw new NibiError('not_configured', 'LiveKit keys are missing from .env.local');
  }
  const room = scopedRoom(env, req.room);
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: 'HS256', typ: 'JWT' };
  const claims = {
    iss: env.VITE_LIVEKIT_API_KEY,
    sub: req.identity,
    name: req.name ?? req.identity,
    nbf: now - 10,
    exp: now + (req.ttlSec ?? 6 * 60 * 60),
    video: {
      room,
      roomJoin: true,
      canSubscribe: true,
      canPublish: req.canPublish,
      canPublishData: req.canPublish,
    },
  };
  const signingInput = `${encodeJson(header)}.${encodeJson(claims)}`;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(env.VITE_LIVEKIT_API_SECRET),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(signingInput));
  const token = `${signingInput}.${base64url(new Uint8Array(signature))}`;
  return { url: env.VITE_LIVEKIT_URL as string, token, room };
}
