import type { NibiEnv } from '@shared/contracts';
import { rtcConfigured as hasRtcKeys } from '@shared/rtc';

const raw = (import.meta.env ?? {}) as Record<string, string | boolean | undefined>;

function read(key: keyof NibiEnv): string | undefined {
  const value = raw[key];
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

/** Typed view of the repo-root `.env.local`. Empty strings count as missing. */
export const env: NibiEnv = {
  VITE_SUPABASE_URL: read('VITE_SUPABASE_URL'),
  VITE_SUPABASE_ANON_KEY: read('VITE_SUPABASE_ANON_KEY'),
  VITE_LIVEKIT_URL: read('VITE_LIVEKIT_URL'),
  VITE_LIVEKIT_API_KEY: read('VITE_LIVEKIT_API_KEY'),
  VITE_LIVEKIT_API_SECRET: read('VITE_LIVEKIT_API_SECRET'),
  VITE_MQTT_URL: read('VITE_MQTT_URL'),
  VITE_MQTT_USERNAME: read('VITE_MQTT_USERNAME'),
  VITE_MQTT_PASSWORD: read('VITE_MQTT_PASSWORD'),
  VITE_NIBI_NS: read('VITE_NIBI_NS'),
};

/** True when the Supabase project is configured, i.e. the cloud backend can run. */
export const cloudConfigured = Boolean(env.VITE_SUPABASE_URL && env.VITE_SUPABASE_ANON_KEY);

/** True when LiveKit keys are present (live video, calls, the Portal). */
export const rtcConfigured = hasRtcKeys(env);
