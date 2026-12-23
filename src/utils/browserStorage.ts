/**
 * localStorage that never throws on a read and never forgets a write.
 *
 * With site data blocked, even reading `window.localStorage` throws. With
 * storage full, `setItem` throws. In both cases the value is kept in memory,
 * so the game starts and stays consistent until the tab closes. `setItem`
 * still throws when nothing reached the disk, so callers can warn the player.
 *
 * All three save stores go through here, so they agree on what was written.
 */
export interface BrowserStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Stands in for the real storage object when there is none. */
const NO_STORAGE = {};

/** Writes the real storage refused, per storage object. */
const unsaved = new WeakMap<object, Map<string, string>>();

function realStorage(): Storage | null {
  try {
    const ls = globalThis.localStorage;
    // Bare Node can expose a stub without methods.
    return ls && typeof ls.getItem === 'function' && typeof ls.setItem === 'function' ? ls : null;
  } catch {
    return null;
  }
}

function unsavedFor(storage: Storage | null): Map<string, string> {
  const owner = storage ?? NO_STORAGE;
  let map = unsaved.get(owner);
  if (!map) {
    map = new Map();
    unsaved.set(owner, map);
  }
  return map;
}

export const browserStorage: BrowserStorage = {
  getItem(key) {
    const storage = realStorage();
    const kept = unsavedFor(storage).get(key);
    if (kept !== undefined) return kept;
    try {
      return storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  },

  setItem(key, value) {
    const storage = realStorage();
    unsavedFor(storage).set(key, value);
    if (!storage) throw new Error('localStorage is not available');
    storage.setItem(key, value);
    unsavedFor(storage).delete(key);
  },

  removeItem(key) {
    const storage = realStorage();
    unsavedFor(storage).delete(key);
    try {
      storage?.removeItem(key);
    } catch {
      /* Nothing on disk that can be read back either. */
    }
  },
};
