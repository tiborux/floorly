// @ts-check
// Traces a floor plan from a picture of it (the usual black-wall drawings of property listings).
// Pure: it takes grey pixels and returns plan JSON, so it can run in the browser and in tests.
//
// How it works: walls are the only thick dark strokes, so thin ink (text, dimension lines, door arcs) is erased by an
// erosion; what is left are vertical and horizontal bars. Collinear bars are joined and the gaps between them become
// doors or windows (a window has thin glass lines inside the gap, a door does not). The scale comes from the total
// width the listing prints on the drawing. Rooms are then recomputed from the walls.
import { syncRooms } from './edit.js';
import { entryRoom } from './plan.js';

/** @typedef {[number, number]} Pt */
/** @typedef {{text: string, x0: number, y0: number, x1: number, y1: number}} Word */

const DARK = 160; // the listing watermark washes walls out to ~125, but never down to its own ~200 on white
const WINDOW_INK = 0.6; // share of a gap with ink across it before a window is bridged to the wall it meets
const DOOR_SWING = 8; // ink beside an opening (in gap lengths) above which an outer opening is a door, not a window

/** @param {Uint8Array} dark @param {number} W @param {number} H */
function wallThickness(dark, W, H) {
  const hist = new Uint32Array(64);
  const count = (/** @type {number} */ len) => { if (len >= 5 && len < 64) hist[len]++; };
  for (let y = 0; y < H; y++) {
    let run = 0;
    for (let x = 0; x <= W; x++) {
      if (x < W && dark[y * W + x]) run++; else { count(run); run = 0; }
    }
  }
  for (let x = 0; x < W; x++) {
    let run = 0;
    for (let y = 0; y <= H; y++) {
      if (y < H && dark[y * W + x]) run++; else { count(run); run = 0; }
    }
  }
  let best = 5;
  for (let l = 6; l < 64; l++) if (hist[l] + hist[l - 1] * 0.5 + hist[l + 1 < 64 ? l + 1 : l] * 0.5 > hist[best] + hist[best - 1] * 0.5 + hist[best + 1] * 0.5) best = l;
  return best;
}

/**
 * Bars of dark pixels at least `k` thick across and `minLen` long along. `vertical` bars are thick in x.
 * @returns {{c: number, a0: number, a1: number}[]} centre line across, extent along
 */
function bars(/** @type {Uint8Array} */ dark, /** @type {number} */ W, /** @type {number} */ H, /** @type {number} */ k, /** @type {number} */ T, /** @type {number} */ minLen, /** @type {boolean} */ vertical) {
  const across = vertical ? W : H, along = vertical ? H : W;
  const at = (/** @type {number} */ u, /** @type {number} */ v) => (vertical ? dark[v * W + u] : dark[u * W + v]);
  /** @type {{u: number, a0: number, a1: number}[]} */ const cores = [];
  for (let u = 0; u + k <= across; u++) {
    let run = 0;
    for (let v = 0; v <= along; v++) {
      let ok = false;
      if (v < along) { ok = true; for (let d = 0; d < k; d++) if (!at(u + d, v)) { ok = false; break; } }
      if (ok) run++;
      else { if (run >= minLen) cores.push({ u, a0: v - run, a1: v - 1 }); run = 0; }
    }
  }
  /** @type {{u0: number, u1: number, a0: number, a1: number}[]} */ const groups = [];
  for (const c of cores) {
    const tol = T * 0.3; // the columns of one wall start and end together
    const g = groups.find((q) => c.u - q.u1 <= 1 && Math.abs(c.a0 - q.a0) <= tol && Math.abs(c.a1 - q.a1) <= tol);
    if (g) { g.u1 = c.u; g.a0 = Math.min(g.a0, c.a0); g.a1 = Math.max(g.a1, c.a1); } else groups.push({ u0: c.u, u1: c.u, a0: c.a0, a1: c.a1 });
  }
  return groups
    .filter((g) => g.u1 - g.u0 + 1 <= T * 0.9) // wider than a wall: a column or a shaft
    .map((g) => ({ c: (g.u0 + g.u1 + k - 1) / 2, a0: g.a0, a1: g.a1 }));
}

