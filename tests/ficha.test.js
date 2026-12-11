import { describe, it, expect, beforeEach } from 'vitest';
import { compareRows, derived, loadFicha, saveFicha, summaryLine, deleteFicha } from '../src/plans/ficha.js';

beforeEach(() => localStorage.clear());

describe('ficha storage', () => {
  it('round-trips a ficha per plan and drops empty values', () => {
    saveFicha('a', { precio: 300000, gas: 'Gas natural', fachada: '', ibi: NaN });
    expect(loadFicha('a')).toEqual({ precio: 300000, gas: 'Gas natural' });
    expect(loadFicha('b')).toEqual({});
    deleteFicha('a');
    expect(loadFicha('a')).toEqual({});
  });
  it('tolerates corrupt data', () => {
    localStorage.setItem('floorly:ficha:x', '[1,2');
    expect(loadFicha('x')).toEqual({});
  });
});

describe('derived values', () => {
  it('computes price per m² (built area first) and the monthly cost', () => {
    expect(derived({ precio: 300000, util: 80, construida: 100 }).perM2).toBe(3000);
    expect(derived({ precio: 300000, util: 75 }).perM2).toBe(4000);
    expect(derived({ precio: 300000 }).perM2).toBeNull();
    expect(derived({ comunidad: 60, ibi: 600 }).monthly).toBe(110);
    expect(derived({}).monthly).toBeNull();
    expect(summaryLine({ precio: 300000, construida: 100 })).toContain('3.000 €/m²');
  });
});

describe('compareRows', () => {
  const a = { precio: 300000, construida: 100, ascensor: 'Sí', certificado: 'D', gas: 'Gas natural', ibi: 400 };
  const b = { precio: 250000, construida: 80, ascensor: 'No', certificado: 'B', gas: 'Gas natural' };
  const rows = compareRows([a, b]);
  const row = (/** @type {string} */ label) => rows.find((r) => r.label === label);

  it('marks the best value of every comparable row', () => {
    expect(row('Precio')?.best).toEqual([1]);
    expect(row('Superficie construida')?.best).toEqual([0]);
    expect(row('Ascensor')?.best).toEqual([0]);
    expect(row('Certificado energético')?.best).toEqual([1]);
    expect(row('Precio por m² (construida)')?.best).toEqual([0]); // 3.000 vs 3.125 €/m²
  });
  it('gives no winner to equal values or to a single value', () => {
    expect(row('Gas')?.best).toEqual([]);
    expect(row('IBI')?.best).toEqual([]); // only one dwelling has it
    expect(row('IBI')?.cells).toEqual(['400 €/año', '']);
  });
  it('only ranks the price per m² of dwellings measured on the same surface', () => {
    const mixed = compareRows([{ precio: 300000, construida: 100 }, { precio: 250000, util: 70 }]);
    const row = mixed.find((r) => r.label.startsWith('Precio por m²'));
    expect(row?.label).toContain('superficies distintas');
    expect(row?.best).toEqual([]);
    expect(row?.cells).toEqual(['3.000 €/m²', '3.571 €/m²']);
    const useful = compareRows([{ precio: 300000, util: 80 }, { precio: 250000, util: 70, construida: 90 }]);
    expect(useful.find((r) => r.label.startsWith('Precio por m²'))?.label).toBe('Precio por m² (útil)');
  });
  it('skips rows nobody filled in', () => {
    expect(row('Trastero')).toBeUndefined();
  });
});
