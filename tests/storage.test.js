import { describe, it, expect } from 'vitest';
import { migrateStorage } from '../src/plans/storage.js';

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