/** Joins bars lying on the same line; the gaps between them (up to `maxGap`) are kept as openings. */
function lines(/** @type {{c: number, a0: number, a1: number}[]} */ list, /** @type {number} */ T, /** @type {number} */ maxGap) {
  /** @type {{c: number, parts: [number, number][]}[]} */ const out = [];
  for (const b of [...list].sort((p, q) => p.c - q.c)) {
    const l = out.find((q) => Math.abs(q.c - b.c) <= T * 0.6);
    if (l) { l.parts.push([b.a0, b.a1]); l.c = (l.c * (l.parts.length - 1) + b.c) / l.parts.length; } else out.push({ c: b.c, parts: [[b.a0, b.a1]] });
  }
  /** @type {{c: number, a0: number, a1: number, gaps: [number, number][]}[]} */ const walls = [];
  for (const l of out) {
    l.parts.sort((p, q) => p[0] - q[0]);
    let cur = { c: l.c, a0: l.parts[0][0], a1: l.parts[0][1], gaps: /** @type {[number, number][]} */ ([]) };
    for (const [s, e] of l.parts.slice(1)) {
      if (s <= cur.a1 + 1) cur.a1 = Math.max(cur.a1, e);
      else if (s - cur.a1 <= maxGap) { cur.gaps.push([cur.a1 + 1, s - 1]); cur.a1 = e; } else { walls.push(cur); cur = { c: l.c, a0: s, a1: e, gaps: [] }; }
    }
    walls.push(cur);
  }
  return walls;
}

/**
 * @param {{gray: Uint8Array | Uint8ClampedArray, width: number, height: number}} img
 * @param {{widthM?: number, cmPerPx?: number, title?: string, words?: Word[]}} opts widthM: overall width printed on the drawing, in metres;
 *   cmPerPx: the scale measured on the picture (two points a known distance apart), which wins over widthM;
 *   words: text read from the picture (OCR), in image pixels, used to name the rooms and take their listed area
 * @returns {any} plan JSON (schema v1)
 */
