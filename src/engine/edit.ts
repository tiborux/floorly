// Pure plan-JSON edits used by the live editor: pick a wall, delete it or slide it sideways keeping its neighbours attached.
// Everything works on a plain (cloned) plan object and returns a new one, so edits can be undone by keeping the old copy.
import type { Point, Room, Wall } from '../types';
import type { PlanDraft } from '../types/draft';

const TOL = 0.6; // plan units: points closer than this are "the same point"

/** A room whose polygon is known to be present. */
type PolyRoom = Room & { polygon: Point[] };

const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1]];
const len = (a: Point) => Math.hypot(a[0], a[1]);
const near = (a: Point, b: Point) => len(sub(a, b)) < TOL;

/** Distance from p to segment ab. */
export function distToSegment(p: Point, a: Point, b: Point) {
  const d = sub(b, a), L2 = d[0] * d[0] + d[1] * d[1];
  const k = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / L2)) : 0;
  return Math.hypot(p[0] - a[0] - k * d[0], p[1] - a[1] - k * d[1]);
}

/** Index of the wall under point p (within half its thickness plus `slack`), or -1. */
export function hitWall(plan: PlanDraft, p: Point, slack: number) {
  let best = -1, bestD = Infinity;
  plan.walls.forEach((w, i) => {
    const d = distToSegment(p, w.from, w.to);
    if (d <= w.thickness / 2 + slack && d < bestD) { best = i; bestD = d; }
  });
  return best;
}

/** Unit direction and left normal of a wall. */
export function wallFrame(w: { from: Point; to: Point }) {
  const d = sub(w.to, w.from), L = len(d);
  const u: Point = [d[0] / L, d[1] / L];
  const n: Point = [-u[1], u[0]];
  return { L, u, n };
}

const onInterior = (p: Point, a: Point, b: Point) =>
  !near(p, a) && !near(p, b) && distToSegment(p, a, b) < TOL;
const parallel = (w: Wall, v: Wall) => {
  const a = wallFrame(w).u, b = wallFrame(v).u;
  return Math.abs(a[0] * b[1] - a[1] * b[0]) < 1e-6;
};

/**
 * Slides wall `idx` by `off` plan units along its normal. The walls that end on it (at its ends or anywhere along it)
 * stretch with it, collinear continuations get a connecting stub, and the outline / room polygons follow.
 * Rooms lose their listed `area` because it no longer describes the geometry.
 */
export function moveWall<P extends PlanDraft>(plan: P, idx: number, off: number): P {
  const out: PlanDraft = structuredClone(plan);
  const w = out.walls[idx];
  const { n } = wallFrame(w);
  const delta: Point = [n[0] * off, n[1] * off];
  const A: Point = [...w.from], B: Point = [...w.to];
  const add = (p: Point): Point => [p[0] + delta[0], p[1] + delta[1]];
  const stubs: Wall[] = [];
  /** Corner points where a collinear wall continues: they keep their old position and a stub bridges the jog. */
  const jogs: Point[] = [];

  out.walls.forEach((v, j) => {
    if (j === idx) return;
    for (const key of ['from', 'to'] as const) {
      const e = v[key];
      const isEnd = near(e, A) || near(e, B);
      if (!isEnd && !onInterior(e, A, B)) continue;
      if (parallel(w, v)) {
        if (isEnd) {
          const pt: Point = [...e];
          if (!jogs.some((q) => near(q, pt))) {
            jogs.push(pt);
            stubs.push({ from: pt, to: add(pt), thickness: v.thickness });
          }
        }
        continue;
      }
      const old: Point = [...e];
      v[key] = add(old);
      if (key === 'from' && v.openings?.length) { // `at` is measured from `from`, so keep openings where they were
        const { u } = wallFrame({ from: old, to: v.to });
        const shift = delta[0] * u[0] + delta[1] * u[1];
        const L = wallFrame(v).L;
        v.openings = v.openings.map((o) => ({ ...o, at: o.at - shift })).filter((o) => o.at >= 0 && o.at + o.width <= L + 1e-6);
      } else if (v.openings?.length) {
        const L = wallFrame(v).L;
        v.openings = v.openings.filter((o) => o.at >= 0 && o.at + o.width <= L + 1e-6);
      }
    }
  });
  w.from = add(A);
  w.to = add(B);
  out.walls.push(...stubs);
  dropCoveredOpenings(out, idx);

  const mapPoly = (poly: Point[]) => {
    const res: Point[] = [];
    poly.forEach((p, i) => {
      const jog = jogs.find((q) => near(q, p));
      if (jog) {
        const prev = poly[(i + poly.length - 1) % poly.length];
        const prevOnLine = distToSegment(prev, A, B) < TOL || Math.abs((prev[0] - A[0]) * wallFrame(w).n[0] + (prev[1] - A[1]) * wallFrame(w).n[1]) < TOL;
        if (prevOnLine) res.push(p, add(p)); else res.push(add(p), p);
      } else if (near(p, A) || near(p, B) || onInterior(p, A, B)) res.push(add(p));
      else res.push(p);
    });
    return res;
  };
  out.outline = mapPoly(out.outline!);
  for (const r of out.rooms ?? []) {
    if (r.polygon) r.polygon = mapPoly(r.polygon);
    delete r.area;
  }
  return out as P;
}

