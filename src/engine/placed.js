// @ts-check
// Draws catalog pieces (src/furniture) as simple volumes. Sizes come in centimetres; everything is converted to the
// plan's own units, so this must run with the plan's real scale (unlike the legacy 1.9 cm builders in furnish.js).
import * as T from 'three';
import { ctx, obs, rnd } from './ctx.js';
import { box, soft, cylinder } from './primitives.js';
import { mat, metal, black, clothtex } from './materials.js';
import { catalogItem, footprint, quarter } from '../furniture/index.js';

const COS = [1, 0, -1, 0], SIN = [0, 1, 0, -1];

/** Local frame of a piece: origin at its centre, +y is the front, units are centimetres. */
function frame(/** @type {any} */ it, /** @type {number} */ unitCm) {
  const q = quarter(it.rot), c = COS[q], s = SIN[q], k = 1 / unitCm;
  const at = (/** @type {number} */ lx, /** @type {number} */ ly) => [it.x + (lx * c - ly * s) * k, it.y + (lx * s + ly * c) * k];
  /** Axis-aligned plan rectangle of a local one. */
  const rect = (/** @type {number} */ lx, /** @type {number} */ ly, /** @type {number} */ w, /** @type {number} */ d) => {
    const [x0, y0] = at(lx, ly), [x1, y1] = at(lx + w, ly + d);
    return /** @type {[number, number, number, number]} */ ([Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)]);
  };
  // z and h are centimetres here
  const b = (/** @type {number} */ lx, /** @type {number} */ ly, /** @type {number} */ w, /** @type {number} */ d, /** @type {number} */ z, /** @type {number} */ h, /** @type {any} */ m) => box(...rect(lx, ly, w, d), z / 100, h / 100, m);
  const s_ = (/** @type {number} */ lx, /** @type {number} */ ly, /** @type {number} */ w, /** @type {number} */ d, /** @type {number} */ z, /** @type {number} */ h, /** @type {any} */ m, r = 0.01) => soft(...rect(lx, ly, w, d), z / 100, h / 100, m, r);
  return { b, s: s_, c: /** @type {[number, number]} */ ([it.x, it.y]), k };
}

const cloth = (/** @type {string} */ c) => mat(c, 0.95, 0, clothtex);