export function traceImage(img, { widthM, cmPerPx, title = 'Plano importado', words = [] }) {
  const { gray, width: W, height: H } = img;
  const dark = new Uint8Array(W * H);
  for (let i = 0; i < dark.length; i++) dark[i] = gray[i] < DARK ? 1 : 0;

  const T = wallThickness(dark, W, H);
  const k = Math.max(3, Math.round(T * 0.75));
  const minLen = Math.round(T * 0.9);
  const rawV = bars(dark, W, H, k, T, minLen, true);
  const rawH = bars(dark, W, H, k, T, minLen, false);
  if (rawV.length + rawH.length < 4) throw new Error('No se han encontrado muros en la imagen.');

  // scale: the printed width spans the outer faces of the outermost walls
  const xs = [...rawV.map((b) => b.c), ...rawH.flatMap((b) => [b.a0, b.a1])];
  const outerPx = Math.max(...xs) - Math.min(...xs) + T;
  const cm = cmPerPx ?? ((widthM ?? 0) * 100) / outerPx; // cm per pixel
  if (!(cm > 0 && isFinite(cm))) throw new Error('Falta la escala del plano.');
  const maxGap = 450 / cm; // a wide window or a passage

  const vert = lines(rawV, T, maxGap), hori = lines(rawH, T, maxGap);

  // snap the ends of every wall to the wall it meets
  const snapEnd = (/** @type {number} */ v, /** @type {number[]} */ candidates) => {
    let best = v, d = T * 1.2;
    for (const c of candidates) if (Math.abs(c - v) < d) { d = Math.abs(c - v); best = c; }
    return best;
  };
  const hY = hori.map((w) => w.c), vX = vert.map((w) => w.c);
  for (const w of vert) { w.a0 = snapEnd(w.a0, hY); w.a1 = snapEnd(w.a1, hY); }
  for (const w of hori) { w.a0 = snapEnd(w.a0, vX); w.a1 = snapEnd(w.a1, vX); }

  // coordinates closer than a wall thickness are the same line (a wall and the one it meets, a step of a few cm)
  const cluster = (/** @type {number[]} */ values) => {
    const sorted = [...values].sort((a, b) => a - b);
    /** @type {number[][]} */ const groups = [];
    for (const v of sorted) {
      const g = groups[groups.length - 1];
      if (g && v - g[g.length - 1] <= T) g.push(v); else groups.push([v]);
    }
    const mean = groups.map((g) => g.reduce((a, b) => a + b, 0) / g.length);
    return (/** @type {number} */ v) => mean[groups.findIndex((g) => v >= g[0] && v <= g[g.length - 1])] ?? v;
  };
  const fx = cluster([...vert.map((w) => w.c), ...hori.flatMap((w) => [w.a0, w.a1])]);
  const fy = cluster([...hori.map((w) => w.c), ...vert.flatMap((w) => [w.a0, w.a1])]);
  for (const w of vert) { w.c = fx(w.c); w.a0 = fy(w.a0); w.a1 = fy(w.a1); }
  for (const w of hori) { w.c = fy(w.c); w.a0 = fx(w.a0); w.a1 = fx(w.a1); }

  const ox = Math.min(...vert.map((w) => w.c), ...hori.map((w) => w.a0));
  const oy = Math.min(...hori.map((w) => w.c), ...vert.map((w) => w.a0));

  /** Share of the gap length that has ink across the wall's thickness (glass lines of a window). */
  const inked = (/** @type {{c: number}} */ w, /** @type {[number, number]} */ g, /** @type {boolean} */ vertical) => {
    let hit = 0, n = 0;
    for (let a = g[0]; a <= g[1]; a++) {
      n++;
      for (let d = -Math.round(T / 2); d <= Math.round(T / 2); d++) {
        const x = Math.round(vertical ? w.c + d : a), y = Math.round(vertical ? a : w.c + d);
        if (x >= 0 && x < W && y >= 0 && y < H && dark[y * W + x]) { hit++; break; }
      }
    }
    return n ? hit / n : 0;
  };

  /** Ink beside the gap, in gap lengths: a door leaf and its swing arc leave a lot, a window almost none. */
  const swing = (/** @type {{c: number}} */ w, /** @type {[number, number]} */ g, /** @type {boolean} */ vertical) => {
    const len = g[1] - g[0] + 1;
    let best = 0;
    for (const side of [-1, 1]) {
      let n = 0;
      for (let a = g[0]; a <= g[1]; a++) {
        for (let d = Math.round(T / 2) + 2; d <= Math.min(len, 130 / cm); d++) { // a door leaf and its arc stay within ~1.3 m
          const x = Math.round(vertical ? w.c + side * d : a), y = Math.round(vertical ? a : w.c + side * d);
          if (x >= 0 && x < W && y >= 0 && y < H && dark[y * W + x]) n++;
        }
      }
      best = Math.max(best, n / len);
    }
    return best;
  };

  /** Share of the gap where the ink is much thicker than a wall (a column or shaft beside the wall, not an opening). */
  const blocky = (/** @type {{c: number}} */ w, /** @type {[number, number]} */ g, /** @type {boolean} */ vertical) => {
    let hit = 0, n = 0;
    for (let a = g[0]; a <= g[1]; a++) {
      n++;
      let run = 0, best = 0;
      for (let d = -T * 2; d <= T * 2; d++) {
        const x = Math.round(vertical ? w.c + d : a), y = Math.round(vertical ? a : w.c + d);
        if (x >= 0 && x < W && y >= 0 && y < H && dark[y * W + x]) { run++; best = Math.max(best, run); } else run = 0;
      }
      if (best >= T * 1.3) hit++;
    }
    return n ? hit / n : 0;
  };

  // a window right at a corner can leave no wall stub to join it: extend walls across ink-filled gaps to the wall they meet
  /** @param {typeof vert} list @param {typeof vert} across @param {boolean} vertical */
  const bridge = (list, across, vertical) => {
    for (const w of list) {
      const crossing = across.filter((v) => v.a0 - T <= w.c && w.c <= v.a1 + T);
      const before = crossing.filter((v) => v.c < w.a0 - T && w.a0 - v.c <= maxGap).sort((p, q) => q.c - p.c)[0];
      if (before) {
        const span = /** @type {[number, number]} */ ([Math.round(before.c + T / 2) + 1, Math.round(w.a0) - 1]);
        if (inked(w, span, vertical) > WINDOW_INK) { w.gaps.unshift(span); w.a0 = before.c; }
      }
      const after = crossing.filter((v) => v.c > w.a1 + T && v.c - w.a1 <= maxGap).sort((p, q) => p.c - q.c)[0];
      if (after) {
        const span = /** @type {[number, number]} */ ([Math.round(w.a1) + 1, Math.round(after.c - T / 2) - 1]);
        if (inked(w, span, vertical) > WINDOW_INK) { w.gaps.push(span); w.a1 = after.c; }
      }
    }
  };
  bridge(hori, vert, false);
  bridge(vert, hori, true);

  /** Share of the gap where the wall is solid ink right through: not an opening, just a junction the bars missed. */
  const solid = (/** @type {{c: number}} */ w, /** @type {[number, number]} */ g, /** @type {boolean} */ vertical) => {
    let hit = 0, n = 0;
    const half = Math.round(T / 2) - 2;
    for (let a = g[0]; a <= g[1]; a++) {
      n++;
      let all = true;
      for (let d = -half; d <= half && all; d++) {
        const x = Math.round(vertical ? w.c + d : a), y = Math.round(vertical ? a : w.c + d);
        if (!(x >= 0 && x < W && y >= 0 && y < H && dark[y * W + x])) all = false;
      }
      if (all) hit++;
    }
    return n ? hit / n : 0;
  };

  const toCm = (/** @type {number} */ px, /** @type {number} */ o) => Math.round((px - o) * cm * 10) / 10;
  const thickness = Math.max(5, Math.round(T * cm));
  const make = (/** @type {typeof vert[number]} */ w, /** @type {boolean} */ vertical) => {
    const from = vertical ? [toCm(w.c, ox), toCm(w.a0, oy)] : [toCm(w.a0, ox), toCm(w.c, oy)];
    const to = vertical ? [toCm(w.c, ox), toCm(w.a1, oy)] : [toCm(w.a1, ox), toCm(w.c, oy)];
    const openings = w.gaps
      .filter((g) => blocky(w, g, vertical) < 0.5 && solid(w, g, vertical) < 0.6)
      .map((g) => ({ g, width: Math.round((g[1] - g[0] + 1) * cm), at: Math.round((g[0] - w.a0) * cm) }))
      .filter((o) => o.width >= 40)
      .map((o) => ({ type: swing(w, o.g, vertical) < DOOR_SWING ? 'window' : 'door', at: o.at, width: o.width }));
    return { from, to, thickness, ...(openings.length ? { openings } : {}) };
  };
  const walls = [...hori.map((w) => make(w, false)), ...vert.map((w) => make(w, true))].filter((w) => Math.hypot(w.to[0] - w.from[0], w.to[1] - w.from[1]) >= thickness * 2);

  // a wall that touches no other wall is a column, a counter or a stray mark
  const touches = (/** @type {Pt} */ p, /** @type {any} */ self) => walls.some((w) => w !== self && distToSeg(p, /** @type {Pt} */ (w.from), /** @type {Pt} */ (w.to)) <= thickness * 1.5);
  const kept = walls.filter((w) => touches(/** @type {Pt} */ (w.from), w) || touches(/** @type {Pt} */ (w.to), w));

  const outline = outlineOf(kept);

  // In these drawings doors and windows look alike (a double line between two dots), but a window is always in an
  // outer wall: openings in inner walls are doors.
  const onOutline = (/** @type {Pt} */ p) => outline.some((a, i) => distToSeg(p, /** @type {Pt} */ (a), /** @type {Pt} */ (outline[(i + 1) % outline.length])) <= thickness);
  for (const w of kept) {
    const exterior = onOutline(/** @type {Pt} */ ([(w.from[0] + w.to[0]) / 2, (w.from[1] + w.to[1]) / 2]));
    if (!exterior) for (const o of w.openings ?? []) o.type = 'door';
  }
  const rooms = [{ id: 0, name: 'Estancia', description: '', polygon: outline, spawn: { x: Math.round((outline[0][0] + outline[2][0]) / 2), y: Math.round((outline[0][1] + outline[2][1]) / 2), yaw: 0 } }];
  const plan = syncRooms({
    schemaVersion: 1,
    id: 'importado',
    title,
    subtitle: `Plano trazado desde una imagen: ${(Math.round(Math.max(...outline.map((p) => p[0])) + thickness) / 100).toString().replace('.', ',')} m de ancho. Revisa muros, huecos y nombres con el lápiz.`,
    infoTitle: 'Importado de una imagen',
    info: ['Unidades: centímetros', 'Trazado automático: conviene revisarlo'],
    unitCm: 1,
    height: 2.5,
    outline,
    walls: kept,
    rooms,
    defaultRoom: 0,
    startRoom: 0,
    furniture: [],
  });
  labelRooms(plan, words, (x, y) => [toCm(x, ox), toCm(y, oy)]);
  const first = plan.rooms[0];
  plan.defaultRoom = first.id;
  plan.startRoom = (entryRoom(plan.rooms) ?? first).id;
  return plan;
}