/** True for walls that run along the floor outline (the building envelope): they cannot be removed. */
export function isExterior(plan: PlanDraft, idx: number) {
  const w = plan.walls[idx], ring = plan.outline;
  if (!w || !ring?.length) return false;
  const tol = Math.max(1, w.thickness / 3);
  const onOutline = (p: Point) => ring.some((a, i) => distToSegment(p, a, ring[(i + 1) % ring.length]) < tol);
  const mid: Point = [(w.from[0] + w.to[0]) / 2, (w.from[1] + w.to[1]) / 2];
  return onOutline(w.from) && onOutline(w.to) && onOutline(mid);
}

/** Removes wall `idx` (its doors and windows go with it). The floor outline and room polygons are left as they are. */
export function deleteWall<P extends PlanDraft>(plan: P, idx: number): P {
  if (isExterior(plan, idx)) return plan; // the building envelope stays
  const out: PlanDraft = structuredClone(plan);
  out.walls.splice(idx, 1);
  return syncRooms(out) as P;
}

/** Points a new wall should snap to: wall ends and the edges of doors and windows (to be able to close an opening). */
export function cornerPoints(plan: PlanDraft) {
  const pts: Point[] = [];
  for (const w of plan.walls) {
    pts.push(w.from, w.to);
    if (!w.openings?.length) continue;
    const { u } = wallFrame(w);
    for (const o of w.openings) for (const t of [o.at, o.at + o.width]) pts.push([w.from[0] + u[0] * t, w.from[1] + u[1] * t]);
  }
  return pts;
}

/**
 * Snaps a pointer position: onto an existing wall end (within `reach`), else onto a wall's centre line, else to a grid.
 * With `from` set (a wall being drawn) the direction is locked to the nearest axis unless `free`.
 */
export function snapPoint(plan: PlanDraft, p: Point, { grid, reach, from = null, free = false }: { grid: number; reach: number; from?: Point | null; free?: boolean }): Point {
  const roundTo = (v: number) => Math.round(v / grid) * grid;
  let q: Point = [roundTo(p[0]), roundTo(p[1])];
  let best = reach, hitPt: Point | null = null;
  for (const e of cornerPoints(plan)) {
    const d = len(sub(e, p));
    if (d < best) { best = d; hitPt = [...e]; }
  }
  if (!hitPt) { // no corner nearby: stick to a wall line when close to one
    let bestLine = reach * 0.8;
    for (const w of plan.walls) {
      const d = distToSegment(p, w.from, w.to);
      if (d < bestLine) {
        const { u } = wallFrame(w);
        bestLine = d;
        const along = (p[0] - w.from[0]) * u[0] + (p[1] - w.from[1]) * u[1];
        hitPt = [w.from[0] + u[0] * roundTo(along), w.from[1] + u[1] * roundTo(along)];
      }
    }
  }
  if (hitPt) q = hitPt;
  if (from && !free) {
    const dx = Math.abs(q[0] - from[0]), dy = Math.abs(q[1] - from[1]);
    q = dx >= dy ? [q[0], from[1]] : [from[0], q[1]];
  }
  return q;
}

