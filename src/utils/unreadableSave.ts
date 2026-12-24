import type { StorageLike } from '../core/SaveManager';

const SUFFIX = '.unreadable';

/** Where the text of a record goes when the game cannot read it. */
export const unreadableKey = (key: string): string => key + SUFFIX;

/**
 * The next save overwrites text that the game cannot read. Keep a copy first,
 * so that somebody can still repair it. Call this before the default is used.
 */
export function keepUnreadable(storage: Pick<StorageLike, 'getItem' | 'setItem'>, key: string, raw: string): void {
  const copy = unreadableKey(key);
  try {
    if (storage.getItem(copy) === raw) return;
    storage.setItem(copy, raw);
    console.warn(`Could not read "${key}". The game starts a new record and keeps the old text under "${copy}".`);
  } catch { /* There is no room for a copy. The next save reports that. */ }
}