/** Outer boundary of the dwelling: flood-fills the cells of the wall grid from outside and traces what is not reached. */
function outlineOf(/** @type {any[]} */ walls) {
  const xs = [...new Set(walls.flatMap((w) => [w.from[0], w.to[0]]).map((v) => Math.round(v * 10) / 10))].sort((a, b) => a - b);
  const ys = [...new Set(walls.flatMap((w) => [w.from[1], w.to[1]]).map((v) => Math.round(v * 10) / 10))].sort((a, b) => a - b);
  const near = (/** @type {number[]} */ arr, /** @type {number} */ v) => arr.findIndex((a) => Math.abs(a - v) < 1.5);
  const nx = xs.length - 1, ny = ys.length - 1;
  // wallV[i][j]: wall on the vertical grid line i between rows j (cell j is between ys[j] and ys[j+1])
  const wallV = Array.from({ length: xs.length }, () => new Array(ny).fill(false));
  const wallH = Array.from({ length: ys.length }, () => new Array(nx).fill(false));
  for (const w of walls) {
    const [a, b] = w.from, [c, d] = w.to;
    if (Math.abs(a - c) < 1.5) {
      const i = near(xs, a), j0 = near(ys, Math.min(b, d)), j1 = near(ys, Math.max(b, d));
      for (let j = j0; j < j1; j++) if (i >= 0 && j >= 0) wallV[i][j] = true;
    } else {
      const j = near(ys, b), i0 = near(xs, Math.min(a, c)), i1 = near(xs, Math.max(a, c));
      for (let i = i0; i < i1; i++) if (j >= 0 && i >= 0) wallH[j][i] = true;
    }
  }
  // cells -1..nx / -1..ny, the ring around the grid being outside
  const outside = new Set(), key = (/** @type {number} */ i, /** @type {number} */ j) => `${i},${j}`;
  const queue = [[-1, -1]];
  outside.add(key(-1, -1));
  while (queue.length) {
    const [i, j] = /** @type {number[]} */ (queue.pop());
    const row = j >= 0 && j < ny, col = i >= 0 && i < nx;
    const moves = [
      [i + 1, j, row && i + 1 >= 0 && i + 1 <= nx && wallV[i + 1][j]],
      [i - 1, j, row && i >= 0 && i <= nx && wallV[i][j]],
      [i, j + 1, col && j + 1 >= 0 && j + 1 <= ny && wallH[j + 1][i]],
      [i, j - 1, col && j >= 0 && j <= ny && wallH[j][i]],
    ];
    for (const [a, b, blocked] of moves) {
      if (blocked || a < -1 || a > nx || b < -1 || b > ny || outside.has(key(a, b))) continue;
      outside.add(key(a, b));
      queue.push([a, b]);
    }
  }
  const inside = (/** @type {number} */ i, /** @type {number} */ j) => i >= 0 && i < nx && j >= 0 && j < ny && !outside.has(key(i, j));
  // boundary edges between inside and not-inside cells, oriented with the inside on the left
  /** @type {Map<string, Pt[]>} */ const next = new Map();
  const add = (/** @type {Pt} */ p, /** @type {Pt} */ q) => { const k = `${p}`; (next.get(k) ?? next.set(k, []).get(k))?.push(q); };
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
    if (!inside(i, j)) continue;
    const x0 = xs[i], x1 = xs[i + 1], y0 = ys[j], y1 = ys[j + 1];
    if (!inside(i, j - 1)) add([x0, y0], [x1, y0]);
    if (!inside(i + 1, j)) add([x1, y0], [x1, y1]);
    if (!inside(i, j + 1)) add([x1, y1], [x0, y1]);
    if (!inside(i - 1, j)) add([x0, y1], [x0, y0]);
  }
  if (!next.size) return [[xs[0], ys[0]], [xs[nx], ys[0]], [xs[nx], ys[ny]], [xs[0], ys[ny]]];
  /** @type {Pt[]} */ let best = [];
  const used = new Set();
  for (const [startKey, outs] of next) {
    if (used.has(startKey)) continue;
    const start = /** @type {Pt} */ (startKey.split(',').map(Number));
    /** @type {Pt[]} */ const ring = [start];
    let cur = start, guard = 0;
    used.add(startKey);
    while (guard++ < 10000) {
      const options = next.get(`${cur}`) ?? outs;
      const to = options[0];
      if (!to || `${to}` === startKey) break;
      ring.push(to);
      used.add(`${to}`);
      cur = to;
    }
    if (ring.length > best.length) best = ring;
  }
  // drop collinear points
  return best.filter((p, i) => {
    const a = best[(i + best.length - 1) % best.length], b = best[(i + 1) % best.length];
    return (p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0]) !== 0;
  });
}

