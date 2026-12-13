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
export function migrateStorage(store: Storage = localStorage) {
  let moved = 0;
  try {
    for (const key of Object.keys(store)) {
      if (!key.startsWith(OLD)) continue;
      const next = PREFIX + key.slice(OLD.length);
      if (store.getItem(next) == null) { store.setItem(next, store.getItem(key)!); moved++; }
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

/** What `store` talks to. Reads are synchronous (the UI redraws from them); writes may finish later. */
interface Backend {
  get(key: string): string | null;
  /** False when the value could not be kept (storage full or blocked). */
  set(key: string, value: string): boolean;
  remove(key: string): void;
  keys(): string[];
}

/** An asynchronous place to keep things: a file, a database, a server. */
export interface AsyncBackend {
  load(): Promise<Record<string, string>>;
  set(key: string, value: string): Promise<unknown>;
  remove(key: string): Promise<unknown>;
}

const local: Backend = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); return true; } catch { return false; } }, // full or blocked
  remove(key) { try { localStorage.removeItem(key); } catch { /* blocked */ } },
  keys() { try { return Object.keys(localStorage); } catch { return []; } },
};
let backend: Backend = local;
let pending: Promise<unknown> = Promise.resolve();

export const STORAGE_ERROR = 'floorly-storage-error';

export const store = {
  get: (key: string) => backend.get(key),
  /** Parsed JSON (not validated), or `fallback` when the key is missing or holds something unreadable. */
  getJSON<T>(key: string, fallback: T): T {
    const raw = backend.get(key);
    if (raw == null) return fallback;
    try { return JSON.parse(raw); } catch { return fallback; }
  },
  /** False when the value could not be kept (storage full or blocked). */
  set: (key: string, value: string) => backend.set(key, value),
  remove: (key: string) => backend.remove(key),
  /** Every key under the app's prefix. */
  keys: () => backend.keys().filter((k) => k.startsWith(PREFIX)),
  /** Resolves when everything written so far has reached the backend (always true for localStorage). */
  flush: () => pending.then(() => undefined),
};

/**
 * Switches to an asynchronous backend: its contents are loaded once into memory, reads come from there, and every write is
 * passed on in order. A failed write fires a `floorly-storage-error` event instead of throwing.
 */
export async function useBackend(remote: AsyncBackend) {
  const cache = new Map(Object.entries(await remote.load()));
  const queue = (job: () => Promise<unknown>) => {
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
  const out: Record<string, string> = {};
  for (const key of store.keys()) out[key] = store.get(key)!;
  return out;
}

/** Restores a backup made by `exportAll` (existing keys are overwritten). Returns how many entries were written. */
export function importAll(data: Record<string, unknown>) {
  let n = 0;
  for (const [key, value] of Object.entries(data ?? {})) {
    if (!key.startsWith(PREFIX) || typeof value !== 'string') continue;
    if (store.set(key, value)) n++;
  }
  return n;
}
