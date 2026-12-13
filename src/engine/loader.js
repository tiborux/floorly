// @ts-check
// Builds a whole plan into the shared scene. Used by the viewer and by the tests.
import { clearScene, configure } from './ctx';
import { normalizePlan, makeRoomAt } from './plan';
import { buildArchitecture } from './architecture';
import { buildFurniture } from './furnish';
import { makePass } from './collision';
import { createLighting } from './lighting';

/**
 * @param {{raw: any, module: {build: (api: {changed: () => void}) => import('../types').PlanModule} | null}} loaded  result of `loadPlan()`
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
