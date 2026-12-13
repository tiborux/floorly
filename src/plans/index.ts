// Plan registry. Every folder in src/plans/ with a plan.json is a selectable dwelling.
// An optional furniture.ts next to it adds hand-modelled furniture and interactive actions.

import { customPlans, getOverride, hiddenPlans } from './custom';
import type { PlanBuilder, RawPlan } from '../types';

/** A selectable dwelling: shipped in a folder of src/plans/ or created/imported by the user (`custom`). */
interface PlanEntry {
  id: string;
  title: string;
  json: RawPlan;
  custom?: boolean;
}

const jsons = import.meta.glob<RawPlan>('./*/plan.json', { eager: true, import: 'default' });
const modules = import.meta.glob<PlanBuilder>('./*/furniture.ts');

const folder = (path: string) => path.split('/')[1];

export const plans: PlanEntry[] = Object.entries(jsons)
  .map(([path, json]) => ({ id: folder(path), title: json.title ?? folder(path), json }))
  .sort((a, b) => a.id.localeCompare(b.id));

/** Shipped plans plus the ones the user created or imported. */
export function allPlans(): PlanEntry[] {
  const mine = customPlans().map((json) => ({ id: json.id, title: json.title ?? json.id, json, custom: true }));
  const hidden = hiddenPlans();
  return [...plans.filter((p) => !hidden.includes(p.id)).map((p) => ({ ...p, custom: false })), ...mine];
}

export const DEFAULT_PLAN = 'puerto-tarna-11';

/** `raw` includes the user's saved edits, `original` does not. */
export async function loadPlan(id: string): Promise<{ id: string; raw: RawPlan; original: RawPlan; module: PlanBuilder | null }> {
  const entry = allPlans().find((p) => p.id === id) ?? plans.find((p) => p.id === DEFAULT_PLAN) ?? plans[0];
  const load = modules[`./${entry.id}/furniture.ts`]; // custom plans have no module
  const saved = entry.custom ? null : getOverride(entry.id);
  return { id: entry.id, raw: saved ?? entry.json, original: entry.json, module: load ? await load() : null };
}
