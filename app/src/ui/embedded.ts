import { createContext } from 'react';

/**
 * True inside a tab container of the shell. A `Screen` rendered there lays
 * itself out inline (no slide-in, no back button, clears the floating chrome)
 * instead of as a full-screen overlay.
 */
export const EmbeddedContext = createContext(false);
