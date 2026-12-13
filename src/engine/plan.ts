// Plan data model: defaults, derived geometry and queries. See src/plans/README.md for the format.
import type { Bounds, Plan, Point, RawPlan, Room, Segment, Wall } from '../types';

const EPS = 1e-4;

/** Splits every wall at its openings into plain wall pieces, doors and windows (all in plan units). */
export function resolveSegments(walls: Wall[]) {
  const out: Segment[] = [];
  for (const w of walls) {
    const [x, y] = w.from, [X, Y] = w.to;
    const L = Math.hypot(X - x, Y - y);
    const ux = (X - x) / L, uy = (Y - y) / L;
    const at = (o: number): Point => (Math.abs(o - L) < 1e-9 ? [X, Y] : [x + ux * o, y + uy * o]);
    let cursor = 0;
    const piece = (a: number, b: number, extra: Partial<Segment>) => {
      const [x0, y0] = at(a), [x1, y1] = at(b);
      out.push({ x: x0, y: y0, X: x1, Y: y1, ...extra } as Segment);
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

export function pointInPolygon(a: number, b: number, poly: number[][]) {
  let v = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const A = poly[i], B = poly[j];
    if (A[1] > b !== B[1] > b && a < ((B[0] - A[0]) * (b - A[1])) / (B[1] - A[1]) + A[0]) v = !v;
  }
  return v;
}

const ENTRY_NAME = /^(recibidor|entrada|hall|vest[ií]bulo|portal|rellano)\b/i;

/** The room that works as the entrance, judging by its name (Recibidor, Entrada, Hall…), or null. */
export function entryRoom(rooms: { id: number; name: string }[]) {
  return rooms.find((r) => ENTRY_NAME.test(String(r.name).trim())) ?? null;
}

export function bounds(points: number[][]): Bounds {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

/**
 * Applies defaults and precomputes what the engine needs. Does not mutate the input.
 * `raw` is the parsed plan.json.
 */
export function normalizePlan(raw: RawPlan): Plan {
  const plan = structuredClone(raw) as Plan; // completed in place below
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
  plan.overview = { center: [cx, cy], distance: size * 1.5, min: size * 0.8, max: size * 2.6, ...(plan.overview as Partial<Plan['overview']> | undefined) };
  return plan;
}

const polyArea = (poly: number[][]) => Math.abs(poly.reduce((a, [x, y], i) => a + x * poly[(i + 1) % poly.length][1] - poly[(i + 1) % poly.length][0] * y, 0)) / 2;
const polyPerimeter = (poly: number[][]) => poly.reduce((a, [x, y], i) => a + Math.hypot(poly[(i + 1) % poly.length][0] - x, poly[(i + 1) % poly.length][1] - y), 0);

/**
 * Interior size of a room with a polygon, in m / m²: `area` is the listed value when the room declares one,
 * `computedArea` always comes from the geometry (polygon minus half of the surrounding walls).
 * `size` = [width, depth] in m only for axis-aligned rectangles (an L-shaped room has no single pair of cotas).
 */
export function roomMetrics(plan: Plan, room: Room): { area: number; computedArea: number; size: [number, number] | null; center: [number, number] } | null {
  const poly = room.polygon;
  if (!poly?.length) return null;
  const k = plan.unitCm / 100;
  const t = plan.walls.length ? plan.walls.reduce((a, w) => a + w.thickness, 0) / plan.walls.length : 0;
  const A = polyArea(poly);
  const computedArea = (A - (polyPerimeter(poly) * t) / 2 + poly.length * (t / 2) ** 2) * k * k;
  const b = bounds(poly);
  const rect = poly.length === 4 && Math.abs((b.maxX - b.minX) * (b.maxY - b.minY) - A) < 1e-6 * A;
  const size: [number, number] | null = rect ? [(b.maxX - b.minX - t) * k, (b.maxY - b.minY - t) * k] : null;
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
 */
export function planAreas(plan: Plan): { usable: number | null; built: number | null; computed: { usable: boolean; built: boolean } } {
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
export function makeRoomAt(plan: Plan) {
  const inRange = (v: number, [lo, hi]: [number | null, number | null]) => (lo == null || v >= lo) && (hi == null || v < hi);
  return (x: number, y: number) => {
    for (const z of plan.roomZones ?? []) if (inRange(x, z.x) && inRange(y, z.y)) return z.room;
    for (const r of plan.rooms) if (r.polygon && pointInPolygon(x, y, r.polygon)) return r.id;
    return plan.defaultRoom;
  };
}
