import { describe, it, expect, beforeEach } from 'vitest';
import { listVersions, saveVersion, deleteVersion } from '../src/plans/versions';
import type { FurnitureEntry } from '../src/types';

const sofa: FurnitureEntry = { type: 'catalog', item: 'kallax-77x147', x: 100, y: 200, rot: 90 };

describe('saved furnishing versions', () => {
  beforeEach(() => localStorage.clear());

  it('starts empty and keeps versions per plan', () => {
    expect(listVersions('a')).toEqual([]);
    saveVersion('a', 'Salón abierto', [sofa]);
    expect(listVersions('a')).toHaveLength(1);
    expect(listVersions('b')).toEqual([]);
  });

  it('stores a copy, so later edits of the plan do not change a saved version', () => {
    const live = [structuredClone(sofa)];
    saveVersion('a', 'x', live);
    (live[0] as { x: number }).x = 999;
    expect((listVersions('a')[0].furniture[0] as { x: number }).x).toBe(100);
  });

  it('names a blank version "Versión N" and lists the newest first', async () => {
    saveVersion('a', '  ', []);
    await new Promise((r) => setTimeout(r, 5));
    saveVersion('a', 'Segunda', []);
    expect(listVersions('a').map((v) => v.name)).toEqual(['Segunda', 'Versión 1']);
  });

  it('deletes one version and removes the key when none are left', () => {
    const v = saveVersion('a', 'x', []);
    saveVersion('a', 'y', []);
    deleteVersion('a', v.id);
    expect(listVersions('a').map((q) => q.name)).toEqual(['y']);
    deleteVersion('a', listVersions('a')[0].id);
    expect(localStorage.getItem('floorly:versiones:a')).toBeNull();
  });

  it('survives corrupt data', () => {
    localStorage.setItem('floorly:versiones:a', '{not json');
    expect(listVersions('a')).toEqual([]);
    localStorage.setItem('floorly:versiones:a', '{"a":1}');
    expect(listVersions('a')).toEqual([]);
  });
});
