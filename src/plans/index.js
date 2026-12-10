// Plan registry. Every folder in src/plans/ with a plan.json is a selectable dwelling.
// An optional furniture.js next to it adds hand-modelled furniture and interactive actions.
const jsons = import.meta.glob('./*/plan.json', { eager: true, import: 'default' });
const modules = import.meta.glob('./*/furniture.js');

const folder = (path) => path.split('/')[1];

export const plans = Object.entries(jsons)
  .map(([path, json]) => ({ id: folder(path), title: json.title ?? folder(path), json }))
  .sort((a, b) => a.id.localeCompare(b.id));

export const DEFAULT_PLAN = 'puerto-tarna-11';

export async function loadPlan(id) {
  const entry = plans.find((p) => p.id === id) ?? plans.find((p) => p.id === DEFAULT_PLAN) ?? plans[0];
  const load = modules[`./${entry.id}/furniture.js`];
  return { id: entry.id, raw: entry.json, module: load ? await load() : null };
}