/** Adds a straight wall of the given thickness (plan units). */
export function addWall<P extends PlanDraft>(plan: P, from: Point, to: Point, thickness: number): P {
  const out: PlanDraft = structuredClone(plan);
  out.walls.push({ from: [...from], to: [...to], thickness });
  dropCoveredOpenings(out, out.walls.length - 1);
  return syncRooms(out) as P;
}

const cross = (a: Point, b: Point, c: Point) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

/** Minimum distance between segments ab and cd. */
function segDist(a: Point, b: Point, c: Point, d: Point) {
  if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return 0; // they cross
  return Math.min(distToSegment(a, c, d), distToSegment(b, c, d), distToSegment(c, a, b), distToSegment(d, a, b));
}

/**
 * Removes the doors and windows of the other walls that the wall `idx` now covers, so its surface is not
 * crossed by a stray door frame. Works in place on `plan` (already a private copy).
 */
function dropCoveredOpenings(plan: PlanDraft, idx: number) {
  const w = plan.walls[idx];
  plan.walls.forEach((v, j) => {
    if (j === idx || !v.openings?.length) return;
    const { u } = wallFrame(v);
    v.openings = v.openings.filter((o) => {
      const a: Point = [v.from[0] + u[0] * o.at, v.from[1] + u[1] * o.at];
      const b: Point = [v.from[0] + u[0] * (o.at + o.width), v.from[1] + u[1] * (o.at + o.width)];
      return segDist(a, b, w.from, w.to) >= (w.thickness + (o.thickness ?? v.thickness)) / 2 - 0.5;
    });
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Rooms follow the walls: after adding or removing a wall the closed regions are recomputed from the wall centre lines
// and matched with the existing rooms (merged, split or new).

const polyAreaSigned = (p: Point[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + (a[0] * b[1] - b[0] * a[1]); }, 0) / 2;

/** Closed regions bounded by the walls (centre-line polygons). Dead-end walls are ignored. */
export function wallFaces(plan: PlanDraft, tol = 1) {
  const verts: Point[] = [];
  const vid = (p: Point) => {
    let i = verts.findIndex((q) => near2(p, q, tol));
    if (i < 0) { verts.push([p[0], p[1]]); i = verts.length - 1; }
    return i;
  };
  const segs = plan.walls.map((w): [Point, Point] => [w.from, w.to]);
  const edges = new Set<string>();
  segs.forEach(([a, b], i) => {
    const ts: number[] = [0, 1];
    const d = sub(b, a), L2 = d[0] * d[0] + d[1] * d[1];
    segs.forEach(([c, e], j) => {
      if (i === j) return;
      for (const p of [c, e]) if (distToSegment(p, a, b) < tol) ts.push(((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / L2);
      if (cross(a, b, c) * cross(a, b, e) < 0 && cross(c, e, a) * cross(c, e, b) < 0) { // proper crossing
        const k = cross(c, e, a) / (cross(c, e, a) - cross(c, e, b));
        ts.push(k);
      }
    });
    const sorted = [...new Set(ts.map((t) => Math.min(1, Math.max(0, t))))].sort((p, q) => p - q);
    for (let k = 0; k + 1 < sorted.length; k++) {
      const p: Point = [a[0] + d[0] * sorted[k], a[1] + d[1] * sorted[k]];
      const q: Point = [a[0] + d[0] * sorted[k + 1], a[1] + d[1] * sorted[k + 1]];
      const u = vid(p), v = vid(q);
      if (u !== v) edges.add(u < v ? `${u},${v}` : `${v},${u}`);
    }
  });
  const adj = new Map<number, Set<number>>();
  for (const e of edges) {
    const [u, v] = e.split(',').map(Number);
    (adj.get(u) ?? adj.set(u, new Set()).get(u))!.add(v);
    (adj.get(v) ?? adj.set(v, new Set()).get(v))!.add(u);
  }
  for (let again = true; again;) { // prune dead ends
    again = false;
    for (const [u, ns] of adj) if (ns.size < 2) { for (const v of ns) adj.get(v)?.delete(u); adj.delete(u); again = true; }
  }
  const order = new Map<number, number[]>();
  for (const [u, ns] of adj) order.set(u, [...ns].sort((a, b) => Math.atan2(verts[a][1] - verts[u][1], verts[a][0] - verts[u][0]) - Math.atan2(verts[b][1] - verts[u][1], verts[b][0] - verts[u][0])));
  const seen = new Set<string>();
  const faces: Point[][] = [];
  for (const [u0, ns] of order) {
    for (const v0 of ns) {
      if (seen.has(`${u0},${v0}`)) continue;
      const ring: Point[] = [];
      let u = u0, v = v0;
      for (let guard = 0; guard < 10000 && !seen.has(`${u},${v}`); guard++) {
        seen.add(`${u},${v}`);
        ring.push(verts[u]);
        const around = order.get(v)!;
        const i = around.indexOf(u);
        const w = around[(i + around.length - 1) % around.length];
        u = v; v = w;
      }
      if (ring.length >= 3 && polyAreaSigned(ring) > 1e-6) faces.push(simplify(ring)); // positive = interior with this traversal
    }
  }
  return faces;
}

const near2 = (a: Point, b: Point, tol: number) => Math.hypot(a[0] - b[0], a[1] - b[1]) < tol;

/** Drops vertices that lie on a straight line between their neighbours. */
function simplify(ring: Point[]) {
  return ring.filter((p, i) => {
    const a = ring[(i + ring.length - 1) % ring.length], b = ring[(i + 1) % ring.length];
    return Math.abs(cross(a, p, b)) > 1e-6 * Math.max(1, len(sub(a, b)));
  });
}

/** Point inside a polygon, as a fallback spawn: the polygon centroid if it is inside, else a scanline midpoint. */
function pointInside(poly: Point[]) {
  const inside = (p: Point) => {
    let v = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const A = poly[i], B = poly[j];
      if (A[1] > p[1] !== B[1] > p[1] && p[0] < ((B[0] - A[0]) * (p[1] - A[1])) / (B[1] - A[1]) + A[0]) v = !v;
    }
    return v;
  };
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  const c: Point = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
  if (inside(c)) return { inside, c };
  for (let k = 1; k < 40; k++) for (const f of [k / 40]) {
    const p: Point = [Math.min(...xs) + (Math.max(...xs) - Math.min(...xs)) * f, c[1]];
    if (inside(p)) return { inside, c: p };
  }
  return { inside, c };
}

/**
 * Updates `plan.rooms` so they match the closed regions of the walls. A region that swallows several rooms becomes one
 * room (the names are joined, biggest first), a region of a room that was split keeps the biggest part's name and the
 * others are new "Estancia N"; regions that did not change keep their room exactly as it was.
 * Returns the plan untouched when it has no room polygons or uses explicit `roomZones`.
 */
export function syncRooms<P extends PlanDraft>(plan: P): P {
  const allRooms = plan.rooms ?? [];
  if (!allRooms.length || plan.roomZones?.length || allRooms.some((r) => !r.polygon)) return plan;
  const rooms = allRooms as PolyRoom[];
  const faces = wallFaces(plan, Math.max(1, Math.min(...plan.walls.map((w) => w.thickness)) / 4));
  if (!faces.length) return plan;
  const insides = faces.map(pointInside);
  const areas = faces.map((f) => Math.abs(polyAreaSigned(f)));

  // each old room goes to the face holding most of its sample points
  const home = rooms.map((r) => {
    const probe = pointInside(r.polygon);
    const xs = r.polygon.map((p) => p[0]), ys = r.polygon.map((p) => p[1]);
    const votes = faces.map(() => 0);
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) {
      const p: Point = [Math.min(...xs) + ((Math.max(...xs) - Math.min(...xs)) * i) / 12, Math.min(...ys) + ((Math.max(...ys) - Math.min(...ys)) * j) / 12];
      if (!probe.inside(p)) continue;
      const f = insides.findIndex((q) => q.inside(p));
      if (f >= 0) votes[f]++;
    }
    const best = Math.max(...votes);
    return best > 0 ? votes.indexOf(best) : -1;
  });

  const out: PlanDraft = structuredClone(plan);
  let nextId = Math.max(...rooms.map((r) => Number(r.id) || 0)) + 1, nameN = 1;
  const taken = new Set(rooms.map((r) => r.name));
  const result: PolyRoom[] = [];
  faces.forEach((face, f) => {
    const mine = rooms.filter((_, i) => home[i] === f).sort((a, b) => polyAreaSigned(b.polygon) - polyAreaSigned(a.polygon));
    const area = areas[f];
    if (!mine.length) {
      while (taken.has(`Estancia ${nameN}`)) nameN++;
      const name = `Estancia ${nameN}`;
      taken.add(name);
      const c = insides[f].c;
      result.push({ id: nextId++, name, description: '', polygon: face, spawn: { x: Math.round(c[0]), y: Math.round(c[1]), yaw: 0 } });
      return;
    }
    const lead = structuredClone(mine[0]);
    if (mine.length === 1 && Math.abs(Math.abs(polyAreaSigned(lead.polygon)) - area) <= area * 0.01) { result.push(lead); return; } // unchanged
    lead.polygon = face;
    delete lead.area;
    if (mine.length > 1) lead.name = mine.map((r) => r.name).join(' + ');
    if (!lead.spawn || !insides[f].inside([lead.spawn.x, lead.spawn.y])) lead.spawn = { yaw: 0, ...(lead.spawn as Partial<Room['spawn']>), x: Math.round(insides[f].c[0]), y: Math.round(insides[f].c[1]) };
    result.push(lead);
  });
  out.rooms = result.sort((a, b) => rooms.findIndex((r) => r.id === a.id) - rooms.findIndex((r) => r.id === b.id) || 0);
  if (!out.rooms.some((r) => r.id === out.startRoom)) out.startRoom = out.rooms[0].id;
  if (!out.rooms.some((r) => r.id === out.defaultRoom)) out.defaultRoom = out.rooms[0].id;
  return out as P;
}

/**
 * Splits every wall into sections at the points where other walls meet or cross it, so that each section can be
 * selected, moved or demolished on its own. The geometry does not change; doors and windows stay where they are
 * (one that would straddle a cut is dropped, which does not happen with real plans).
 */
export function splitWalls<P extends PlanDraft>(plan: P, tol = 1): P {
  const out: PlanDraft = structuredClone(plan);
  const walls: Wall[] = [];
  out.walls.forEach((w, i) => {
    const { L, u } = wallFrame(w);
    const cuts: number[] = [];
    out.walls.forEach((v, j) => {
      if (i === j) return;
      for (const p of [v.from, v.to]) {
        const d = distToSegment(p, w.from, w.to);
        const t = (p[0] - w.from[0]) * u[0] + (p[1] - w.from[1]) * u[1];
        if (d < tol && t > tol && t < L - tol) cuts.push(t);
      }
      if (cross(w.from, w.to, v.from) * cross(w.from, w.to, v.to) < 0 && cross(v.from, v.to, w.from) * cross(v.from, v.to, w.to) < 0) {
        const k = cross(v.from, v.to, w.from) / (cross(v.from, v.to, w.from) - cross(v.from, v.to, w.to));
        cuts.push(k * L);
      }
    });
    const stops = [0, ...[...new Set(cuts.map((t) => Math.round(t * 100) / 100))].sort((a, b) => a - b), L];
    const merged = stops.filter((t, k) => k === 0 || t - stops[k - 1] > tol);
    if (merged[merged.length - 1] !== L) merged[merged.length - 1] = L;
    for (let k = 0; k + 1 < merged.length; k++) {
      const s = merged[k], e = merged[k + 1];
      const at = (t: number): Point => (t === L ? [...w.to] : t === 0 ? [...w.from] : [w.from[0] + u[0] * t, w.from[1] + u[1] * t]);
      const piece = { ...structuredClone(w), from: at(s), to: at(e) };
      const ops = (w.openings ?? []).filter((o) => o.at >= s - 1e-6 && o.at + o.width <= e + 1e-6).map((o) => ({ ...o, at: o.at - s }));
      if (ops.length) piece.openings = ops; else delete piece.openings;
      walls.push(piece);
    }
  });
  out.walls = walls;
  return out as P;
}
