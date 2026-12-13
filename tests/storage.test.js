import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { migrateStorage, store, useBackend, resetBackend, exportAll, importAll, STORAGE_ERROR } from '../src/plans/storage.js';

describe('migrateStorage', () => {
  it('moves the old prefix to the new one without overwriting', () => {
    localStorage.clear();
    localStorage.setItem('visor-viviendas:planes-propios', '[1]');
    localStorage.setItem('visor-viviendas:ocultos', '["a"]');
    localStorage.setItem('floorly:ocultos', '["b"]'); // already migrated: wins
    localStorage.setItem('detail', 'low'); // a bare setting
    localStorage.setItem('ficha-open', 'on');
    expect(migrateStorage()).toBe(3);
    expect(localStorage.getItem('floorly:planes-propios')).toBe('[1]');
    expect(localStorage.getItem('floorly:ocultos')).toBe('["b"]');
    expect(localStorage.getItem('visor-viviendas:planes-propios')).toBeNull();
    expect(localStorage.getItem('visor-viviendas:ocultos')).toBeNull();
    expect(localStorage.getItem('floorly:ficha-open')).toBe('on');
    expect(localStorage.getItem('ficha-open')).toBeNull();
    expect(localStorage.getItem('floorly:detail')).toBe('low');
    expect(localStorage.getItem('detail')).toBeNull();
    expect(migrateStorage()).toBe(0);
  });
});


describe('storage layer', () => {
  beforeEach(() => { resetBackend(); localStorage.clear(); });
  afterEach(() => resetBackend());

  it('reads and writes localStorage under the same keys', () => {
    expect(store.set('floorly:x', '1')).toBe(true);
    expect(localStorage.getItem('floorly:x')).toBe('1');
    localStorage.setItem('floorly:y', '2'); // changed behind its back: still seen (other tabs)
    expect(store.get('floorly:y')).toBe('2');
    store.remove('floorly:x');
    expect(localStorage.getItem('floorly:x')).toBeNull();
  });

  it('getJSON falls back when the key is missing or unreadable', () => {
    expect(store.getJSON('floorly:none', [])).toEqual([]);
    localStorage.setItem('floorly:bad', '[1,2');
    expect(store.getJSON('floorly:bad', { a: 1 })).toEqual({ a: 1 });
    store.set('floorly:ok', JSON.stringify({ b: 2 }));
    expect(store.getJSON('floorly:ok', null)).toEqual({ b: 2 });
  });

  it('reports a write that could not be kept', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    expect(store.set('floorly:big', 'x')).toBe(false);
    spy.mockRestore();
  });

  it('lists only the app keys', () => {
    localStorage.setItem('floorly:a', '1');
    localStorage.setItem('other:b', '2');
    expect(store.keys()).toEqual(['floorly:a']);
  });

  it('backs up and restores', () => {
    store.set('floorly:ficha:p', '{"precio":1}');
    const backup = exportAll();
    expect(backup).toEqual({ 'floorly:ficha:p': '{"precio":1}' });
    localStorage.clear();
    expect(importAll({ ...backup, 'other:x': '1', 'floorly:n': 5 })).toBe(1); // foreign keys and non-strings are ignored
    expect(store.get('floorly:ficha:p')).toBe('{"precio":1}');
  });

  it('works over an asynchronous backend: loads once, reads from memory, writes through in order', async () => {
    /** @type {Record<string, string>} */
    const disk = { 'floorly:old': 'A' };
    const calls = [];
    await useBackend({
      load: async () => ({ ...disk }),
      set: async (k, v) => { await Promise.resolve(); disk[k] = v; calls.push(['set', k]); },
      remove: async (k) => { delete disk[k]; calls.push(['remove', k]); },
    });
    expect(store.get('floorly:old')).toBe('A');
    store.set('floorly:new', 'B');
    expect(store.get('floorly:new')).toBe('B'); // visible at once
    store.remove('floorly:old');
    await store.flush();
    expect(disk).toEqual({ 'floorly:new': 'B' });
    expect(calls).toEqual([['set', 'floorly:new'], ['remove', 'floorly:old']]);
    expect(store.keys()).toEqual(['floorly:new']);
  });

  it('a failing remote write fires an event instead of throwing', async () => {
    await useBackend({ load: async () => ({}), set: async () => { throw new Error('offline'); }, remove: async () => {} });
    const seen = [];
    const on = (/** @type {Event} */ e) => seen.push(/** @type {CustomEvent} */ (e).detail.message);
    globalThis.addEventListener(STORAGE_ERROR, on);
    store.set('floorly:z', '1');
    await store.flush();
    globalThis.removeEventListener(STORAGE_ERROR, on);
    expect(seen).toEqual(['offline']);
    expect(store.get('floorly:z')).toBe('1'); // kept in memory for this session
  });
});
