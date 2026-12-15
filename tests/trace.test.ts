import { describe, it, expect } from 'vitest';
import { traceImage } from '../src/engine/trace';

/** A synthetic drawing: 8 m wide house, 18 px walls, one partition with a door gap, a window gap in the top wall. */
function drawing() {
  const W = 700, H = 500, gray = new Uint8Array(W * H).fill(255);
  const rect = (x0: number, y0: number, x1: number, y1: number) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) gray[y * W + x] = 0; };
  rect(50, 50, 650, 68); // top wall (with a window gap)
  rect(50, 432, 650, 450);
  rect(50, 50, 68, 450);
  rect(632, 50, 650, 450);
  rect(350, 68, 368, 432); // partition
  for (let x = 200; x < 320; x++) { gray[50 * W + x] = 255; for (let y = 50; y < 68; y++) gray[y * W + x] = 255; for (const y of [55, 59, 63]) gray[y * W + x] = 0; } // window: gap with glass lines
  for (let y = 250; y < 330; y++) for (let x = 350; x < 368; x++) gray[y * W + x] = 255; // door gap
  return { gray, width: W, height: H };
}

describe('traceImage', () => {
  it('rebuilds walls, openings and rooms from a drawing', () => {
    const plan = traceImage(drawing(), { widthM: 6, title: 'Prueba' });
    expect(plan.outline.length).toBe(4);
    const xs = plan.outline.map((p) => p[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(500); // 6 m minus one wall thickness
    expect(plan.rooms.length).toBe(2);
    const kinds = plan.walls.flatMap((w) => (w.openings ?? []).map((o) => o.type)).sort();
    expect(kinds).toEqual(['door', 'window']);
  });

  it('takes the scale from a measured distance when given', () => {
    // the drawing spans 600 px (50..650): 8 cm per px means 48 m... use 1 cm per px so the outer width is ~6 m
    const plan = traceImage(drawing(), { cmPerPx: 1 });
    const xs = plan.outline.map((p) => p[0]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(560);
    expect(Math.max(...xs) - Math.min(...xs)).toBeLessThan(600);
    expect(() => traceImage(drawing(), {})).toThrow(/escala/);
  });

  it('names the rooms after the text printed inside them and takes the listed area', () => {
    const words = [
      { text: 'Salon', x0: 100, y0: 200, x1: 160, y1: 214 }, // left room, one letter misread
      { text: '16,3', x0: 100, y0: 220, x1: 130, y1: 234 },
      { text: 'm²', x0: 134, y0: 220, x1: 150, y1: 234 },
      { text: 'Dormitorlo', x0: 450, y0: 200, x1: 540, y1: 214 }, // right room
      { text: '4.06', x0: 450, y0: 220, x1: 480, y1: 234 }, // a dimension, not an area
      { text: 'm', x0: 484, y0: 220, x1: 494, y1: 234 },
    ];
    const plan = traceImage(drawing(), { widthM: 6, words });
    const byName = Object.fromEntries(plan.rooms.map((r) => [r.name, r]));
    expect(Object.keys(byName).sort()).toEqual(['Dormitorio', 'Salón']);
    expect(byName['Salón'].area).toBe(16.3);
    expect(byName['Dormitorio'].area).toBeUndefined();
  });

  it('starts the walk at the room named like an entrance', () => {
    const words = [{ text: 'Salon', x0: 100, y0: 200, x1: 160, y1: 214 }, { text: 'Recibidor', x0: 450, y0: 200, x1: 540, y1: 214 }];
    const plan = traceImage(drawing(), { widthM: 6, words });
    const entrance = plan.rooms.find((r) => r.name === 'Recibidor');
    expect(plan.startRoom).toBe(entrance!.id);
    expect(plan.startRoom).not.toBe(plan.rooms.find((r) => r.name === 'Salón')!.id);
  });

  it('refuses a picture that turns into hundreds of rooms (it would not be a floor plan, and the lights would break the renderer)', () => {
    const W = 700, H = 500, gray = new Uint8Array(W * H).fill(255);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x % 30 < 10 || y % 30 < 10) gray[y * W + x] = 0; // a thick grid: ~350 cells
    expect(() => traceImage({ gray, width: W, height: H }, { widthM: 8 })).toThrow(/demasiado detalle/);
  });

  it('fails clearly on an empty picture', () => {
    expect(() => traceImage({ gray: new Uint8Array(100 * 100).fill(255), width: 100, height: 100 }, { widthM: 5 })).toThrow(/muros/);
  });
});
