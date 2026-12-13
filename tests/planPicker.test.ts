import { describe, it, expect } from 'vitest';
import type { RawPlan } from '../src/types';
import { describePlan, thumbnail } from '../src/app/ui/planPicker';

const json = { rooms: [{}, {}, {}], areas: { usable: 61.16 }, outline: [[0, 0], [100, 0], [100, 50], [0, 50]], walls: [{ from: [0, 0], to: [100, 0], thickness: 5 }] } as unknown as Partial<RawPlan>; // only the fields these tests read

describe('describePlan', () => {
  it('prefers the agency data of the ficha', () => {
    const d = describePlan(json, { precio: 320000, construida: 114.3, habitaciones: 3, banos: 1, ascensor: 'Sí', garaje: 'Incluido' });
    expect(d.price).toBe('320.000 €');
    expect(d.chips).toEqual(['114,3 m²', '2.800 €/m²', '3 dorm. · 1 baño', 'Ascensor', 'Garaje']);
  });
  it('falls back to what the plan knows when there is no ficha', () => {
    expect(describePlan(json, {})).toEqual({ price: null, chips: ['61,2 m² útiles', '3 estancias'] });
  });
  it('does not call an optional garage or a missing lift a plus', () => {
    expect(describePlan(json, { ascensor: 'No', garaje: 'Opcional' }).chips).toEqual(['61,2 m² útiles', '3 estancias']);
  });
});

describe('thumbnail', () => {
  it('draws the footprint and every wall inside a viewBox that fits the plan', () => {
    const svg = thumbnail(json);
    expect(svg.querySelectorAll('line').length).toBe(1);
    expect(svg.querySelector('polygon')).not.toBeNull();
    const [x, y, w, h] = svg.getAttribute('viewBox')!.split(' ').map(Number);
    expect(x).toBeLessThan(0);
    expect(y).toBeLessThan(0);
    expect(w).toBeGreaterThan(100);
    expect(h).toBeGreaterThan(50);
  });
  it('survives a plan without an outline', () => {
    expect(thumbnail({}).querySelectorAll('*').length).toBe(0);
  });
});
