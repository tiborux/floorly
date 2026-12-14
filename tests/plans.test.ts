import { beforeAll, describe, expect, it } from 'vitest';
import { initMaterialsHeadless } from '../src/engine/materials';
import { buildScene } from '../src/engine/loader';
import { plans, loadPlan } from '../src/plans/index';
import { fingerprint } from './helpers';
import type { PlanDraft } from '../src/types/draft';

beforeAll(() => initMaterialsHeadless());

describe('plans build to a stable scene', () => {
  for (const { id } of plans) {
    it(id, async () => {
      buildScene(await loadPlan(id));
      expect(fingerprint()).toMatchSnapshot();
    });
  }

  // Numbers measured on the original single-file viewer (v27.7) before the migration to data-driven plans.
  it('puerto-tarna-11 still matches the original viewer', async () => {
    buildScene(await loadPlan('puerto-tarna-11'));
    const fp = fingerprint();
    expect(fp.meshes).toBe(2335);
    expect(fp.walls).toBe(48);
    expect(fp.obs).toBe(57);
    expect(fp.collisionHash).toBe(3271004225);
  });

  it('rebuilding a plan after another one gives the same result (no leaked state)', async () => {
    buildScene(await loadPlan('puerto-tarna-11'));
    const first = fingerprint();
    buildScene(await loadPlan('puerto-tarna-11-real'));
    buildScene(await loadPlan('puerto-tarna-11'));
    expect(fingerprint()).toEqual(first);
  });
});

describe('static optimisation', () => {
  it('merges meshes without changing what is drawn', async () => {
    const { optimizeStatic } = await import('../src/engine/optimize');
    buildScene(await loadPlan('puerto-tarna-11'));
    const before = fingerprint();
    const stats = optimizeStatic();
    const after = fingerprint();
    expect(after.triangles).toBe(before.triangles);
    expect(after.bounds).toEqual(before.bounds);
    expect(after.meshes).toBeLessThan(before.meshes / 3);
    expect(stats.detail.length).toBeGreaterThan(0);
    console.log(`meshes ${before.meshes} -> ${after.meshes} (detail chunks: ${stats.detail.length})`);
  });
});

describe('detail levels', () => {
  it('"low" detail uses far fewer triangles but the same layout', async () => {
    buildScene(await loadPlan('puerto-tarna-11'), { detail: 'high' });
    const high = fingerprint();
    buildScene(await loadPlan('puerto-tarna-11'), { detail: 'low' });
    const low = fingerprint();
    expect(low.triangles).toBeLessThan(high.triangles / 2); // (rounded edges are already cheap at high detail, so the gap is smaller than it was)
    expect(low.collisionHash).toBe(high.collisionHash);
    expect(low.bounds).toEqual(high.bounds);
  });
});

describe('furniture catalog', () => {
  it('every furniture type in the schema can be built from JSON', async () => {
    const schema = (await import('../src/plans/plan.schema.json', { with: { type: 'json' } })).default;
    const types = schema.definitions.furniture.properties.type.enum;
    const raw = {
      schemaVersion: 1, id: 'all-types', unitCm: 1,
      outline: [[0, 0], [500, 0], [500, 500], [0, 500]],
      walls: [{ from: [0, 0], to: [500, 0], thickness: 10 }],
      rooms: [{ id: 0, name: 'x', spawn: { x: 250, y: 250, yaw: 0 } }],
      furniture: types.map((type, i) => ({ type, x: 30 + (i % 4) * 110, y: 30 + Math.floor(i / 4) * 110, w: 60, d: 60, h: 0.8, r: 20 })),
    };
    buildScene({ raw, module: null });
    expect(fingerprint().meshes).toBeGreaterThan(types.length);
  });
});


