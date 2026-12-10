// @ts-check
// Builds a whole plan into the shared scene. Used by the viewer and by the tests.
import { clearScene, configure } from './ctx.js';
import { normalizePlan, makeRoomAt } from './plan.js';
import { buildArchitecture } from './architecture.js';
import { buildFurniture } from './furnish.js';
import { makePass } from './collision.js';
import { createLighting } from './lighting.js';

/**
 * @param {{raw: any, module: {build: (api: {changed: () => void}) => import('./types.js').PlanModule} | null}} loaded  result of `loadPlan()`
 * @param {{changed?: () => void, detail?: 'high'|'low'}} [opts]
 */
export function buildScene(loaded, { changed = () => {}, detail } = {}) {
  clearScene();
  const plan = normalizePlan(loaded.raw);
  configure(plan, detail ?? plan.detail ?? 'high');
  buildArchitecture(plan);
  const plug = loaded.module?.build({ changed }) ?? { actions: {} };
  buildFurniture(plan.furniture, plan);
  const lighting = createLighting(plan);
  return { plan, plug, lighting, pass: makePass(plan, plug.blocked), roomAt: makeRoomAt(plan) };
}
