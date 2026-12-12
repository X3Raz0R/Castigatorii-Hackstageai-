import { NibiError } from '@shared/contracts';
import type { NibiErrorCode } from '@shared/contracts';

/** A sign-in call that hangs on a dead link is the same thing to the user as being offline. */
export const CALL_TIMEOUT_MS = 12_000;

export function withTimeout<T>(promise: Promise<T>, ms: number = CALL_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new NibiError('offline', 'timed out')), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

/** Turns anything a backend call can throw into one of the codes the UI has words for. */
export function errorCode(err: unknown): NibiErrorCode {
  if (err instanceof NibiError) return err.code;
  // Duck-typed too: a second copy of the class (HMR, another bundle chunk) fails instanceof.
  const code = (err as { code?: unknown } | null)?.code;
  if (typeof code === 'string' && ['ticket_invalid', 'ticket_used', 'user_not_found', 'offline', 'not_configured'].includes(code)) {
    return code as NibiErrorCode;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
  if (err instanceof TypeError && /fetch|network/i.test(err.message)) return 'offline';
  return 'unknown';
}