describe('plan edits', () => {
  const spawn = { x: 0, y: 0, yaw: 0 };
  const base = {
    outline: [[0, 0], [400, 0], [400, 300], [0, 300]],
    walls: [
      { from: [0, 0], to: [400, 0], thickness: 10 },
      { from: [400, 0], to: [400, 300], thickness: 10 },
      { from: [400, 300], to: [0, 300], thickness: 10 },
      { from: [0, 300], to: [0, 0], thickness: 10 },
      { from: [200, 0], to: [200, 300], thickness: 10, openings: [{ type: 'door', at: 100, width: 80 }] },
    ],
    rooms: [
      { id: 0, name: 'a', area: 5, polygon: [[0, 0], [200, 0], [200, 300], [0, 300]], spawn },
      { id: 1, name: 'b', area: 5, polygon: [[200, 0], [400, 0], [400, 300], [200, 300]], spawn },
    ],
  } satisfies PlanDraft;

  it('moving a partition keeps its ends attached to the outer walls and updates the room polygons', async () => {
    const { moveWall } = await import('../src/engine/edit');
    const out = moveWall(base, 4, 50); // the left normal of a downward wall points to -x
    expect(out.walls[4].from).toEqual([150, 0]);
    expect(out.walls[4].to).toEqual([150, 300]);
    expect(out.walls[0].to).toEqual([400, 0]); // the top wall is untouched: the partition meets it on its interior
    expect(out.rooms[0].polygon[1]).toEqual([150, 0]);
    expect(out.rooms[1].polygon[0]).toEqual([150, 0]);
    expect(out.rooms[0].area).toBeUndefined();
    expect(base.walls[4].from).toEqual([200, 0]); // the input is never mutated
  });

  it('stretches a wall that ends on the moved one and keeps its openings in place', async () => {
    const { moveWall } = await import('../src/engine/edit');
    const plan = structuredClone(base);
    plan.walls.push({ from: [200, 150], to: [400, 150], thickness: 10, openings: [{ type: 'door', at: 120, width: 60 }] });
    const out = moveWall(plan, 4, 40); // partition goes to x = 160
    expect(out.walls[5].from).toEqual([160, 150]);
    expect(out.walls[5].to).toEqual([400, 150]);
    expect(out.walls[5].openings![0].at).toBe(160); // still starts at x = 320
  });

  it('deleting a wall removes it and its openings', async () => {
    const { deleteWall } = await import('../src/engine/edit');
    expect(deleteWall(base, 4).walls).toHaveLength(4);
  });
});

describe('adding walls', () => {
  const plan: PlanDraft = { walls: [{ from: [0, 0], to: [400, 0], thickness: 10 }, { from: [400, 0], to: [400, 300], thickness: 10 }] };
  it('snaps to existing corners, wall lines and a grid, locking the axis while drawing', async () => {
    const { snapPoint, addWall } = await import('../src/engine/edit');
    expect(snapPoint(plan, [397, 4], { grid: 5, reach: 12 })).toEqual([400, 0]); // corner
    expect(snapPoint(plan, [203, 6], { grid: 5, reach: 12 })).toEqual([205, 0]); // on the wall line, on the grid
    expect(snapPoint(plan, [120, 163], { grid: 5, reach: 12 })).toEqual([120, 165]); // free space: grid
    expect(snapPoint(plan, [210, 160], { grid: 5, reach: 12, from: [100, 150] })).toEqual([210, 150]); // axis lock
    expect(snapPoint(plan, [210, 160], { grid: 5, reach: 12, from: [100, 150], free: true })).toEqual([210, 160]);
    const out = addWall(plan, [200, 0], [200, 150], 10);
    expect(out.walls).toHaveLength(3);
    expect(plan.walls).toHaveLength(2);
  });
});

describe('covered openings', () => {
  it('a new wall across a door removes that door, one beside it does not', async () => {
    const { addWall } = await import('../src/engine/edit');
    const plan: PlanDraft = { walls: [{ from: [0, 0], to: [400, 0], thickness: 10, openings: [{ type: 'door', at: 100, width: 80 }] }] };
    expect(addWall(plan, [140, -100], [140, 100], 10).walls[0].openings).toHaveLength(0);
    expect(addWall(plan, [300, -100], [300, 100], 10).walls[0].openings).toHaveLength(1);
  });
});

describe('snapping to door edges', () => {
  it('lets a new wall start at the edge of a door so the opening can be closed', async () => {
    const { snapPoint, addWall } = await import('../src/engine/edit');
    const plan: PlanDraft = { walls: [{ from: [0, 0], to: [400, 0], thickness: 10, openings: [{ type: 'door', at: 100, width: 80 }] }] };
    expect(snapPoint(plan, [103, 6], { grid: 5, reach: 12 })).toEqual([100, 0]);
    expect(snapPoint(plan, [177, 4], { grid: 5, reach: 12 })).toEqual([180, 0]);
    // a wall across the doorway (same line) removes the door
    expect(addWall(plan, [100, 0], [180, 0], 10).walls[0].openings).toHaveLength(0);
  });
});
