// Draws catalog pieces (src/furniture) as simple volumes. Sizes come in centimetres; everything is converted to the
// plan's own units, so this must run with the plan's real scale (unlike the legacy 1.9 cm builders in furnish.ts).
import * as T from 'three';
import { ctx, obs, rnd } from './ctx';
import { box, soft, cylinder, mesh } from './primitives';
import { mat, metal, black, clothtex } from './materials';
import { catalogItem, footprint, offFloor, quarter } from '../furniture/index';
import type { CatalogItem, Placed, Rect } from '../types/furniture';
import type { SurfaceMaterial } from '../types/render';

const COS = [1, 0, -1, 0], SIN = [0, 1, 0, -1];

/** Local frame of a piece: origin at its centre, +y is the front, units are centimetres. */
function frame(it: Placed, unitCm: number) {
  const q = quarter(it.rot), c = COS[q], s = SIN[q], k = 1 / unitCm;
  const at = (lx: number, ly: number): [number, number] => [it.x + (lx * c - ly * s) * k, it.y + (lx * s + ly * c) * k];
  /** Axis-aligned plan rectangle of a local one. */
  const rect = (lx: number, ly: number, w: number, d: number): Rect => {
    const [x0, y0] = at(lx, ly), [x1, y1] = at(lx + w, ly + d);
    return [Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)];
  };
  // z and h are centimetres here
  const b = (lx: number, ly: number, w: number, d: number, z: number, h: number, m: SurfaceMaterial) => box(...rect(lx, ly, w, d), z / 100, h / 100, m);
  const s_ = (lx: number, ly: number, w: number, d: number, z: number, h: number, m: SurfaceMaterial, r = 0.01) => soft(...rect(lx, ly, w, d), z / 100, h / 100, m, r);
  return { b, s: s_, c: [it.x, it.y] as [number, number], k };
}

type Frame = ReturnType<typeof frame>;
/** The catalog entry with its colour resolved and `params` always present (their shape depends on the kind). */
type Def = Omit<CatalogItem, 'params'> & { params: Record<string, any> };
type Kind = (f: Frame, def: Def, base: T.MeshStandardMaterial) => void;

const cloth = (c: string) => mat(c, 0.95, 0, clothtex);

