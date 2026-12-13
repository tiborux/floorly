// Builds a whole plan into the shared scene. Used by the viewer and by the tests.
import type { PlanModule } from '../types';
import { clearScene, configure } from './ctx';
import { normalizePlan, makeRoomAt } from './plan';
import { buildArchitecture } from './architecture';
import { buildFurniture } from './furnish';
import { makePass } from './collision';
import { createLighting } from './lighting';

/** `loaded` is the result of `loadPlan()`. */
export function buildScene(
  loaded: { raw: any; module: { build: (api: { changed: () => void }) => PlanModule } | null },
  { changed = () => {}, detail }: { changed?: () => void; detail?: 'high' | 'low' } = {},
) {
  clearScene();
  const plan = normalizePlan(loaded.raw);
  configure(plan, detail ?? plan.detail ?? 'high');
  buildArchitecture(plan);
  const plug = loaded.module?.build({ changed }) ?? { actions: {} };
  buildFurniture(plan.furniture, plan);
  const lighting = createLighting(plan);
  return { plan, plug, lighting, pass: makePass(plan, plug.blocked), roomAt: makeRoomAt(plan) };
}
