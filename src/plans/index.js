// Plan registry. Every folder in src/plans/ with a plan.json is a selectable dwelling.
// An optional furniture.js next to it adds hand-modelled furniture and interactive actions.
// @ts-check
/** @typedef {{build: (api: {changed: () => void}) => import('../engine/types.js').PlanModule}} PlanBuilder */

import { customPlans, getOverride, hiddenPlans } from './custom.js';

/** @type {Record<string, any>} */
const jsons = import.meta.glob('./*/plan.json', { eager: true, import: 'default' });
const modules = import.meta.glob('./*/furniture.js');

/** @param {string} path */
const folder = (path) => path.split('/')[1];

export const plans = Object.entries(jsons)
  .map(([path, json]) => ({ id: folder(path), title: json.title ?? folder(path), json }))
  .sort((a, b) => a.id.localeCompare(b.id));

/** Shipped plans plus the ones the user created or imported. */
export function allPlans() {
  const mine = customPlans().map((json) => ({ id: json.id, title: json.title ?? json.id, json, custom: true }));
  const hidden = hiddenPlans();
  return [...plans.filter((p) => !hidden.includes(p.id)).map((p) => ({ ...p, custom: false })), ...mine];
}

export const DEFAULT_PLAN = 'puerto-tarna-11';

/** @returns {Promise<{id: string, raw: any, original: any, module: PlanBuilder | null}>} `raw` includes the user's saved edits, `original` does not */
export async function loadPlan(/** @type {string} */ id) {
  const entry = allPlans().find((p) => p.id === id) ?? plans.find((p) => p.id === DEFAULT_PLAN) ?? plans[0];
  const load = modules[`./${entry.id}/furniture.js`]; // custom plans have no module
  const saved = /** @type {any} */ (entry).custom ? null : getOverride(entry.id);
  return { id: entry.id, raw: saved ?? entry.json, original: entry.json, module: load ? /** @type {PlanBuilder} */ (await load()) : null };
}
