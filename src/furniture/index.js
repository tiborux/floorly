// @ts-check
// Furniture catalog and placement rules. Pure data and geometry (no three.js), so it is easy to test.
//
// A placed piece in plan.furniture looks like { "type": "catalog", "item": "kallax-77x147", "x": 300, "y": 220, "rot": 90 }:
// x, y = centre of its footprint in plan units, rot = clockwise quarter turns in degrees (0, 90, 180, 270).
// Catalog sizes are centimetres (width × depth × height); at rot 0 the front of a piece faces +y (towards the bottom of the plan).
import data from './catalog.json';
import { resolveSegments } from '../engine/plan.js';

/** @typedef {{id: string, brand: string, name: string, cat: string, w: number, d: number, h: number, kind: string, color: string, url: string, params?: Record<string, any>}} CatalogItem */
/** @typedef {{type: 'catalog', item: string, x: number, y: number, rot?: number, color?: string}} Placed */

/** @type {CatalogItem[]} */
export const CATALOG = data.items;
export const CATALOG_NOTE = data._note;
const index = new Map(CATALOG.map((i) => [i.id, i]));
export const catalogItem = (/** @type {string} */ id) => index.get(id) ?? null;

export const CATEGORIES = [
  ['almacenaje', 'Almacenaje'],
  ['armarios', 'Armarios'],
  ['camas', 'Camas'],
  ['sofás', 'Sofás'],
  ['mesas', 'Mesas'],
  ['escritorios', 'Escritorios'],
  ['sillas', 'Sillas'],
  ['alfombras', 'Alfombras'],
];

/** Normalised rotation: 0, 90, 180 or 270. */
export const quarter = (/** @type {number | undefined} */ rot) => ((Math.round((rot ?? 0) / 90) % 4) + 4) % 4;

/** Footprint [x, y, w, d] in plan units (axis aligned, since rotations are quarter turns). */
export function footprint(/** @type {{x: number, y: number, rot?: number}} */ it, /** @type {CatalogItem} */ def, /** @type {number} */ unitCm) {
  const turned = quarter(it.rot) % 2 === 1;
  const w = (turned ? def.d : def.w) / unitCm, d = (turned ? def.w : def.d) / unitCm;
  return /** @type {[number, number, number, number]} */ ([it.x - w / 2, it.y - d / 2, w, d]);
}

const inside = (/** @type {number[][]} */ poly, /** @type {number} */ x, /** @type {number} */ y) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

const distToRect = (/** @type {number[]} */ r, /** @type {number} */ x, /** @type {number} */ y) =>
  Math.hypot(Math.max(r[0] - x, 0, x - (r[0] + r[2])), Math.max(r[1] - y, 0, y - (r[1] + r[3])));

/** Floor space taken by a plan.furniture entry (catalog pieces and the legacy hand-built ones), null for rugs and decor. */
function occupied(/** @type {any} */ f, /** @type {number} */ u) {
  if (f.type === 'catalog') {
    const def = catalogItem(f.item);
    return def && def.kind !== 'rug' ? footprint(f, def, u) : null;
  }
  if (f.type === 'chair') return [f.x, f.y, 26, 26];
  if (f.type === 'diningTable') return [f.x - (f.r ?? 26.3), f.y - (f.r ?? 26.3), 2 * (f.r ?? 26.3), 2 * (f.r ?? 26.3)];
  if (['plant', 'pendant', 'rug'].includes(f.type)) return null;
  return f.w > 0 && f.d > 0 ? [f.x, f.y, f.w, f.d] : null;
}

/**
 * Why a footprint cannot go where it is, or null when it fits.
 * @param {any} plan plan JSON  @param {number[]} rect  @param {number} [skip] index in plan.furniture to ignore (the piece being moved)
 * @param {boolean} [isRug] rugs may lie under other pieces
 * @returns {'outside' | 'wall' | 'overlap' | null}
 */
export function placementIssue(plan, rect, skip = -1, isRug = false) {
  const u = plan.unitCm ?? 1, [x, y, w, d] = rect;
  if (plan.outline?.length > 2) {
    const e = 0.5 / u; // corners resting on the outer face count as inside
    for (const [cx, cy] of [[x + e, y + e], [x + w - e, y + e], [x + e, y + d - e], [x + w - e, y + d - e], [x + w / 2, y + d / 2]])
      if (!inside(plan.outline, cx, cy)) return 'outside';
  }
  for (const wall of plan.walls ?? []) {
    const L = Math.hypot(wall.to[0] - wall.from[0], wall.to[1] - wall.from[1]);
    const n = Math.max(1, Math.ceil((L * u) / 3)), reach = wall.thickness / 2 - 1 / u;
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      if (distToRect(rect, wall.from[0] + (wall.to[0] - wall.from[0]) * t, wall.from[1] + (wall.to[1] - wall.from[1]) * t) < reach) return 'wall';
    }
  }
  if (!isRug) {
    const eps = 0.5 / u;
    for (const [i, other] of (plan.furniture ?? []).entries()) {
      if (i === skip) continue;
      const o = occupied(other, u);
      if (o && x + eps < o[0] + o[2] && o[0] + eps < x + w && y + eps < o[1] + o[3] && o[1] + eps < y + d) return 'overlap';
    }
  }
  return null;
}

