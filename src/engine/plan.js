// @ts-check
// Plan data model: defaults, derived geometry and queries. See src/plans/README.md for the format.

const EPS = 1e-4;

/** Splits every wall at its openings into plain wall pieces, doors and windows (all in plan units). */
/** @param {import('./types.js').Wall[]} walls */
export function resolveSegments(walls) {
  /** @type {import('./types.js').Segment[]} */
  const out = [];
  for (const w of walls) {
    const [x, y] = w.from, [X, Y] = w.to;
    const L = Math.hypot(X - x, Y - y);
    const ux = (X - x) / L, uy = (Y - y) / L;
    const at = (/** @type {number} */ o) => (Math.abs(o - L) < 1e-9 ? [X, Y] : [x + ux * o, y + uy * o]);
    let cursor = 0;
    const piece = (/** @type {number} */ a, /** @type {number} */ b, /** @type {Partial<import('./types.js').Segment>} */ extra) => {
      const [x0, y0] = at(a), [x1, y1] = at(b);
      out.push(/** @type {import('./types.js').Segment} */ ({ x: x0, y: y0, X: x1, Y: y1, ...extra }));
    };
    for (const o of [...(w.openings ?? [])].sort((p, q) => p.at - q.at)) {
      if (o.at - cursor > EPS) piece(cursor, o.at, { type: 'wall', t: w.thickness, bearing: w.loadBearing });
      piece(o.at, o.at + o.width, {
        type: o.type, t: o.thickness ?? w.thickness, radiator: o.radiator, blind: o.blind, leaf: o.leaf,
      });
      cursor = o.at + o.width;
    }
    if (L - cursor > EPS) piece(cursor, L, { type: 'wall', t: w.thickness, bearing: w.loadBearing });
  }
  return out;
}

/** @param {number} a @param {number} b @param {number[][]} poly */
export function pointInPolygon(a, b, poly) {
  let v = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const A = poly[i], B = poly[j];
    if (A[1] > b !== B[1] > b && a < ((B[0] - A[0]) * (b - A[1])) / (B[1] - A[1]) + A[0]) v = !v;
  }
  return v;
}

const ENTRY_NAME = /^(recibidor|entrada|hall|vest[ií]bulo|portal|rellano)\b/i;

/** The room that works as the entrance, judging by its name (Recibidor, Entrada, Hall…), or null. */
export function entryRoom(/** @type {{id: number, name: string}[]} */ rooms) {
  return rooms.find((r) => ENTRY_NAME.test(String(r.name).trim())) ?? null;
}

/** @param {number[][]} points */
export function bounds(points) {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

/**
 * Applies defaults and precomputes what the engine needs. Does not mutate the input.
 * @param {any} raw  parsed plan.json
 * @returns {import('./types.js').Plan}
 */
export function normalizePlan(raw) {
  const plan = structuredClone(raw);
  plan.unitCm ??= 1;
  plan.height ??= 2.55;
  plan.info ??= [];
  plan.furniture ??= [];
  plan.actions ??= [];
  plan.rooms ??= [];
  plan.defaultRoom ??= plan.rooms[0]?.id ?? 0;
  plan.startRoom ??= entryRoom(plan.rooms)?.id ?? plan.rooms[0]?.id ?? 0; // the player starts at the front door unless the plan says otherwise
  plan.segments = resolveSegments(plan.walls);
  plan.bounds = bounds(plan.outline);
  const b = plan.bounds, S = plan.unitCm / 100;
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2, size = Math.max(b.maxX - b.minX, b.maxY - b.minY) * S;
  plan.overview = { center: [cx, cy], distance: size * 1.5, min: size * 0.8, max: size * 2.6, ...plan.overview };
  return plan;
}

/** @param {number[][]} poly */
const polyArea = (poly) => Math.abs(poly.reduce((a, [x, y], i) => a + x * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * y, 0)) / 2;
/** @param {number[][]} poly */
const polyPerimeter = (poly) => poly.reduce((a, [x, y], i) => a + Math.hypot(poly[(i + 1) % poly.length][0] - x, poly[(i + 1) % poly.length][1] - y), 0);

/**
 * Interior size of a room with a polygon, in m / m²: `area` is the listed value when the room declares one,
 * `computedArea` always comes from the geometry (polygon minus half of the surrounding walls).
 * `size` = [width, depth] in m only for axis-aligned rectangles (an L-shaped room has no single pair of cotas).
 * @param {import('./types.js').Plan} plan
 * @param {import('./types.js').Room} room
 * @returns {{area: number, computedArea: number, size: [number, number]|null, center: [number, number]}|null}
 */
export function roomMetrics(plan, room) {
  const poly = room.polygon;
  if (!poly?.length) return null;
  const k = plan.unitCm / 100;
  const t = plan.walls.length ? plan.walls.reduce((a, w) => a + w.thickness, 0) / plan.walls.length : 0;
  const A = polyArea(poly);
  const computedArea = (A - (polyPerimeter(poly) * t) / 2 + poly.length * (t / 2) ** 2) * k * k;
  const b = bounds(poly);
  const rect = poly.length === 4 && Math.abs((b.maxX - b.minX) * (b.maxY - b.minY) - A) < 1e-6 * A;
  /** @type {[number, number]|null} */
  const size = rect ? [(b.maxX - b.minX - t) * k, (b.maxY - b.minY - t) * k] : null;
  let cx = 0, cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % poly.length], f = x0 * y1 - x1 * y0;
    cx += (x0 + x1) * f; cy += (y0 + y1) * f;
  }
  const a6 = 6 * A * (poly.reduce((s, [x, y], i) => s + x * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * y, 0) >= 0 ? 1 : -1);
  return { area: room.area ?? computedArea, computedArea, size, center: [cx / a6, cy / a6] };
}

/**
 * Floor areas in m². `plan.areas` (from the listing) wins; otherwise they are computed from the geometry:
 * built = outline area including the outer half of the walls, usable = sum of the room interiors (needs a polygon per room).
 * `computed` tells which figures are estimates.
 * @param {import('./types.js').Plan} plan
 * @returns {{usable: number|null, built: number|null, computed: {usable: boolean, built: boolean}}}
 */
export function planAreas(plan) {
  const m2 = (plan.unitCm / 100) ** 2;
  const t = plan.walls.length ? plan.walls.reduce((a, w) => a + w.thickness, 0) / plan.walls.length : 0;
  let built = plan.areas?.built ?? null;
  if (built == null) built = (polyArea(plan.outline) + (polyPerimeter(plan.outline) * t) / 2 + t * t) * m2;
  let usable = plan.areas?.usable ?? null;
  if (usable == null && plan.rooms.length && plan.rooms.every((r) => r.polygon)) {
    usable = plan.rooms.reduce((a, r) => a + (roomMetrics(plan, r)?.computedArea ?? 0), 0);
  }
  return { usable, built, computed: { usable: plan.areas?.usable == null, built: plan.areas?.built == null } };
}

/** Which room is the point (x, y) in? Explicit ordered `roomZones` win over room polygons. */
/** @param {import('./types.js').Plan} plan */
export function makeRoomAt(plan) {
  const inRange = (/** @type {number} */ v, /** @type {[number|null, number|null]} */ [lo, hi]) => (lo == null || v >= lo) && (hi == null || v < hi);
  return (/** @type {number} */ x, /** @type {number} */ y) => {
    for (const z of plan.roomZones ?? []) if (inRange(x, z.x) && inRange(y, z.y)) return z.room;
    for (const r of plan.rooms) if (r.polygon && pointInPolygon(x, y, r.polygon)) return r.id;
    return plan.defaultRoom;
  };
}
