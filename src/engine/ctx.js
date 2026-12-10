// Shared scene state for the plan currently being built.
//
// Horizontal plan coordinates are expressed in "plan units" (plan.unitCm centimetres each);
// vertical coordinates (z) are metres. `S` converts plan units to metres.
import * as T from 'three';

export const scene = new T.Scene();
export const architecture = new T.Group();
export const upper = new T.Group(); // walls above the floor/ceilings: hidden in the aerial view
export const furniture = new T.Group();
export const exterior = new T.Group(); // surroundings: hidden in the aerial view
scene.add(architecture, upper, furniture, exterior);

/** Collision data. Both arrays keep their identity (plans keep references to individual entries). */
export const walls = []; // [x, y, X, Y, thickness]
export const obs = []; // [x, y, w, d]

/** Mutable build state. `group` is where the primitives add their meshes. */
export const ctx = { group: furniture, seed: 123 };

export let S = 0.019;
export let H = 2.55;

/** Temporarily changes the plan-unit scale (used to build legacy-unit catalog pieces on cm plans). */
export function setScale(s) {
  S = s;
}

export function configure(plan) {
  S = plan.unitCm / 100;
  H = plan.height;
  ctx.seed = 123;
  ctx.group = furniture;
  walls.length = 0;
  obs.length = 0;
}

/** Plan coordinates (x, y in plan units, z in metres) to a three.js vector. */
export const P = (x, y, z) => new T.Vector3(x * S, z, y * S);

/** Deterministic LCG, so books, leaves, etc. look the same on every load. */
export function rnd() {
  ctx.seed = (ctx.seed * 1664525 + 1013904223) >>> 0;
  return ctx.seed / 4294967296;
}