/**
 * Moves a footprint's centre so an edge lies flush against nearby wall faces (straight walls only).
 * @returns {{x: number, y: number}}
 */
export function snapToWalls(/** @type {any} */ plan, /** @type {{x: number, y: number}} */ c, /** @type {number[]} */ size, reachCm = 8) {
  const u = plan.unitCm ?? 1, reach = reachCm / u, [w, d] = size;
  let { x, y } = c, bx = reach, by = reach;
  for (const wall of plan.walls ?? []) {
    const [ax, ay] = wall.from, [bxx, byy] = wall.to, half = wall.thickness / 2;
    if (Math.abs(ax - bxx) < 1e-6) { // vertical wall: its faces are at x = ax ± half
      const lo = Math.min(ay, byy) - half, hi = Math.max(ay, byy) + half;
      if (c.y + d / 2 < lo || c.y - d / 2 > hi) continue;
      for (const [edge, target] of [[c.x - w / 2, ax + half], [c.x + w / 2, ax - half]]) {
        const off = target - edge;
        if (Math.abs(off) < bx) { bx = Math.abs(off); x = c.x + off; }
      }
    } else if (Math.abs(ay - byy) < 1e-6) { // horizontal wall: faces at y = ay ± half
      const lo = Math.min(ax, bxx) - half, hi = Math.max(ax, bxx) + half;
      if (c.x + w / 2 < lo || c.x - w / 2 > hi) continue;
      for (const [edge, target] of [[c.y - d / 2, ay + half], [c.y + d / 2, ay - half]]) {
        const off = target - edge;
        if (Math.abs(off) < by) { by = Math.abs(off); y = c.y + off; }
      }
    }
  }
  return { x, y };
}

/** A fresh piece: the free spot closest to the middle of the plan (the middle itself when nothing fits). */
export function newPiece(/** @type {any} */ plan, /** @type {CatalogItem} */ def) {
  const u = plan.unitCm ?? 1;
  const xs = plan.outline.map((/** @type {number[]} */ p) => p[0]), ys = plan.outline.map((/** @type {number[]} */ p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  /** @type {[number, number][]} */
  const spots = [];
  const step = 10 / u;
  for (let x = Math.min(...xs); x <= Math.max(...xs); x += step) for (let y = Math.min(...ys); y <= Math.max(...ys); y += step) spots.push([x, y]);
  spots.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy));
  const rug = def.kind === 'rug', pad = 20 / u; // first try with some elbow room around it, then squeezed in
  const roomy = (/** @type {[number, number]} */ [x, y]) => { const [fx, fy, fw, fd] = footprint({ x, y }, def, u); return !placementIssue(plan, [fx - pad, fy - pad, fw + 2 * pad, fd + 2 * pad], -1, rug); };
  const fit = spots.find(roomy) ?? spots.find(([x, y]) => !placementIssue(plan, footprint({ x, y }, def, u), -1, rug));
  const [x, y] = fit ?? [cx, cy];
  return /** @type {Placed} */ ({ type: 'catalog', item: def.id, x, y, rot: 0 });
}

/**
 * How far a line of sight from `a` to `b` (plan points) gets before a wall stops it: 1 = all the way, 0.4 = 40 % of the way.
 * Open doorways and windows do not block; a closed door leaf does.
 * @param {any} plan @param {number[]} a @param {number[]} b
 */
export function sightLimit(plan, a, b) {
  let best = 1;
  const rx = b[0] - a[0], ry = b[1] - a[1];
  for (const s of resolveSegments(plan.walls ?? [])) {
    if (s.type === 'window' || (s.type === 'door' && !s.leaf)) continue;
    const sx = s.X - s.x, sy = s.Y - s.y, den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-12) continue; // parallel
    const t = ((s.x - a[0]) * sy - (s.y - a[1]) * sx) / den, u = ((s.x - a[0]) * ry - (s.y - a[1]) * rx) / den;
    if (t >= 0 && t < best && u >= 0 && u <= 1) best = t;
  }
  return best;
}
