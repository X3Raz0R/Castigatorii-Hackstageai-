/** `npm run demo`: the relay, which also serves the built portal page, on one port. */
import { fileURLToPath } from 'node:url';
import { RELAY_PORT } from '../../shared/v2.ts';
import { lanAddresses } from './lan.ts';
import { createRelay, portalPaths } from './relay.ts';
import type { Relay } from './relay.ts';

// The demo must outlive any single bad request.
process.on('uncaughtException', (err) => console.error('[relay] uncaught', err));
process.on('unhandledRejection', (err) => console.error('[relay] unhandled', err));

// PORT=n, for tests.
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
console.log();
console.log(`  Portal        http://localhost:${relay.port}`);
if (lan.length) console.log(`  Phones use    ${lan.map((a) => `http://${a}:${relay.port}`).join('  or  ')}`);
else console.log('  No Wi-Fi address found. Join a network or set RELAY_HOST=<ip>.');
console.log('  Keys          1 Zidul de poze, 3 Golf, 4 Oglinda, 5 Oglinda cu AI (film), B brand, U demo photos, X remove, F fullscreen, M phone, H help');
console.log('                "Vezi live" on a phone puts that portal on the screen.\n');

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => void relay.close().then(() => process.exit(0)));
}
