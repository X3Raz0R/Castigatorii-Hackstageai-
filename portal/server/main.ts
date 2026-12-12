/** `npm run demo`: one relay for all the portals, each at its own port, plus the built portal page. */
import { fileURLToPath } from 'node:url';
import { PORTALS } from '../../shared/v2.ts';
import { lanAddresses } from './lan.ts';
import { createRelay, portalPaths } from './relay.ts';
import type { Relay } from './relay.ts';

// The demo must outlive any single bad request.
process.on('uncaughtException', (err) => console.error('[relay] uncaught', err));
process.on('unhandledRejection', (err) => console.error('[relay] unhandled', err));

try {
  process.loadEnvFile(fileURLToPath(new URL('../../.env.local', import.meta.url)));
} catch {
  // no keys on this laptop: the realistic mirror stays off
}

// PORT=n, for tests: n, n+1, ... instead of the ports in the table.
const own = Number(process.env.PORT);
const [first, ...rest] = PORTALS.map((p, i) => ({ ...p, port: own ? own + i : p.port }));
const { port } = first;
const root = fileURLToPath(new URL('..', import.meta.url));

let relay: Relay;
try {
  relay = await createRelay({ port, gateId: first.gateId, also: rest, ...portalPaths(root) });
} catch (err) {
  if ((err as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw err;
  console.error(`Port ${port} is taken: the portal is probably running already. Open http://localhost:${port}`);
  process.exit(1);
}

const lan = lanAddresses();
console.log();
for (const p of PORTALS) {
  const at = relay.gates.get(p.gateId);
  console.log(`  ${p.name.padEnd(14)}http://localhost:${at ?? `${port}/?gate=${p.gateId}`}`);
}
if (lan.length) console.log(`  Phones use    ${lan.map((a) => `http://${a}:${port}`).join('  or  ')}  and the ports above`);
else console.log('  No Wi-Fi address found. Join a network or set RELAY_HOST=<ip>.');
console.log('  Keys          Tokyo: 1 throw, 2 moment, 3 golf, 4 mirror, W world. Everywhere: X remove, F fullscreen, M phone, H help\n');

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => void relay.close().then(() => process.exit(0)));
}