/** @type {Record<string, (f: ReturnType<typeof frame>, def: any, base: any) => void>} */
const kinds = {
  shelf({ b }, { w, d, h, params: p }, base) {
    const T = 2, full = ctx.detail !== 'low';
    b(-w / 2, -d / 2, w, 1, 0, h, base); // back
    b(-w / 2, -d / 2, T, d, 0, h, base);
    b(w / 2 - T, -d / 2, T, d, 0, h, base);
    b(-w / 2, -d / 2, w, d, h - T, T, base);
    b(-w / 2, -d / 2, w, d, 0, T, base);
    const inner = h - T;
    for (let r = 1; r < p.rows; r++) b(-w / 2, -d / 2, w, d, (r * inner) / p.rows, T, base);
    for (let c = 1; c < p.cols; c++) b(-w / 2 + (c * w) / p.cols - T / 2, -d / 2, T, d, 0, h, base);
    if (!full) return;
    const cw = w / p.cols, rh = inner / p.rows;
    for (let r = 0; r < p.rows; r++) {
      const z = r * rh + T;
      if (p.books) { // a row of books on some shelves
        if (rnd() < 0.35) continue;
        let x = -w / 2 + T + 1;
        while (x < w / 2 - T - 5) {
          const bw = 2 + rnd() * 2.5, bh = rh * (0.55 + rnd() * 0.35);
          b(x, -d / 2 + 3, bw, d - 6, z, bh, mat(['#b9a98c', '#60776d', '#a47769', '#ded6c9', '#66717f'][Math.floor(rnd() * 5)]));
          x += bw + 0.2;
        }
      } else {
        for (let c = 0; c < p.cols; c++) // some cubes hold a storage box
          if (rnd() < 0.3) b(-w / 2 + c * cw + T + 2, -d / 2 + 4, cw - 2 * T - 4, d - 6, z, rh * 0.6, mat(['#8a7a63', '#6d7f78', '#c3b9a6'][Math.floor(rnd() * 3)], 0.9));
      }
    }
  },

  cabinet({ b, s }, { w, d, h, color, params: p }, base) {
    const lh = p.legs ? 10 : 0, fd = 1.8, hd = 1.2, bodyH = h - lh; // front panel and handle stay inside the footprint
    const front = mat(color, 0.55);
    if (p.legs) for (const x of [-w / 2 + 4, w / 2 - 8]) for (const y of [-d / 2 + 4, d / 2 - 8]) b(x, y, 4, 4, 0, lh, black);
    b(-w / 2, -d / 2, w, d - fd - hd, lh, bodyH, base);
    const cw = w / p.cols, ch = bodyH / p.rows;
    for (let r = 0; r < p.rows; r++)
      for (let c = 0; c < p.cols; c++) {
        const x = -w / 2 + c * cw, z = lh + (p.rows - 1 - r) * ch;
        s(x + 0.3, d / 2 - fd - hd, cw - 0.6, fd, z + 0.3, ch - 0.6, front, 0.004);
        if (p.doors) b(c % 2 === 0 ? x + cw - 4 : x + 2.5, d / 2 - hd, 1.2, hd, z + ch * 0.4, Math.min(ch * 0.2, 30), metal);
        else b(x + cw / 2 - Math.min(8, cw / 3), d / 2 - hd, Math.min(16, (2 * cw) / 3), hd, z + ch - Math.min(6, ch / 3), 1.2, metal);
      }
  },

  bed({ b, s }, { w, d, h, color, params: p }, base) {
    const mw = w - 12, md = d - 14, my = -d / 2 + 7;
    s(-w / 2, -d / 2, w, d, 12, 16, base, 0.015);
    b(-w / 2, -d / 2, w, 5, 12, h - 12, base);
    for (const x of [-w / 2 + 2, w / 2 - 8]) for (const y of [-d / 2 + 2, d / 2 - 8]) b(x, y, 6, 6, 0, 12, base);
    s(-mw / 2, my, mw, md, 28, 22, mat('#efece6', 0.9), 0.04);
    s(-mw / 2 - 0.5, my + md * 0.3, mw + 1, md * 0.72, 49, 5, cloth(p?.duvet ?? '#c9d0cb'), 0.025);
    for (const side of [-1, 1]) s(side < 0 ? -mw / 2 + 4 : 4, my + 4, mw / 2 - 8, 26, 49, 10, cloth('#f5f2ec'), 0.04);
  },

  sofa({ b, s }, { w, d, h, color, params: p }, base) {
    const arm = Math.min(16, w * 0.12), back = d * 0.3, seats = p.seats;
    const fab = cloth(color);
    for (const x of [-w / 2 + 3, w / 2 - 7]) for (const y of [-d / 2 + 3, d / 2 - 7]) b(x, y, 4, 4, 0, 10, black);
    s(-w / 2, -d / 2, w, d, 10, 22, fab, 0.03);
    s(-w / 2 + arm, -d / 2, w - 2 * arm, back, 32, h - 32, fab, 0.03);
    for (const x of [-w / 2, w / 2 - arm]) s(x, -d / 2, arm, d, 10, 52, fab, 0.04);
    const sw = (w - 2 * arm) / seats;
    for (let i = 0; i < seats; i++) {
      const x = -w / 2 + arm + i * sw;
      s(x + 0.5, -d / 2 + back, sw - 1, d - back, 32, 14, cloth(color), 0.04);
      if (seats > 1 || w > 80) s(x + 3, -d / 2 + back - 4, sw - 6, 16, 46, Math.max(10, h - 46 - 6), cloth(color), 0.05);
    }
  },

  table({ b, s, c, k }, { w, d, h, params: p }, base) {
    if (p?.round) { // round top on a central column
      cylinder(c[0], c[1], (w / 2) * k, (h - 3.5) / 100, 0.035, base);
      cylinder(c[0], c[1], 4 * k, 2 / 100, (h - 5.5) / 100, base);
      cylinder(c[0], c[1], (w / 5) * k, 0, 0.02, base);
      return;
    }
    s(-w / 2, -d / 2, w, d, h - 3.5, 3.5, base, 0.01);
    for (const x of [-w / 2 + 3, w / 2 - 7]) for (const y of [-d / 2 + 3, d / 2 - 7]) b(x, y, 4, 4, 0, h - 3.5, base);
  },

  desk({ b, s }, { w, d, h, params: p }, base) {
    s(-w / 2, -d / 2, w, d, h - 3, 3, base, 0.008);
    if (p?.legs) for (const x of [-w / 2 + 3, w / 2 - 7]) for (const y of [-d / 2 + 3, d / 2 - 7]) b(x, y, 4, 4, 0, h - 3, base);
    else for (const x of [-w / 2 + 2, w / 2 - 5]) b(x, -d / 2 + 2, 3, d - 4, 0, h - 3, base);
  },

  chair({ b, s }, { w, d, h, params: p }, base) {
    if (p?.dining) { // four legs, seat and an upright back
      const seat = 45;
      for (const x of [-w / 2 + 1, w / 2 - 4]) for (const y of [-d / 2 + 1, d / 2 - 4]) b(x, y, 3, 3, 0, seat, base);
      s(-w / 2, -d / 2, w, d, seat - 3, 3, base, 0.01);
      b(-w / 2 + 1, -d / 2, w - 2, 2.5, seat, h - seat, base);
      return;
    }
    b(-w / 2 + 3, -3, w - 6, 5, 4, 3, black); // base star (two bars)
    b(-3, -d / 2 + 3, 5, d - 6, 4, 3, black);
    b(-2.5, -2.5, 5, 5, 7, 38, black);
    s(-22, -22, 44, 44, 45, 8, base, 0.02);
    s(-21, -d / 2 + 2, 42, 7, 55, h - 55 - 8, base, 0.03);
    b(-5, -d / 2 + 5, 10, 4, 52, 10, black);
  },

  rug({ s }, { w, d, h }, base) {
    s(-w / 2, -d / 2, w, d, 0.2, h, base, 0.004);
  },
};

export function buildPlaced(/** @type {any} */ it, /** @type {number} */ unitCm) {
  const def = catalogItem(it.item);
  const kind = def && kinds[def.kind];
  if (!def || !kind) {
    console.warn(`Unknown catalog piece "${it.item}"`);
    return;
  }
  const color = it.color ?? def.color,
    seed = ctx.seed;
  ctx.seed = [...def.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7); // the same piece always gets the same books and boxes
  try {
    kind(frame(it, unitCm), { ...def, color, params: def.params ?? {} }, def.kind === 'rug' ? cloth(color) : mat(color, 0.6));
  } finally {
    ctx.seed = seed;
  }
  if (def.kind !== 'rug') obs.push(footprint(it, def, unitCm));
}

/** One piece as a loose group of meshes (no collision), e.g. to carry it around while it is being moved. */
export function buildPlacedGroup(/** @type {any} */ it, /** @type {number} */ unitCm) {
  const group = new T.Group(), prev = ctx.group, n = obs.length;
  ctx.group = group;
  try {
    buildPlaced(it, unitCm);
  } finally {
    ctx.group = prev;
    obs.length = n;
  }
  return group;
}
