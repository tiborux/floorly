// @ts-check
// Plans created or imported by the user. They live in localStorage (no server), next to the ones shipped in src/plans/.

import { PREFIX } from './storage.js';

const KEY = PREFIX + 'planes-propios';
/** Value of the "new plan" entry of the plan selector. */
export const NEW_PLAN = '__new__';

/** @returns {any[]} */
export function customPlans() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** Creates or replaces a stored plan (matched by `id`). */
export function saveCustomPlan(/** @type {any} */ raw) {
  const list = customPlans().filter((p) => p.id !== raw.id);
  list.push(raw);
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    return true;
  } catch {
    return false; // storage full or blocked
  }
}

export function deleteCustomPlan(/** @type {string} */ id) {
  localStorage.setItem(KEY, JSON.stringify(customPlans().filter((p) => p.id !== id)));
}

export const isCustom = (/** @type {string} */ id) => id.startsWith('custom-');

/** An id that is not used yet, derived from the title. */
export function freshId(/** @type {string} */ title, /** @type {string[]} */ taken) {
  const slug = title.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'plano';
  let id = `custom-${slug}`, n = 2;
  while (taken.includes(id)) id = `custom-${slug}-${n++}`;
  return id;
}

/**
 * A rectangular dwelling with four exterior walls, a front door, a window and one room, ready to be edited.
 * @param {{id: string, title: string, width: number, depth: number}} o  width/depth in centimetres
 */
export function blankPlan({ id, title, width, depth }) {
  const w = Math.round(width), d = Math.round(depth), t = 15;
  const m2 = ((w * d) / 10000).toFixed(1).replace('.', ',');
  return {
    schemaVersion: 1,
    id,
    title,
    subtitle: `Plano nuevo de ${(w / 100).toFixed(2).replace('.', ',')} × ${(d / 100).toFixed(2).replace('.', ',')} m. Edítalo con el lápiz de la barra superior.`,
    infoTitle: 'Plano nuevo',
    info: ['Unidades: centímetros', `Superficie aproximada: ${m2} m²`],
    unitCm: 1,
    height: 2.5,
    outline: [[0, 0], [w, 0], [w, d], [0, d]],
    walls: [
      { from: [0, 0], to: [w, 0], thickness: t, openings: [{ type: 'window', at: Math.max(20, w / 2 - Math.min(80, w * 0.2)), width: Math.min(160, w * 0.4), blind: true }] },
      { from: [w, 0], to: [w, d], thickness: t },
      { from: [w, d], to: [0, d], thickness: t, openings: [{ type: 'door', at: Math.max(10, w / 2 - 45), width: 90, leaf: true }] },
      { from: [0, d], to: [0, 0], thickness: t },
    ],
    rooms: [
      { id: 0, name: 'Estancia', description: 'Estancia', polygon: [[0, 0], [w, 0], [w, d], [0, d]], spawn: { x: Math.round(w / 2), y: Math.max(60, d - 90), yaw: Math.PI } },
    ],
    defaultRoom: 0,
    startRoom: 0,
    furniture: [],
  };
}

/** Minimal sanity check of an imported plan; returns an error message or null. */
export function checkPlan(/** @type {any} */ p) {
  if (!p || typeof p !== 'object') return 'El archivo no es un plano.';
  if (!Array.isArray(p.outline) || p.outline.length < 3) return 'Falta el contorno (outline).';
  if (!Array.isArray(p.walls) || !p.walls.length) return 'Faltan los muros (walls).';
  if (!Array.isArray(p.rooms) || !p.rooms.length) return 'Faltan las estancias (rooms).';
  return null;
}

// Edits made to the plans that ship with the viewer are kept as an "override" next to the original, so they survive reloads.
const overrideKey = (/** @type {string} */ id) => `${PREFIX}cambios:${id}`;

export function getOverride(/** @type {string} */ id) {
  try {
    return JSON.parse(localStorage.getItem(overrideKey(id)) ?? 'null');
  } catch {
    return null;
  }
}

export function saveOverride(/** @type {string} */ id, /** @type {any} */ raw) {
  try {
    localStorage.setItem(overrideKey(id), JSON.stringify(raw));
  } catch {
    /* storage full or blocked: the edit simply lives until the page is closed */
  }
}

export function clearOverride(/** @type {string} */ id) {
  localStorage.removeItem(overrideKey(id));
}

// Shipped plans cannot be deleted (they are part of the project), but they can be hidden from the selector.
const HIDDEN = PREFIX + 'ocultos';

/** @returns {string[]} */
export function hiddenPlans() {
  try {
    const list = JSON.parse(localStorage.getItem(HIDDEN) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

export function hidePlan(/** @type {string} */ id) {
  localStorage.setItem(HIDDEN, JSON.stringify([...new Set([...hiddenPlans(), id])]));
}

export function restoreHiddenPlans() {
  localStorage.removeItem(HIDDEN);
}
