import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { RawPlan } from '../src/types';
import { wallFaces, syncRooms, deleteWall, isExterior } from '../src/engine/edit';

const real: RawPlan = JSON.parse(readFileSync(resolve(process.cwd(), 'src/plans/puerto-tarna-11-real/plan.json'), 'utf8'));

describe('rooms follow walls', () => {
  it('finds one closed region per room in the real plan', () => {
    expect(wallFaces(real, 2)).toHaveLength(real.rooms.length);
  });

  it('leaves the rooms untouched when no wall changed', () => {
    expect(syncRooms(real).rooms.map((r) => [r.id, r.name, r.area])).toEqual(real.rooms.map((r) => [r.id, r.name, r.area]));
  });

  it('removing the wall between two rooms merges them', () => {
    const out = deleteWall(real, 20); // partition between Baño and Aseo
    expect(out.rooms).toHaveLength(real.rooms.length - 1);
    const merged = out.rooms.find((r) => r.name.includes('+'));
    expect(merged!.name).toBe('Baño + Aseo');
    expect(merged!.area).toBeUndefined();
    expect(merged!.id).toBe(8);
    expect(out.rooms.filter((r) => r.id !== 8 && r.id !== 9)).toEqual(real.rooms.filter((r) => r.id !== 8 && r.id !== 9));
  });

  it('a wall that splits a room creates a new room', async () => {
    const { addWall } = await import('../src/engine/edit');
    const out = addWall(real, [350, 242], [350, 524.1], 11); // across Dormitorio 1
    expect(out.rooms).toHaveLength(real.rooms.length + 1);
    expect(out.rooms.some((r) => /^Estancia \d+$/.test(r.name))).toBe(true);
    expect(out.rooms.some((r) => r.name === 'Dormitorio 1')).toBe(true);
  });

  it('a loose wall that closes nothing changes no rooms', async () => {
    const { addWall } = await import('../src/engine/edit');
    const out = addWall(real, [300, 300], [300, 400], 11);
    expect(out.rooms).toHaveLength(real.rooms.length);
  });

  it('exterior walls are recognised and cannot be deleted', () => {
    const ext = real.walls.map((_, i) => i).filter((i) => isExterior(real, i));
    expect(ext).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(deleteWall(real, 0)).toBe(real);
    expect(deleteWall(real, 12)).not.toBe(real);
  });

  it('splitWalls cuts long walls into sections without changing the geometry or the rooms', async () => {
    const { splitWalls } = await import('../src/engine/edit');
    const cut = splitWalls(real);
    expect(cut.walls.length).toBeGreaterThan(real.walls.length);
    const total = (p: RawPlan) => p.walls.reduce((s, w) => s + Math.hypot(w.to[0] - w.from[0], w.to[1] - w.from[1]), 0);
    expect(total(cut)).toBeCloseTo(total(real), 1);
    const openings = (p: RawPlan) => p.walls.reduce((s, w) => s + (w.openings?.length ?? 0), 0);
    expect(openings(cut)).toBe(openings(real));
    expect(wallFaces(cut, 2)).toHaveLength(real.rooms.length);
    // wall 13 (y = 242) crosses several rooms: now each section can be removed alone
    const sections = cut.walls.filter((w) => w.from[1] === 242 && w.to[1] === 242);
    expect(sections.length).toBeGreaterThan(1);
  });
});

describe('new plans', () => {
  it('a blank plan validates against the schema and builds a closed room', async () => {
    const { blankPlan, checkPlan } = await import('../src/plans/custom');
    const raw = blankPlan({ id: 'custom-x', title: 'X', width: 800, depth: 600 });
    expect(checkPlan(raw)).toBeNull();
    expect(wallFaces(raw, 2)).toHaveLength(1);
    const Ajv = (await import('ajv')).default;
    const schema = JSON.parse(readFileSync(resolve(process.cwd(), 'src/plans/plan.schema.json'), 'utf8'));
    const validate = new Ajv({ allErrors: true, strict: false }).compile(schema);
    expect(validate(raw), JSON.stringify(validate.errors)).toBe(true);
  });

  it('ids are unique and slugged', async () => {
    const { freshId, checkPlan } = await import('../src/plans/custom');
    expect(freshId('Mi Casa Nueva!', [])).toBe('custom-mi-casa-nueva');
    expect(freshId('Mi casa', ['custom-mi-casa'])).toBe('custom-mi-casa-2');
    expect(checkPlan({})).toMatch(/contorno/);
  });
});

describe('entry room', () => {
  const rooms = (...names: string[]) => names.map((name, id) => ({ id, name }));
  it('finds the entrance by its name', async () => {
    const { entryRoom } = await import('../src/engine/plan');
    expect(entryRoom(rooms('Salón', 'Recibidor', 'Baño'))?.id).toBe(1);
    expect(entryRoom(rooms('Cocina', 'Entrada principal'))?.id).toBe(1);
    expect(entryRoom(rooms('Salón', 'Hall'))?.id).toBe(1);
    expect(entryRoom(rooms('Salón', 'Cocina'))).toBeNull();
    expect(entryRoom(rooms('Hallazgo'))).toBeNull(); // a word that merely starts like one
  });
});
