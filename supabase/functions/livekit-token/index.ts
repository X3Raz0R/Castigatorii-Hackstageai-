/**
 * Nibi — LiveKit token function (Supabase Edge Function, Deno).
 *
 * PRODUCTION PATH, NOT USED BY THE DEMO BUILD. The hackathon app signs tokens
 * in the client (shared/rtc.ts) with a bundled secret. This function issues the
 * same grant on the server so the secret never ships in the app.
 *
 * Deploy:
 *   supabase functions deploy livekit-token --no-verify-jwt
 *   supabase secrets set LIVEKIT_URL=wss://<project>.livekit.cloud \
 *     LIVEKIT_API_KEY=<key> LIVEKIT_API_SECRET=<secret> NIBI_NS=<same as VITE_NIBI_NS> \
 *     PORTAL_SECRET=<random string shared with the Portal kiosk only>
 *
 * Call:
 *   POST https://<project>.supabase.co/functions/v1/livekit-token
 *   { "room": "call-NIBI-AAAA_NIBI-BBBB", "userId": "NIBI-AAAA", "name": "Ana", "canPublish": true }
 *   → { "url": "...", "token": "...", "room": "<ns>-call-..." }   (an RtcGrant)
 *
 * To switch the app over, make `rtcToken` in app/src/lib/backend/cloud/index.ts
 * call `sb.functions.invoke('livekit-token', { body })` instead of mintRtcToken.
 *
 * Rules enforced here (the client-side shortcut enforces none of them):
 *  - a user may join a call room only if their own id is part of its name;
 *  - users may publish only in their own call rooms and in the custom gate's
 *    portal room (phones call the Portal there; the kiosk moderates what it shows);
 *  - the kiosk and stage cameras need PORTAL_SECRET (only those devices have it);
 *  - every other portal and stage room is watch-only for users.
 * Still missing before real users: tie `userId` to a Supabase Auth session
 * (verify the caller's JWT and look the profile up by auth uid).
 */

interface TokenRequest {
  room?: unknown;
  userId?: unknown;
  name?: unknown;
  canPublish?: unknown;
  /** For kiosk / stage-cam identities. */
  role?: unknown;
  identity?: unknown;
  secret?: unknown;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const USER_ID = /^NIBI-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}$/;
const ROOM = /^(call|portal|stage)-[A-Za-z0-9_-]{1,120}$/;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

const encodeJson = (value: unknown): string => base64url(new TextEncoder().encode(JSON.stringify(value)));

/** Same claims as shared/rtc.ts mintRtcToken. */
async function sign(
  key: string,
  secret: string,
  room: string,
  identity: string,
  name: string,
  canPublish: boolean,
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    iss: key,
    sub: identity,
    name,
    nbf: now - 10,
    exp: now + 6 * 60 * 60,
    video: { room, roomJoin: true, canSubscribe: true, canPublish, canPublishData: canPublish },
  };
  const input = `${encodeJson({ alg: 'HS256', typ: 'JWT' })}.${encodeJson(claims)}`;
  const hmac = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', hmac, new TextEncoder().encode(input));
  return `${input}.${base64url(new Uint8Array(signature))}`;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'method_not_allowed' });

  const url = Deno.env.get('LIVEKIT_URL');
  const key = Deno.env.get('LIVEKIT_API_KEY');
  const secret = Deno.env.get('LIVEKIT_API_SECRET');
  if (!url || !key || !secret) return json(500, { error: 'not_configured' });
  const ns = Deno.env.get('NIBI_NS') ?? '';
  const portalSecret = Deno.env.get('PORTAL_SECRET') ?? '';

  let body: TokenRequest;
  try {
    body = (await req.json()) as TokenRequest;
  } catch {
    return json(400, { error: 'bad_json' });
  }

  const room = typeof body.room === 'string' ? body.room : '';
  if (!ROOM.test(room)) return json(400, { error: 'bad_room' });
  const wantsPublish = body.canPublish === true;
  const trusted = portalSecret !== '' && body.secret === portalSecret;

  let identity: string;
  let name: string;
  let canPublish = wantsPublish;

  if (body.role === 'portal' || body.role === 'stageCam') {
    if (!trusted) return json(403, { error: 'forbidden' });
    // The caller passes identities.portal(gateId) / identities.stageCam(stageId, povId)
    // from shared/contracts.ts; ids contain dashes, so they cannot be parsed back out of the room.
    const prefix = body.role === 'portal' ? 'portal:' : 'stagecam:';
    const given = typeof body.identity === 'string' ? body.identity : '';
    if (!given.startsWith(prefix) || given.length > 160) return json(400, { error: 'bad_identity' });
    identity = given;
    name = body.role === 'portal' ? 'Portal' : 'Stage cam';
  } else {
    const userId = typeof body.userId === 'string' ? body.userId : '';
    if (!USER_ID.test(userId)) return json(400, { error: 'bad_user' });
    identity = `user:${userId}`;
    name = typeof body.name === 'string' && body.name.trim() !== '' ? body.name.trim().slice(0, 60) : userId;
    if (room.startsWith('call-') && !room.slice('call-'.length).split('_').includes(userId)) {
      return json(403, { error: 'not_your_call' });
    }
    // rooms.portal(CUSTOM_GATE_ID) from shared/contracts.ts is the one portal phones may talk into.
    if (!room.startsWith('call-') && room !== 'portal-gate-custom') canPublish = false;
  }

  const scoped = ns ? `${ns}-${room}` : room;
  const token = await sign(key, secret, scoped, identity, name, canPublish);
  return json(200, { url, token, room: scoped });
});
