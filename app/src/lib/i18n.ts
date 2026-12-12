import { useSession } from '@/state/session';

export type Lang = 'en' | 'ro';

/** A feature's `strings.ts` exports one of these. `ro` must have the same shape as `en`. */
export interface Dict<T> {
  en: T;
  ro: T;
}

/** `const t = useStrings(strings)` — re-renders when the language changes. */
export function useStrings<T>(dict: Dict<T>): T {
  const lang = useSession((s) => s.lang);
  return dict[lang] ?? dict.en;
}

/** For code outside React (store actions, notifications). */
export function getStrings<T>(dict: Dict<T>): T {
  return dict[useSession.getState().lang] ?? dict.en;
}

export function useLang(): Lang {
  return useSession((s) => s.lang);
}

export function getLang(): Lang {
  return useSession.getState().lang;
}
