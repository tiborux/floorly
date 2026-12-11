// @ts-check
// Prefix of everything the app keeps in localStorage. The project used to be called "visor-viviendas": importing this module
// moves anything saved under the old prefix (own plans, edits, fichas) to the new one, once, so nothing is lost.

export const PREFIX = 'floorly:';
const OLD = 'visor-viviendas:';
const BARE = ['detail', 'ficha-open']; // settings that were stored without any prefix

/** Copies every `visor-viviendas:*` entry to `floorly:*` (unless already there) and removes the old one. Returns how many moved. */
export function migrateStorage(/** @type {Storage} */ store = localStorage) {
  let moved = 0;
  try {
    for (const key of Object.keys(store)) {
      if (!key.startsWith(OLD)) continue;
      const next = PREFIX + key.slice(OLD.length);
      if (store.getItem(next) == null) { store.setItem(next, /** @type {string} */ (store.getItem(key))); moved++; }
      store.removeItem(key);
    }
    for (const key of BARE) {
      const value = store.getItem(key);
      if (value == null) continue;
      if (store.getItem(PREFIX + key) == null) { store.setItem(PREFIX + key, value); moved++; }
      store.removeItem(key);
    }
  } catch { /* storage blocked or full: the old entries stay where they are */ }
  return moved;
}

migrateStorage();
