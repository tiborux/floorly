// @ts-check
// Walkability: outline polygon, wall capsules, furniture boxes and plan-specific extra blockers.
import { ctx, walls, obs } from './ctx.js';
import { pointInPolygon } from './plan.js';

const clamp = (/** @type {number} */ v, /** @type {number} */ a, /** @type {number} */ b) => Math.min(b, Math.max(a, v));

// Margins were tuned in the original 1.9 cm units; `u` converts them to the plan's own unit.
/**
 * @param {import('./types.js').Plan} plan
 * @param {(x: number, y: number) => boolean} [extraBlocked]
 */
export function makePass(plan, extraBlocked = () => false) {
  const u = 1.9 / plan.unitCm;
  return function pass(/** @type {number} */ a, /** @type {number} */ b) {
    if (!pointInPolygon(a, b, plan.outline)) return false;
    for (const [x, y, X, Y, t] of walls) {
      const dx = X - x, dy = Y - y;
      const k = clamp(((a - x) * dx + (b - y) * dy) / (dx * dx + dy * dy), 0, 1);
      if (Math.hypot(a - x - k * dx, b - y - k * dy) < t / 2 + 4 * u) return false;
    }
    // empty house: only building parts (fixedObs) still block
    for (const [x, y, w, d] of ctx.empty ? ctx.fixedObs : obs) if (w > 0 && d > 0 && a > x - 3 * u && a < x + w + 3 * u && b > y - 3 * u && b < y + d + 3 * u) return false;
    return !extraBlocked(a, b);
  };
}
