import { beforeAll, describe, expect, it } from 'vitest';
import * as T from 'three';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { initMaterialsHeadless } from '../src/engine/materials';
import { buildScene } from '../src/engine/loader';
import { obs, furniture } from '../src/engine/ctx';
import { isExterior } from '../src/engine/edit';
import { CATALOG, CATEGORIES, catalogItem, offFloor, footprint, placementIssue, snapToWalls, newPiece, sightLimit } from '../src/furniture/index';
import type { Placed, RawPlan } from '../src/types';

beforeAll(() => initMaterialsHeadless());

const real = JSON.parse(readFileSync(resolve(process.cwd(), 'src/plans/puerto-tarna-11-real/plan.json'), 'utf8'));
const withPiece = (piece: Placed) => ({ ...structuredClone(real), furniture: [piece] });

describe('catalog data', () => {
  it('has unique ids, sensible sizes and a known kind', () => {
    expect(new Set(CATALOG.map((i) => i.id)).size).toBe(CATALOG.length);
    for (const i of CATALOG) {
      expect(i.w).toBeGreaterThan(20);
      expect(i.d).toBeGreaterThan(3);
      expect(i.h).toBeGreaterThan(0);
      expect(['shelf', 'cabinet', 'counter', 'appliance', 'toilet', 'tub', 'bed', 'sofa', 'table', 'desk', 'chair', 'rug', 'plant', 'lamp', 'mirror', 'pouf']).toContain(i.kind);
    }
  });
});

describe('catalog coverage', () => {
  it('every piece is in a listed category and every category has pieces', () => {
    const cats = CATEGORIES.map(([id]) => id);
    for (const i of CATALOG) expect(cats, i.id).toContain(i.cat);
    for (const c of cats) expect(CATALOG.some((i) => i.cat === c), c).toBe(true);
  });

  it('can furnish a whole flat: kitchen, bathroom, beds, living and storage', () => {
    const kinds = new Set(CATALOG.map((i) => i.kind));
    for (const k of ['counter', 'appliance', 'toilet', 'tub', 'bed', 'sofa', 'table', 'chair', 'desk', 'cabinet', 'shelf', 'rug', 'plant', 'lamp']) expect(kinds.has(k), k).toBe(true);
  });
});

describe('the shipped real flat comes furnished', () => {
  const inPoly = (poly: number[][], x: number, y: number) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const pieces: Placed[] = real.furniture;
  const roomOf = (p: Placed) => real.rooms.find((r: { polygon: number[][] }) => inPoly(r.polygon, p.x, p.y))?.name as string | undefined;

  it('every piece is a known catalog piece that respects the placement rules', () => {
    expect(pieces.length).toBeGreaterThan(50);
    const placed: Placed[] = [];
    for (const p of pieces) {
      const def = catalogItem(p.item)!;
      expect(def, p.item).toBeTruthy();
      expect(placementIssue({ ...real, furniture: placed }, footprint(p, def, real.unitCm), -1, offFloor(def)), `${p.item} at ${p.x},${p.y}`).toBeNull();
      placed.push(p);
    }
  });

  it('puts something in every room, and the laundry machine in the Galería', () => {
    const by = new Map<string, string[]>();
    for (const p of pieces) by.set(roomOf(p) ?? '?', [...(by.get(roomOf(p) ?? '?') ?? []), p.item]);
    expect(by.has('?')).toBe(false); // nothing outside a room
    for (const r of real.rooms) expect(by.get(r.name)?.length, r.name).toBeGreaterThan(0);
    expect(by.get('Galería')).toContain('lavadora-blanca');
    expect(by.get('Dormitorio 1')!.some((i) => i.startsWith('cama-'))).toBe(true);
    expect(by.get('Dormitorio 2')!.some((i) => i.startsWith('escritorio-'))).toBe(true);
    expect(by.get('Dormitorio 3')!.some((i) => i.startsWith('escritorio-'))).toBe(true);
  });
});

