// Shared scene state for the plan currently being built.
//
// Horizontal plan coordinates are expressed in "plan units" (plan.unitCm centimetres each);
// vertical coordinates (z) are metres. `S` converts plan units to metres.
import * as T from 'three';
import type { Plan } from '../types';

export const scene = new T.Scene();
export const architecture = new T.Group();
export const upper = new T.Group(); // walls above the floor/ceilings: hidden in the aerial view
export const furniture = new T.Group();
export const exterior = new T.Group(); // surroundings: hidden in the aerial view
scene.add(architecture, upper, furniture, exterior);

/** Collision data. Both arrays keep their identity (plans keep references to individual entries). */
export const walls: [number, number, number, number, number][] = []; // [x, y, X, Y, thickness]
export const obs: number[][] = []; // [x, y, w, d]

const roots: T.Object3D[] = [architecture, upper, furniture, exterior];
/** Materials created once per page (the shared library); `clearScene` must not dispose them. */
export const sharedMaterials = new Set<T.Material>();

function disposeMaterial(m: T.Material) {
  if (sharedMaterials.has(m)) return;
  for (const k of ['map', 'bumpMap', 'roughnessMap', 'emissiveMap']) {
    const t = (m as unknown as Record<string, T.Texture | null | undefined>)[k];
    if (t && !t.userData.shared) t.dispose();
  }
  m.dispose();
}

/** Removes everything the current plan added (meshes, lights) and frees its GPU resources. */
export function clearScene() {
  for (const root of roots) {
    root.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      o.geometry.dispose();
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) disposeMaterial(m);
    });
    root.clear();
  }
  for (const child of [...scene.children]) {
    if (roots.includes(child)) continue;
    (child as T.Light & { shadow?: T.LightShadow }).shadow?.map?.dispose();
    scene.remove(child);
  }
  upper.visible = exterior.visible = true;
}

/** Mutable build state. `group` is where the primitives add their meshes. */
export const ctx = { group: furniture as T.Group, seed: 123, detail: 'high' as 'high' | 'low', empty: false, fixedObs: [] as number[][] };

export let S = 0.019;
export let H = 2.55;

/** Temporarily changes the plan-unit scale (used to build legacy-unit catalog pieces on cm plans). */
export function setScale(s: number) {
  S = s;
}

export function configure(plan: Plan, detail: 'high' | 'low' = 'high') {
  ctx.detail = detail;
  S = plan.unitCm / 100;
  H = plan.height;
  ctx.seed = 123;
  ctx.group = furniture;
  walls.length = 0;
  obs.length = 0;
  ctx.fixedObs.length = 0;
}

/** Plan coordinates (x, y in plan units, z in metres) to a three.js vector. */
export const P = (x: number, y: number, z: number) => new T.Vector3(x * S, z, y * S);

/** Deterministic LCG, so books, leaves, etc. look the same on every load. */
export function rnd() {
  ctx.seed = (ctx.seed * 1664525 + 1013904223) >>> 0;
  return ctx.seed / 4294967296;
}
