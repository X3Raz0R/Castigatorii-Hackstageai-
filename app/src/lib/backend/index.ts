/**
 * The one Backend the app talks to.
 *
 * Cloud (Supabase + MQTT + LiveKit) when `.env.local` has Supabase keys,
 * otherwise the mock. Either way the demo crowd can be layered on top.
 */
import type { Backend, NibiEnv } from '@shared/contracts';
import { cloudConfigured, env } from '@/lib/env';
import { createMockBackend } from './mock';
import type { MockBackend } from './mock';
import { withDemoCrowd } from './sim';

interface CloudModule {
  createCloudBackend: (env: NibiEnv) => Backend;
}

// A glob instead of a literal import: resolves to nothing (rather than a build
// error) while the cloud agent's module does not exist yet.
const cloudLoaders = import.meta.glob<CloudModule>(['./cloud.ts', './cloud/index.ts']);

async function pick(): Promise<{ base: Backend; mock: MockBackend | null }> {
  if (cloudConfigured) {
    const load = cloudLoaders['./cloud/index.ts'] ?? cloudLoaders['./cloud.ts'];
    try {
      if (!load) throw new Error('lib/backend/cloud is not in this build');
      const mod = await load();
      return { base: mod.createCloudBackend(env), mock: null };
    } catch (err) {
      console.warn('[nibi] cloud backend unavailable, falling back to the mock backend', err);
    }
  }
  const mock = createMockBackend({ env });
  return { base: mock, mock };
}

const picked = await pick();

/** The mock backend when it is the one in use (debug link switch, usage reset); else null. */
export const mockBackend: MockBackend | null = picked.mock;

export const backend: Backend = withDemoCrowd(picked.base);

export { configureSim, isBotId, simActive, simBots, startSim, stopSim } from './sim';
export type { MockBackend } from './mock';