function distToSeg(/** @type {Pt} */ p, /** @type {Pt} */ a, /** @type {Pt} */ b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
  const t = L2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2)) : 0;
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

const ROOM_NAMES = {
  salon: 'Salón', dormitorio: 'Dormitorio', cocina: 'Cocina', bano: 'Baño', aseo: 'Aseo', pasillo: 'Pasillo', despensa: 'Despensa',
  recibidor: 'Recibidor', trastero: 'Trastero', terraza: 'Terraza', galeria: 'Galería', vestidor: 'Vestidor', habitacion: 'Habitación',
  hall: 'Hall', comedor: 'Comedor', lavadero: 'Lavadero', distribuidor: 'Distribuidor', entrada: 'Entrada', estudio: 'Estudio',
  despacho: 'Despacho', balcon: 'Balcón', patio: 'Patio', armario: 'Armario', vestibulo: 'Vestíbulo', sala: 'Sala', office: 'Office',
};

const fold = (/** @type {string} */ t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '');

function distance(/** @type {string} */ a, /** @type {string} */ b) {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}

/** The room name a word spells (tolerating a misread letter), or null. */
function roomName(/** @type {string} */ text) {
  const w = fold(text);
  if (w.length < 4) return null;
  let best = null, bestD = Infinity;
  for (const key of Object.keys(ROOM_NAMES)) {
    const d = distance(w, key);
    if (d <= Math.floor(key.length / 3) && d < bestD) { best = key; bestD = d; }
  }
  return best ? /** @type {Record<string, string>} */ (ROOM_NAMES)[best] : null;
}

