/** `npm run dev`: vite with hot reload on 5174, the relay on 5180. */
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { RELAY_PORT } from '../../shared/v2.ts';
import { createRelay, portalPaths } from './relay.ts';

const root = fileURLToPath(new URL('..', import.meta.url));
const relay = await createRelay({ port: RELAY_PORT, ...portalPaths(root) });
const vite = await createServer({ root });
await vite.listen();
vite.printUrls();
console.log(`  Relay on ${RELAY_PORT}`);

process.on('SIGINT', () => void Promise.all([relay.close(), vite.close()]).then(() => process.exit(0)));
