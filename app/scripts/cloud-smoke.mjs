#!/usr/bin/env node
/**
 * Nibi — cloud smoke test. Checks that the services in `.env.local` (repo root)
 * are reachable and set up, without touching any real user data.
 *
 *   cd app && node scripts/cloud-smoke.mjs            (or: --env path/to/file)
 *
 *  - Supabase: REST reachable, every table and RPC from supabase/schema.sql
 *    exists, the "media" storage bucket is readable with the anon key.
 *  - MQTT: connect over WebSocket, subscribe, publish a 16-byte location
 *    packet, receive the same bytes back (round-trip time shown).
 *  - LiveKit: the server answers, and the API key + secret are accepted.
 *
 * Exit code 0 when every required check passes, 1 otherwise.
 */
import { createHmac, randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import mqtt from 'mqtt';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, '..', '..');
const TIMEOUT_MS = 10_000;
const DEFAULT_MQTT_URL = 'wss://broker.emqx.io:8084/mqtt';

// ───────────────────────────── env ─────────────────────────────

function loadEnv() {
  const env = {};
  // `--env <file>` checks another file (e.g. a teammate's) instead of the repo root's.
  const flag = process.argv.indexOf('--env');
  const files = (flag > 0 && process.argv[flag + 1]
    ? [resolve(process.argv[flag + 1])]
    : ['.env', '.env.local'].map((f) => resolve(repoRoot, f))
  ).filter(existsSync);
  for (const file of files) {
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
      if (!m) continue;
      let value = m[2].trim();
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (value !== '') env[m[1]] = value;
    }
  }
  return { env, files };
}

// ──────────────────────────── report ───────────────────────────

const results = [];

/** status: 'PASS' | 'FAIL' | 'SKIP' | 'WARN' */
function record(area, check, status, detail = '') {
  results.push({ area, check, status, detail });
}

async function attempt(area, check, fn, { optional = false } = {}) {
  const started = Date.now();
  try {
    const detail = await fn();
    record(area, check, 'PASS', detail ?? `${Date.now() - started} ms`);
    return true;
  } catch (err) {
    record(area, check, optional ? 'WARN' : 'FAIL', err instanceof Error ? err.message : String(err));
    return false;
  }
}

function printTable() {
  const head = ['Area', 'Check', 'Result', 'Detail'];
  const rows = results.map((r) => [r.area, r.check, r.status, r.detail]);
  const widths = head.map((h, i) => Math.min(70, Math.max(h.length, ...rows.map((r) => String(r[i]).length))));
  const fmt = (cols) => cols.map((c, i) => String(c).slice(0, widths[i]).padEnd(widths[i])).join('  ');
  console.log('');
  console.log(fmt(head));
  console.log(widths.map((w) => '-'.repeat(w)).join('  '));
  for (const row of rows) console.log(fmt(row));
  console.log('');
}

async function fetchWithTimeout(url, init = {}) {
  return fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
}

async function expectOk(res, what) {
  if (res.ok) return;
  let text = '';
  try {
    text = (await res.text()).slice(0, 160);
  } catch {
    // ignore
  }
  throw new Error(`${what}: HTTP ${res.status} ${text}`);
}

// ─────────────────────────── supabase ──────────────────────────

const TABLES = ['profiles', 'tickets', 'friendships', 'conversations', 'conversation_members', 'messages', 'locations'];
const RPCS = [
  ['nibi_friends', { p_user: 'NIBI-ZZZZ' }],
  ['nibi_conversations', { p_user: 'NIBI-ZZZZ', p_conv: null }],
  ['nibi_match_contacts', { p_hashes: ['0'] }],
];

