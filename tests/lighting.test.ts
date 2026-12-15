import { describe, it, expect } from 'vitest';
import { autoLighting, MAX_AUTO_LAMPS, MAX_AUTO_WINDOWS } from '../src/engine/lighting';
import type { Plan } from '../src/types';

describe('automatic lighting', () => {
  it('never creates more lights than the renderer can take, however many rooms and windows a plan has', () => {
    const rooms = Array.from({ length: 300 }, (_, i) => ({ id: i, name: `Estancia ${i}`, polygon: [[i, 0], [i + 10 + (i % 7), 0], [i + 10 + (i % 7), 10], [i, 10]] }));
    const segments = Array.from({ length: 80 }, (_, i) => ({ type: 'window', x: i * 10, y: 0, X: i * 10 + 8, Y: 0 }));
    const plan = { rooms, segments, outline: [[-5, -50], [5000, -50], [5000, 500], [-5, 500]] } as unknown as Plan;
    const { lamps, windows } = autoLighting(plan);
    expect(lamps.length).toBe(MAX_AUTO_LAMPS);
    expect(windows.length).toBe(MAX_AUTO_WINDOWS);
  });

  it('keeps a lamp in every room of an ordinary flat', () => {
    const rooms = Array.from({ length: 11 }, (_, i) => ({ id: i, name: `R${i}`, polygon: [[i * 100, 0], [i * 100 + 90, 0], [i * 100 + 90, 90], [i * 100, 90]] }));
    expect(autoLighting({ rooms, segments: [], outline: [] } as unknown as Plan).lamps.length).toBe(11);
  });
});
