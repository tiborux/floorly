// @ts-check
// The storage layer: everything the app keeps (own plans, edits to shipped plans, fichas, settings) goes through `store`, so
// where the data lives can change without touching the rest of the app. Today it is localStorage; `useBackend` swaps in an
// asynchronous one (files on a phone, a database, a server). Keys are unchanged, so nothing already saved is lost.
//
// The project used to be called "visor-viviendas": importing this module also moves anything saved under the old prefix to the
// new one, once.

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

// ---- the layer itself ----

/**
 * What `store` talks to. Reads are synchronous (the UI redraws from them); writes may finish later.
 * @typedef {{get(key: string): string | null, set(key: string, value: string): boolean, remove(key: string): void, keys(): string[]}} Backend
 */
/**
 * An asynchronous place to keep things: a file, a database, a server.
 * @typedef {{load(): Promise<Record<string, string>>, set(key: string, value: string): Promise<unknown>, remove(key: string): Promise<unknown>}} AsyncBackend
 */

/** @type {Backend} */
const local = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); return true; } catch { return false; } }, // full or blocked
  remove(key) { try { localStorage.removeItem(key); } catch { /* blocked */ } },
  keys() { try { return Object.keys(localStorage); } catch { return []; } },
};
/** @type {Backend} */
let backend = local;
/** @type {Promise<unknown>} */
let pending = Promise.resolve();

export const STORAGE_ERROR = 'floorly-storage-error';

export const store = {
  /** @param {string} key @returns {string | null} */
  get: (key) => backend.get(key),
  /** Parsed JSON, or `fallback` when the key is missing or holds something unreadable. @param {string} key @param {any} fallback @returns {any} */
  getJSON(key, fallback) {
    const raw = backend.get(key);
    if (raw == null) return fallback;
    try { return JSON.parse(raw); } catch { return fallback; }
  },
  /** False when the value could not be kept (storage full or blocked). @param {string} key @param {string} value */
  set: (key, value) => backend.set(key, value),
  /** @param {string} key */
  remove: (key) => backend.remove(key),
  /** Every key under the app's prefix. */
  keys: () => backend.keys().filter((k) => k.startsWith(PREFIX)),
  /** Resolves when everything written so far has reached the backend (always true for localStorage). */
  flush: () => pending.then(() => undefined),
};

/**
 * Switches to an asynchronous backend: its contents are loaded once into memory, reads come from there, and every write is
 * passed on in order. A failed write fires a `floorly-storage-error` event instead of throwing.
 * @param {AsyncBackend} remote
 */
export async function useBackend(remote) {
  const cache = new Map(Object.entries(await remote.load()));
  const queue = (/** @type {() => Promise<unknown>} */ job) => {
    pending = pending.then(job).catch((error) => {
      globalThis.dispatchEvent?.(new CustomEvent(STORAGE_ERROR, { detail: error }));
    });
  };
  backend = {
    get: (key) => cache.get(key) ?? null,
    set(key, value) { cache.set(key, value); queue(() => remote.set(key, value)); return true; },
    remove(key) { cache.delete(key); queue(() => remote.remove(key)); },
    keys: () => [...cache.keys()],
  };
}

/** Back to localStorage (tests, or leaving a backend). */
export function resetBackend() {
  backend = local;
  pending = Promise.resolve();
}

/** Everything the app keeps, as one object: a backup. */
export function exportAll() {
  /** @type {Record<string, string>} */
  const out = {};
  for (const key of store.keys()) out[key] = /** @type {string} */ (store.get(key));
  return out;
}

/** Restores a backup made by `exportAll` (existing keys are overwritten). Returns how many entries were written. */
export function importAll(/** @type {Record<string, unknown>} */ data) {
  let n = 0;
  for (const [key, value] of Object.entries(data ?? {})) {
    if (!key.startsWith(PREFIX) || typeof value !== 'string') continue;
    if (store.set(key, value)) n++;
  }
  return n;
}