async function checkSupabase(env) {
  const url = env.VITE_SUPABASE_URL?.replace(/\/+$/, '');
  const key = env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) {
    record('Supabase', 'keys in .env.local', 'FAIL', 'VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY missing');
    return;
  }
  const headers = { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' };

  const reachable = await attempt('Supabase', 'REST reachable', async () => {
    const started = Date.now();
    const res = await fetchWithTimeout(`${url}/rest/v1/`, { headers });
    // PostgREST answers its root with the OpenAPI doc; 401 means a wrong key.
    if (res.status === 401 || res.status === 403) throw new Error(`HTTP ${res.status}: the anon key is wrong`);
    if (res.status >= 500) throw new Error(`HTTP ${res.status}`);
    return `${Date.now() - started} ms`;
  });
  if (!reachable) return;

  for (const table of TABLES) {
    await attempt('Supabase', `table ${table}`, async () => {
      const res = await fetchWithTimeout(`${url}/rest/v1/${table}?select=*&limit=0`, { headers });
      if (res.status === 404) throw new Error('missing: run supabase/schema.sql');
      await expectOk(res, table);
    });
  }
  for (const [fn, args] of RPCS) {
    await attempt('Supabase', `rpc ${fn}`, async () => {
      const res = await fetchWithTimeout(`${url}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(args),
      });
      if (res.status === 404) throw new Error('missing: run supabase/schema.sql');
      await expectOk(res, fn);
    });
  }
  await attempt('Supabase', 'storage bucket media', async () => {
    const res = await fetchWithTimeout(`${url}/storage/v1/object/list/media`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ prefix: '', limit: 1 }),
    });
    if (res.status === 400 || res.status === 404) throw new Error('bucket "media" missing: run supabase/schema.sql');
    await expectOk(res, 'storage');
  });
}

// ───────────────────────────── mqtt ────────────────────────────

/** Same layout as shared/wire.ts encodeLocation. */
function samplePacket() {
  const buf = Buffer.alloc(16);
  buf.writeInt32BE(Math.round(44.0001 * 1e7), 0);
  buf.writeInt32BE(Math.round(28.6402 * 1e7), 4);
  buf.writeUInt32BE(Math.floor(Date.now() / 1000), 8);
  buf.writeUInt8(5, 12);
  buf.writeUInt8(0, 13);
  buf.writeUInt8(0, 14);
  buf.writeUInt8(0, 15);
  return buf;
}

function cleanNs(ns) {
  const cleaned = (ns ?? '').trim().replace(/[^A-Za-z0-9_-]/g, '_');
  return cleaned === '' ? 'nibi-dev' : cleaned;
}

async function checkMqtt(env) {
  const url = env.VITE_MQTT_URL || DEFAULT_MQTT_URL;
  const ns = cleanNs(env.VITE_NIBI_NS);
  if (!env.VITE_NIBI_NS || /change-me/.test(env.VITE_NIBI_NS)) {
    record('MQTT', 'namespace', 'WARN', `VITE_NIBI_NS is "${env.VITE_NIBI_NS ?? ''}": pick your own value`);
  } else {
    record('MQTT', 'namespace', 'PASS', ns);
  }

  const topic = `nibi/${ns}/smoke/${randomBytes(4).toString('hex')}`;
  const packet = samplePacket();
  let client;
  try {
    const connected = await attempt('MQTT', `connect ${url}`, () =>
      new Promise((resolveConnect, reject) => {
        const started = Date.now();
        client = mqtt.connect(url, {
          clientId: `nibi-smoke-${randomBytes(4).toString('hex')}`,
          clean: true,
          keepalive: 45,
          connectTimeout: TIMEOUT_MS,
          reconnectPeriod: 0,
          protocolVersion: 4,
          username: env.VITE_MQTT_USERNAME,
          password: env.VITE_MQTT_PASSWORD,
        });
        client.once('connect', () => resolveConnect(`${Date.now() - started} ms`));
        client.once('error', (err) => reject(err));
        client.once('close', () => reject(new Error('connection closed by the broker')));
      }),
    );
    if (!connected) return;

    await attempt('MQTT', '16-byte publish → subscribe', () =>
      new Promise((resolveTrip, reject) => {
        const timer = setTimeout(() => reject(new Error('no echo within 10 s')), TIMEOUT_MS);
        let sentAt = 0;
        client.on('message', (t, payload) => {
          if (t !== topic) return;
          clearTimeout(timer);
          if (payload.length !== 16 || !payload.equals(packet)) {
            reject(new Error(`got ${payload.length} bytes that do not match`));
          } else {
            resolveTrip(`${Date.now() - sentAt} ms round trip`);
          }
        });
        client.subscribe(topic, { qos: 0 }, (err) => {
          if (err) {
            clearTimeout(timer);
            reject(err);
            return;
          }
          sentAt = Date.now();
          client.publish(topic, packet, { qos: 0, retain: false });
        });
      }),
    );
  } finally {
    client?.end(true);
  }
}

// ──────────────────────────── livekit ──────────────────────────

function b64url(input) {
  return Buffer.from(input).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function adminToken(key, secret) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify({ iss: key, sub: 'nibi-smoke', nbf: now - 10, exp: now + 120, video: { roomList: true } }));
  const sig = createHmac('sha256', secret).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
}

async function checkLiveKit(env) {
  const url = env.VITE_LIVEKIT_URL;
  if (!url) {
    record('LiveKit', 'keys in .env.local', 'SKIP', 'not configured: calls and live video stay off');
    return;
  }
  const http = url.replace(/^ws(s?):\/\//, 'http$1://').replace(/\/+$/, '');
  const reachable = await attempt('LiveKit', `reachable ${http}`, async () => {
    const started = Date.now();
    const res = await fetchWithTimeout(http);
    if (res.status >= 500) throw new Error(`HTTP ${res.status}`);
    return `${Date.now() - started} ms`;
  });
  if (!reachable) return;

  if (!env.VITE_LIVEKIT_API_KEY || !env.VITE_LIVEKIT_API_SECRET) {
    record('LiveKit', 'API key + secret', 'FAIL', 'VITE_LIVEKIT_API_KEY / VITE_LIVEKIT_API_SECRET missing');
    return;
  }
  await attempt('LiveKit', 'API key + secret accepted', async () => {
    const res = await fetchWithTimeout(`${http}/twirp/livekit.RoomService/ListRooms`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminToken(env.VITE_LIVEKIT_API_KEY, env.VITE_LIVEKIT_API_SECRET)}`,
        'Content-Type': 'application/json',
      },
      body: '{}',
    });
    if (res.status === 401) throw new Error('HTTP 401: key or secret is wrong');
    await expectOk(res, 'ListRooms');
    const data = await res.json().catch(() => ({}));
    return `${(data.rooms ?? []).length} active room(s)`;
  });
}

// ───────────────────────────── main ────────────────────────────

const { env, files } = loadEnv();
if (files.length === 0) {
  console.error(`No .env.local found in ${repoRoot}. Copy .env.example to .env.local and fill it in.`);
  process.exit(1);
}
console.log(`Nibi cloud smoke test — reading ${files.join(', ')}`);

await checkSupabase(env);
await checkMqtt(env);
await checkLiveKit(env);
printTable();

const failed = results.filter((r) => r.status === 'FAIL');
if (failed.length > 0) {
  console.log(`${failed.length} check(s) FAILED. Fix those rows (see docs/CLOUD-SETUP.md), or empty the Supabase keys to demo on the mock backend.`);
  process.exit(1);
}
console.log('All required checks passed. Start the app and sign in on two phones.');
process.exit(0);
