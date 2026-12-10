// Plan data model: defaults, derived geometry and queries. See src/plans/README.md for the format.

const EPS = 1e-4;

/** Splits every wall at its openings into plain wall pieces, doors and windows (all in plan units). */
export function resolveSegments(walls) {
  const out = [];
  for (const w of walls) {
    const [x, y] = w.from, [X, Y] = w.to;
    const L = Math.hypot(X - x, Y - y);
    const ux = (X - x) / L, uy = (Y - y) / L;
    const at = (o) => (Math.abs(o - L) < 1e-9 ? [X, Y] : [x + ux * o, y + uy * o]);
    let cursor = 0;
    const piece = (a, b, extra) => {
      const [x0, y0] = at(a), [x1, y1] = at(b);
      out.push({ x: x0, y: y0, X: x1, Y: y1, ...extra });
    };
    for (const o of [...(w.openings ?? [])].sort((p, q) => p.at - q.at)) {
      if (o.at - cursor > EPS) piece(cursor, o.at, { type: 'wall', t: w.thickness });
      piece(o.at, o.at + o.width, {
        type: o.type, t: o.thickness ?? w.thickness, radiator: o.radiator, blind: o.blind,
      });
      cursor = o.at + o.width;
    }
    if (L - cursor > EPS) piece(cursor, L, { type: 'wall', t: w.thickness });
  }
  return out;
}

export function pointInPolygon(a, b, poly) {
  let v = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const A = poly[i], B = poly[j];
    if (A[1] > b !== B[1] > b && a < ((B[0] - A[0]) * (b - A[1])) / (B[1] - A[1]) + A[0]) v = !v;
  }
  return v;
}

export function bounds(points) {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

/** Applies defaults and precomputes what the engine needs. Does not mutate the input. */
export function normalizePlan(raw) {
  const plan = structuredClone(raw);
  plan.unitCm ??= 1;
  plan.height ??= 2.55;
  plan.info ??= [];
  plan.furniture ??= [];
  plan.actions ??= [];
  plan.rooms ??= [];
  plan.defaultRoom ??= plan.rooms[0]?.id ?? 0;
  plan.startRoom ??= plan.rooms[0]?.id ?? 0;
  plan.segments = resolveSegments(plan.walls);
  plan.bounds = bounds(plan.outline);
  const b = plan.bounds, S = plan.unitCm / 100;
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2, size = Math.max(b.maxX - b.minX, b.maxY - b.minY) * S;
  plan.overview = { center: [cx, cy], distance: size * 1.5, min: size * 0.8, max: size * 2.6, ...plan.overview };
  return plan;
}

/** Which room is the point (x, y) in? Explicit ordered `roomZones` win over room polygons. */
export function makeRoomAt(plan) {
  const inRange = (v, [lo, hi]) => (lo == null || v >= lo) && (hi == null || v < hi);
  return (x, y) => {
    for (const z of plan.roomZones ?? []) if (inRange(x, z.x) && inRange(y, z.y)) return z.room;
    for (const r of plan.rooms) if (r.polygon && pointInPolygon(x, y, r.polygon)) return r.id;
    return plan.defaultRoom;
  };
}