const kinds: Record<string, Kind> = {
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

  cabinet({ b, s }, { w, d, h: total, color, params: p }, base) {
    const tv = p.tv ?? 0, h = total - tv; // `tv` = height of a television standing on top, counted in the piece's height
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
    if (tv) {
      const tw = Math.min(w * 0.7, 130);
      b(-9, -4, 18, 9, h, 5, black); // stand
      b(-tw / 2, -1.5, tw, 3, h + 5, tv - 5, mat('#1b1b1e', 0.25));
    }
  },

  /** Kitchen and bathroom units: a plinth, fronts, a worktop; optionally a sink, a hob, or hung on the wall (`upper`). */
  counter({ b, s }, { w, d, h, color, params: p }, base) {
    const fd = 1.8, hd = 1.2, front = mat(color, 0.55);
    const topCol = mat(p.top ?? '#cfa87a', 0.5);
    if (p.upper) { // wall unit: hangs from 140 cm up to the stated height
      const z0 = 140, hh = h - z0;
      b(-w / 2, -d / 2, w, d - fd - hd, z0, hh, base);
      const cw = w / p.cols;
      for (let c = 0; c < p.cols; c++) {
        s(-w / 2 + c * cw + 0.3, d / 2 - fd - hd, cw - 0.6, fd, z0 + 0.3, hh - 0.6, front, 0.004);
        b(-w / 2 + c * cw + (c % 2 === 0 ? cw - 5 : 3.5), d / 2 - hd, 1.2, hd, z0 + 4, 12, metal);
      }
      return;
    }
    const tap = p.sink ? 14 : 0, H = h - tap, topH = 3.5, plinth = 8;
    b(-w / 2 + 2, -d / 2 + 2, w - 4, d - 8, 0, plinth, black);
    b(-w / 2, -d / 2, w, d - fd - hd, plinth, H - plinth - topH, base);
    const cw = w / p.cols, ch = (H - plinth - topH) / p.rows;
    for (let r = 0; r < p.rows; r++)
      for (let c = 0; c < p.cols; c++) {
        const x = -w / 2 + c * cw, z = plinth + (p.rows - 1 - r) * ch;
        s(x + 0.3, d / 2 - fd - hd, cw - 0.6, fd, z + 0.3, ch - 0.6, front, 0.004);
        if (p.rows > 1) b(x + cw / 2 - 8, d / 2 - hd, 16, hd, z + ch - 6, 1.2, metal);
        else b(c % 2 === 0 ? x + cw - 5 : x + 3.5, d / 2 - hd, 1.2, hd, z + ch - 18, 12, metal);
      }
    s(-w / 2, -d / 2, w, d, H - topH, topH, topCol, 0.008);
    if (p.hob) { // glass hob and an oven window
      b(-w / 2 + 5, -d / 2 + 6, w - 10, d - 16, H - 0.2, 0.4, black);
      for (const x of [-w * 0.2, w * 0.2]) for (const y of [-d * 0.18, d * 0.12]) b(x - 4, y - 4, 8, 8, H + 0.1, 0.2, metal);
      b(-w / 2 + 6, d / 2 - fd - hd - 0.1, w - 12, 0.5, plinth + 8, H - plinth - topH - 22, black);
    }
    if (p.sink) {
      const bw = Math.min(w - 16, 56);
      b(-bw / 2, -d / 2 + 7, bw, d - 20, H - 0.2, 0.4, metal);
      b(-1.2, -d / 2 + 2, 2.4, 2.4, H, tap, metal); // tap: column and spout
      b(-1.2, -d / 2 + 2, 2.4, 9, H + tap - 2.4, 2.4, metal);
    }
  },

  /** Fridge, washing machine or dishwasher: a rounded box with a front. */
  appliance({ b, s }, { w, d, h, color, params: p }, base) {
    s(-w / 2, -d / 2, w, d - 1.5, 0, h, base, 0.012);
    const fy = d / 2 - 1.5;
    if (p.type === 'fridge') {
      const split = h * 0.32;
      b(-w / 2 + 0.5, fy, w - 1, 0.4, split, 0.5, black);
      b(w / 2 - 7, fy, 1.6, 1.6, split + 6, 28, metal);
      b(w / 2 - 7, fy, 1.6, 1.6, split - 34, 28, metal);
    } else if (p.type === 'washer') {
      b(-w / 2 + 12, fy, w - 24, 0.5, h * 0.2, w - 24, mat('#2b3135', 0.2)); // porthole
      b(-w / 2 + 6, fy, w - 12, 0.4, h - 9, 5, black); // controls
    } else { // dishwasher
      b(-w / 2 + 3, fy, w - 6, 0.5, h - 10, 6, black);
      b(-w / 2 + 8, fy, w - 16, 1.4, h - 16, 1.6, metal);
    }
  },

  toilet({ b, s }, { w, d, h, color }, base) {
    const lid = mat(color, 0.2);
    s(-w / 2, -d / 2, w, 18, 0, h, lid, 0.02); // cistern, full height
    s(-w / 2 + 2, -d / 2 + 14, w - 4, d - 14, 0, 40, lid, 0.03); // bowl
    s(-w / 2 + 1, -d / 2 + 16, w - 2, d - 17, 40, 3, mat('#ece6da', 0.3), 0.02); // seat
    b(-3, -d / 2 + 3, 6, 1.2, h - 1.2, 1.4, metal); // flush button
  },

  /** Bath tub (walls round an empty basin) or, with `shallow`, a shower tray with a glass screen along the front. */
  tub({ b, s }, { w, d, h, color, params: p }, base) {
    const t = 5;
    if (p.shallow) {
      s(-w / 2, -d / 2, w, d, 0, 5, base, 0.01);
      b(-6, -6, 12, 12, 5, 0.3, metal); // drain
      const g = mat('#bfd8dc', 0.05);
      g.transparent = true;
      g.opacity = 0.22;
      g.depthWrite = false;
      b(-w / 2, d / 2 - 1.2, w, 1, 5, h - 5, g);
      b(-w / 2, d / 2 - 1.8, w, 1.8, h - 3, 3, metal);
      return;
    }
    const tub = h - 12; // the tap stands 12 cm above the rim and counts in the height
    s(-w / 2, -d / 2, w, d, 0, 14, base, 0.04);
    b(-w / 2, -d / 2, w, t, 0, tub, base);
    b(-w / 2, d / 2 - t, w, t, 0, tub, base);
    b(-w / 2, -d / 2, t, d, 0, tub, base);
    b(w / 2 - t, -d / 2, t, d, 0, tub, base);
    b(-w / 2 + t, -d / 2 + t, w - 2 * t, d - 2 * t, 14, 0.4, mat('#e9eeee', 0.15)); // basin floor
    b(-w / 2 + t, -1.2, 2.4, 2.4, tub, 12, metal); // tap at the head end
    b(-w / 2 + t, -1.2, 9, 2.4, h - 2.4, 2.4, metal);
  },

  plant({ c, k }, { w, d, h, color, params: p }) {
    const potH = p.potH ?? 26, potR = Math.min(w * 0.3, 17);
    cylinder(c[0], c[1], potR * k, 0, potH / 100, mat(color, 0.7));
    cylinder(c[0], c[1], (potR + 1.2) * k, (potH - 3) / 100, 0.03, mat(color, 0.7)); // rim
    const leaf = mat(p.leaf ?? '#4f7a4a', 0.85);
    if (p.trunk) cylinder(c[0], c[1], 1.4 * k, potH / 100, (h * 0.6 - potH) / 100, mat('#6b4a32', 0.9));
    const blob = (dx: number, dy: number, z0: number, rx: number, ry: number) => {
      const o = mesh(new T.SphereGeometry(1, 16, 12), leaf, c[0] + dx * k, c[1] + dy * k, (z0 + ry) / 100);
      o.scale.set((rx * 1) / 100, ry / 100, rx / 100);
      return o;
    };
    const z0 = p.trunk ? h * 0.42 : potH - 2, crown = h - z0;
    blob(0, 0, z0, w / 2, crown / 2); // the whole crown, spanning the stated width and height
    blob(-w * 0.18, w * 0.08, z0, w * 0.32, crown * 0.36);
    blob(w * 0.2, -w * 0.1, z0 + crown * 0.1, w * 0.3, crown * 0.3);
  },

  lamp({ c, k }, { w, h, color }) {
    cylinder(c[0], c[1], (w * 0.32) * k, 0, 0.02, black);
    cylinder(c[0], c[1], 1.1 * k, 0.02, (h - 32) / 100, metal);
    cylinder(c[0], c[1], (w / 2) * k, (h - 32) / 100, 0.3, mat(color, 0.95));
  },

  mirror({ b }, { w, d, h, color }) {
    b(-w / 2, -d / 2, w, d, 0, h, mat(color, 0.6)); // frame
    b(-w / 2 + 3, d / 2 - 0.6, w - 6, 0.6, 3, h - 6, mat('#d4e2e5', 0.08, 0.25)); // glass
  },

  pouf({ c, k }, { w, h, color }) {
    const fab = cloth(color);
    cylinder(c[0], c[1], (w / 2) * k, 0, (h - 4) / 100, fab);
    cylinder(c[0], c[1], (w / 2 - 2) * k, (h - 4) / 100, 0.04, fab);
  },

  bed({ b, s }, { w, d, h, color, params: p }, base) {
    const mw = w - 12, md = d - 14, my = -d / 2 + 7;
    if (p?.kura) { // reversible bed: pine canopy frame, low white skirt, white panel with two rails at the head
      const pine = mat('#dcb98a', 0.7), post = 4.5, top = 4;
      for (const x of [-w / 2, w / 2 - post]) for (const y of [-d / 2, d / 2 - post]) b(x, y, post, post, 0, h, pine);
      b(-w / 2, -d / 2 + d * 0.38, post, post, 32, h - 32, pine); // the extra upright on one long side
      for (const x of [-w / 2, w / 2 - top]) b(x, -d / 2, top, d, h - top, top, pine); // top frame
      for (const y of [-d / 2, d / 2 - top]) b(-w / 2, y, w, top, h - top, top, pine);
      b(-w / 2 + 1, -d / 2 + 1, w - 2, d - 2, 7, 21, base); // white skirt all round (the frame is 32 cm high)
      for (const x of [-w / 2, w / 2 - 4]) { b(x, -d / 2, 4, d, 28, 4, pine); b(x, -d / 2, 4, d, 3, 4, pine); } // pine rails above and below it
      for (const y of [-d / 2, d / 2 - 4]) { b(-w / 2, y, w, 4, 28, 4, pine); b(-w / 2, y, w, 4, 3, 4, pine); }
      s(-w / 2 + 5, -d / 2 + 5, w - 10, d - 10, 22, 12, mat('#f3f1ec', 0.9), 0.04); // 90×200 mattress, 12 cm thick, with its sheet
      b(-w / 2 + post, -d / 2 + 1, w - 2 * post, 2, 32, h - top - 32, base); // head panel
      for (const z of [64, 88]) b(-w / 2 + post, -d / 2, w - 2 * post, 3, z, 4, pine);
      return;
    }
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

  rug({ s, c, k }, { w, d, h, params: p }, base) {
    if (p?.round) { cylinder(c[0], c[1], (w / 2) * k, 0.002, h / 100, base); return; }
    s(-w / 2, -d / 2, w, d, 0.2, h, base, 0.004);
  },
};

export function buildPlaced(it: Placed, unitCm: number) {
  const def = catalogItem(it.item);
  const kind = def && kinds[def.kind];
  if (!def || !kind) {
    console.warn(`Unknown catalog piece "${it.item}"`);
    return;
  }
  const color = it.color ?? def.color,
    seed = ctx.seed,
    first = ctx.group.children.length; // meshes added from here on belong to this piece
  ctx.seed = [...def.id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7); // the same piece always gets the same books and boxes
  try {
    kind(frame(it, unitCm), { ...def, color, params: def.params ?? {} }, def.kind === 'rug' ? cloth(color) : mat(color, 0.6));
  } finally {
    ctx.seed = seed;
  }
  if (it.flip) { // turned over: every mesh is mirrored through the middle of the piece's height, so it still spans 0..h
    for (const o of ctx.group.children.slice(first)) {
      o.position.y = def.h / 100 - o.position.y;
      o.scale.y *= -1; // a negative scale: three.js flips the face winding and the normals follow
    }
  }
  if (!offFloor(def)) obs.push(footprint(it, def, unitCm)); // wall units hang above head height: nothing to bump into
}

/** One piece as a loose group of meshes (no collision), e.g. to carry it around while it is being moved. */
export function buildPlacedGroup(it: Placed, unitCm: number) {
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
