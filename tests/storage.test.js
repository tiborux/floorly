import { describe, it, expect } from 'vitest';
import { migrateStorage } from '../src/plans/storage.js';

describe('migrateStorage', () => {
  it('moves the old prefix to the new one without overwriting', () => {
    localStorage.clear();
    localStorage.setItem('visor-viviendas:planes-propios', '[1]');
    localStorage.setItem('visor-viviendas:ocultos', '["a"]');
    localStorage.setItem('floorly:ocultos', '["b"]'); // already migrated: wins
    localStorage.setItem('detail', 'low'); // not ours to touch
    expect(migrateStorage()).toBe(1);
    expect(localStorage.getItem('floorly:planes-propios')).toBe('[1]');
    expect(localStorage.getItem('floorly:ocultos')).toBe('["b"]');
    expect(localStorage.getItem('visor-viviendas:planes-propios')).toBeNull();
    expect(localStorage.getItem('visor-viviendas:ocultos')).toBeNull();
    expect(localStorage.getItem('detail')).toBe('low');
    expect(migrateStorage()).toBe(0);
  });
});