function inside(/** @type {Pt} */ p, /** @type {Pt[]} */ poly) {
  let v = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) v = !v;
  }
  return v;
}

/** Names the rooms after the labels printed inside them and takes the area they list ("11,7 m²"). */
function labelRooms(/** @type {any} */ plan, /** @type {Word[]} */ words, /** @type {(x: number, y: number) => Pt} */ toCm) {
  if (!words.length) return;
  const found = [];
  for (const room of plan.rooms) {
    if (!room.polygon) continue;
    const mine = words.filter((w) => inside(toCm((w.x0 + w.x1) / 2, (w.y0 + w.y1) / 2), room.polygon));
    const name = mine.map((w) => roomName(w.text)).find(Boolean);
    // an area is a number followed by "m²" (OCR reads the superscript as ², 2, ?, * or :); dimensions end in a plain "m" or "mx"
    const area = mine.find((n) => /^\d{1,3}[.,]\d{1,2}$/.test(n.text.trim()) && mine.some((m) => /^m[^x×X\s]$/.test(m.text.trim()) && m.x0 >= n.x1 - 3 && m.x0 - n.x1 < (n.y1 - n.y0) * 2.5 && Math.abs((m.y0 + m.y1) / 2 - (n.y0 + n.y1) / 2) < (n.y1 - n.y0)));
    const joined = mine.map((w) => /^(\d{1,3}[.,]\d{1,2})\s*m[^x×X\s]$/.exec(w.text.trim())).find(Boolean);
    const listed = area ? area.text.trim() : joined?.[1];
    found.push({ room, name: name ?? null, area: listed ? Number(listed.replace(',', '.')) : null });
  }
  const count = new Map();
  for (const f of found) if (f.name) count.set(f.name, (count.get(f.name) ?? 0) + 1);
  /** @type {Map<string, number>} */ const seen = new Map();
  const reading = (/** @type {any} */ r) => { const xs = r.polygon.map((/** @type {Pt} */ p) => p[0]), ys = r.polygon.map((/** @type {Pt} */ p) => p[1]); return [Math.min(...ys), Math.min(...xs)]; };
  for (const f of [...found].sort((a, b) => { const p = reading(a.room), q = reading(b.room); return p[0] - q[0] || p[1] - q[1]; })) {
    if (f.name) {
      const n = (seen.get(f.name) ?? 0) + 1;
      seen.set(f.name, n);
      f.room.name = (count.get(f.name) ?? 0) > 1 ? `${f.name} ${n}` : f.name;
      f.room.description = f.room.name;
    }
    if (f.area && f.area >= 0.5 && f.area <= 80) f.room.area = f.area;
  }
}
