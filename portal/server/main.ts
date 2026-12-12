/** `npm run demo`: the relay plus the built portal page, one process. */
import { fileURLToPath } from 'node:url';
import { RELAY_PORT } from '../../shared/v2.ts';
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

const port = Number(process.env.PORT) || RELAY_PORT;
const root = fileURLToPath(new URL('..', import.meta.url));

let relay: Relay;
try {
  relay = await createRelay({ port, ...portalPaths(root) });
} catch (err) {
  if ((err as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw err;
  console.error(`Port ${port} is taken: the portal is probably running already. Open http://localhost:${port}`);
  process.exit(1);
}

const lan = lanAddresses();
console.log(`\n  Portal page   http://localhost:${port}`);
if (lan.length) console.log(`  Phones use    ${lan.map((a) => `http://${a}:${port}`).join('  or  ')}`);
else console.log('  No Wi-Fi address found. Join a network or set RELAY_HOST=<ip>.');
console.log('  Keys          1 throw, 2 moment, 3 golf, 4 mirror, W world, X remove, F fullscreen, H help\n');

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => void relay.close().then(() => process.exit(0)));
}