describe('placed pieces', () => {
  for (const def of CATALOG) {
    it(`${def.id} builds inside its footprint at every rotation`, () => {
      for (const rot of [0, 90, 180, 270]) {
        const piece: Placed = { type: 'catalog', item: def.id, x: 300, y: 300, rot };
        buildScene({ raw: withPiece(piece), module: null });
        const [x, y, w, d] = footprint(piece, def, real.unitCm);
        const S = real.unitCm / 100, box = new T.Box3().setFromObject(furniture);
        expect(box.isEmpty()).toBe(false);
        // the meshes must stay within the footprint (small tolerance for rounded edges) and reach its full size
        expect(box.min.x).toBeGreaterThan(x * S - 0.011);
        expect(box.max.x).toBeLessThan((x + w) * S + 0.011);
        expect(box.min.z).toBeGreaterThan(y * S - 0.011);
        expect(box.max.z).toBeLessThan((y + d) * S + 0.011);
        if (def.kind !== 'chair') expect(box.max.x - box.min.x).toBeGreaterThan(w * S * 0.95);
        expect(box.max.y).toBeLessThan(def.h / 100 + 0.02);
        expect(obs.length > 0 || offFloor(def)).toBe(true);
      }
    });
  }

  it('an unknown piece is skipped instead of breaking the plan', () => {
    expect(() => buildScene({ raw: withPiece({ type: 'catalog', item: 'nope', x: 1, y: 1 }), module: null })).not.toThrow();
  });
});

describe('placement rules', () => {
  const plan: RawPlan & { unitCm: number } = structuredClone(real);
  const sofa = catalogItem('kivik-3')!;

  it('rejects a piece outside the outline', () => {
    const xs = plan.outline.map((p) => p[0]);
    expect(placementIssue(plan, footprint({ x: Math.max(...xs) + 200, y: 300 }, sofa, plan.unitCm))).toBe('outside');
  });

  it('rejects a piece that crosses a wall and one on top of another', () => {
    const wall = plan.walls.find((w, i) => !isExterior(plan, i) && Math.abs(w.from[0] - w.to[0]) < 1e-6 && Math.abs(w.to[1] - w.from[1]) > 100)!;
    const mid = [wall.from[0], (wall.from[1] + wall.to[1]) / 2];
    expect(placementIssue(plan, footprint({ x: mid[0], y: mid[1] }, sofa, plan.unitCm))).toBe('wall');
    const other: RawPlan = { ...plan, furniture: [{ type: 'catalog', item: 'kivik-3', x: 300, y: 300 }] };
    expect(placementIssue(other, footprint({ x: 305, y: 300 }, sofa, plan.unitCm))).not.toBeNull();
    expect(placementIssue(other, footprint({ x: 305, y: 300 }, sofa, plan.unitCm), 0)).not.toBe('overlap');
  });

  it('snaps an edge flush against a wall face', () => {
    const wall = plan.walls.find((w) => Math.abs(w.from[0] - w.to[0]) < 1e-6 && Math.abs(w.to[1] - w.from[1]) > 150)!;
    const size = [90 / plan.unitCm, 55 / plan.unitCm];
    const face = wall.from[0] + wall.thickness / 2;
    const y = (wall.from[1] + wall.to[1]) / 2;
    const out = snapToWalls(plan, { x: face + size[0] / 2 + 2 / plan.unitCm, y }, size);
    expect(out.x).toBeCloseTo(face + size[0] / 2, 5);
  });

  it('puts a new piece on a free spot near the middle', () => {
    const p = newPiece(plan, sofa);
    expect(p.type).toBe('catalog');
    expect(p.item).toBe('kivik-3');
    expect(placementIssue(plan, footprint(p, sofa, plan.unitCm))).toBeNull(); // it lands on a free spot
  });
});

describe('line of sight', () => {
  const plan: Pick<RawPlan, 'unitCm' | 'walls'> = { unitCm: 1, walls: [
    { from: [0, 100], to: [400, 100], thickness: 10, openings: [{ type: 'door', at: 150, width: 80 }, { type: 'window', at: 300, width: 60 }] },
  ] };
  it('is stopped by a wall', () => {
    expect(sightLimit(plan, [20, 50], [20, 200])).toBeCloseTo(50 / 150, 5);
  });
  it('goes through doorways and windows', () => {
    expect(sightLimit(plan, [180, 50], [180, 200])).toBe(1);
    expect(sightLimit(plan, [330, 50], [330, 200])).toBe(1);
  });
  it('is not stopped on the same side', () => {
    expect(sightLimit(plan, [20, 50], [300, 60])).toBe(1);
  });
  it('is stopped by a closed door leaf', () => {
    const closed: Pick<RawPlan, 'unitCm' | 'walls'> = { unitCm: 1, walls: [{ from: [0, 100], to: [400, 100], thickness: 10, openings: [{ type: 'door', at: 150, width: 80, leaf: true }] }] };
    expect(sightLimit(closed, [180, 50], [180, 200])).toBeLessThan(1);
  });
});
