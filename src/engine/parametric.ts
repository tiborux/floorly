// Reusable, parametric furniture. Each piece adds meshes to `ctx.group` and (when solid) pushes a collision box.
// Coordinates: x, y in plan units, z / heights in metres.
import * as T from 'three';
import { ctx, S, H, P, obs, rnd, upper, furniture } from './ctx';
import { mesh, box, soft, cylinder, line, tube, seam, pillow } from './primitives';
import { mat, oak, black, metal, sage, beige, glow, fabric } from './materials';
import type { BookcaseMaterials, DaybedMaterials } from '../types/render';
import type { Rect } from '../types/furniture';

export function cabinet(x: number, y: number, w: number, d: number, h: number, side = false) {
  box(x, y, w, d, 0, h, oak, true);
  const n = 3;
  for (let i = 0; i < n; i++) {
    if (side) {
      const a = y + (i * d) / n;
      soft(x - 0.45, a + 0.3, 1, d / n - 0.6, 0.065, h - 0.1, beige, 0.006);
      box(x - 1.0, a + d / n - 0.9, 0.55, 0.35, 0.92, 0.16, metal);
    } else {
      const a = x + (i * w) / n;
      soft(a + 0.3, y + d - 0.25, w / n - 0.6, 1, 0.065, h - 0.1, beige, 0.006);
      box(a + w / n - 0.85, y + d + 0.55, 0.35, 0.55, 0.92, 0.16, metal);
    }
  }
}
export function shelf(x: number, y: number, w: number, d: number) {
  box(x + w - 2, y, 2, d, 0, 2, oak);
  for (const yy of [y, y + d - 2]) box(x, yy, w, 2, 0, 2, oak);
  for (let z = 0.12; z < 2; z += 0.35) {
    box(x, y, w, d, z, 0.035, oak);
    for (let j = 4; j < d - 4; j += ctx.detail === 'low' ? 8 : 4)
      box(
        x + 1,
        y + j,
        w - 5,
        3.4,
        z + 0.035,
        0.15 + rnd() * 0.12,
        mat(['#b9a98c', '#60776d', '#a47769', '#ded6c9', '#66717f'][Math.floor(rnd() * 5)]),
      );
  }
  obs.push([x, y, w, d]);
} // One 34-inch 21:9 curved monitor per desk, with a continuous screen and thin bezel.
export function desk(x: number, y: number, w: number, d: number, wallpaper: T.Texture | null = null) {
  for (const xx of [x + 3, x + w - 6]) for (const yy of [y + 3, y + d - 6]) box(xx, yy, 3, 3, 0, 0.72, black);
  soft(x, y, w, d, 0.72, 0.045, oak, 0.016, true);
  const cx = x + w / 2,
    cy = y + 7,
    bottom = 1.0,
    mw = 0.805,
    mh = 0.35,
    thick = 0.026,
    radius = 1.8;
  const shellMat = mat('#25282b', 0.64, 0.08),
    screenMat = wallpaper
      ? new T.MeshStandardMaterial({
          map: wallpaper,
          emissiveMap: wallpaper,
          emissive: 0xffffff,
          emissiveIntensity: 0.32,
          roughness: 0.48,
        })
      : mat('#161c21', 0.29, 0.12),
    standMat = mat('#41464a', 0.58, 0.35);
  function bend(geo: T.BufferGeometry) {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const xx = p.getX(i);
      p.setZ(i, p.getZ(i) + radius - Math.sqrt(radius * radius - xx * xx));
    }
    p.needsUpdate = true;
    geo.computeVertexNormals();
    return geo;
  }
  mesh(bend(new T.BoxGeometry(mw, mh, thick, 64, 2, 1)), shellMat, cx, cy, bottom + mh / 2);
  const panel = mesh(
    bend(new T.PlaneGeometry(mw - 0.012, mh - 0.016, 64, 2)),
    screenMat,
    cx,
    cy + (thick / 2 + 0.0015) / S,
    bottom + mh / 2 + 0.003,
    false,
  );
  panel.receiveShadow = false;
  // Central support and stable base; screen faces the chair (+Z).
  soft(cx - 7.5, cy - 4, 15, 12, 0.765, 0.018, standMat, 0.008);
  soft(cx - 1.6, cy - 2.5, 3.2, 2.4, 0.783, 0.34, standMat, 0.012);
  box(cx - 2.2, cy - 1.5, 4.4, 1.3, 1.075, 0.085, shellMat);
  box(cx + mw / (2 * S) - 1.4, cy + thick / (2 * S) + 2.05, 0.4, 0.05, bottom + 0.004, 0.002, mat('#809697', 0.65));
  // Compact keyboard, individually modeled keys, mouse and desk mat.
  const kw = 23,
    kx = cx - kw / 2,
    ky = y + d - 11;
  soft(cx - 19, ky - 2, 39, 12, 0.765, 0.006, mat('#656863', 0.95), 0.002);
  soft(kx, ky, kw, 7, 0.771, 0.022, black, 0.008);
  const keymat = mat('#898e90', 0.83);
  if (ctx.detail !== 'low')
    for (let i = 0; i < 15; i++)
      for (let j = 0; j < 4; j++) box(kx + 0.7 + i * 1.43, ky + 0.55 + j * 1.48, 1.24, 1.24, 0.793, 0.004, keymat);
  box(kx + 7, ky + 6.05, 9, 0.65, 0.793, 0.004, keymat);
  soft(cx + 14, ky + 0.5, 3.8, 6.1, 0.771, 0.038, black, 0.018);
  box(cx + 15.78, ky + 1.5, 0.24, 1.3, 0.809, 0.004, standMat);
}
export function chair(x: number, y: number) {
  cylinder(x + 13, y + 13, 2, 0.04, 0.4, metal);
  for (let i = 0; i < 5; i++) {
    const a = (i * 2 * Math.PI) / 5;
    line(x + 13, y + 13, x + 13 + 11 * Math.cos(a), y + 13 + 11 * Math.sin(a), 0.04, 0.04, black, 1.5);
  }
  soft(x, y, 26, 26, 0.43, 0.09, sage, 0.04);
  soft(x, y + 21, 26, 5, 0.5, 0.55, sage, 0.04);
  for (const xx of [x + 1, x + 23]) {
    cylinder(xx + 1, y + 13, 1, 0.47, 0.22, black);
    soft(xx, y + 6, 3, 16, 0.68, 0.045, black, 0.018);
  }
  for (let i = 0; i < 5; i++) {
    const a = (i * 2 * Math.PI) / 5;
    cylinder(x + 13 + 11 * Math.cos(a), y + 13 + 11 * Math.sin(a), 1.5, 0.015, 0.045, black);
  }
}
export function sofa(x: number, y: number, w: number, d: number) {
  // Build on its long axis, with back along the wall and seats facing the room.
  const vertical = d > w,
    L = vertical ? d : w,
    D = vertical ? w : d;
  function part(u: number, v: number, a: number, b: number, z: number, h: number, m: T.Material, r = 0.04) {
    return vertical ? soft(x + v, y + u, b, a, z, h, m, r) : soft(x + u, y + D - v - b, a, b, z, h, m, r);
  }
  obs.push([x, y, w, d]);
  for (const u of [5, L - 9]) for (const v of [4, D - 8]) part(u, v, 4, 4, 0.015, 0.075, oak, 0.012);
  part(0, 0, L, D, 0.085, 0.23, fabric, 0.065);
  part(0, 0, L, 8, 0.27, 0.54, fabric, 0.055);
  for (const u of [0, L - 6]) part(u, 4, 6, D - 4, 0.27, 0.3, fabric, 0.045);
  const span = (L - 14) / 2;
  for (let i = 0; i < 2; i++) {
    const u = 7 + i * span;
    part(u, 9, span - 1, D - 11, 0.315, 0.14, fabric, 0.055);
    part(u, 5, span - 1, 8, 0.44, 0.34, fabric, 0.055);
    if (vertical) seam(x + 10, y + u + 1, D - 13, span - 3, 0.456, mat('#b5a797'));
    else seam(x + u + 1, y + 2, span - 3, D - 13, 0.456, mat('#b5a797'));
  }
}
let leafMats: T.MeshStandardMaterial[], stemMat: T.Material, soilMat: T.Material, potMat: T.Material;
function plantMats() {
  if (leafMats) return;
  leafMats = ['#466442', '#5c7950', '#6c855c', '#84966a'].map(
    (c) => new T.MeshStandardMaterial({ color: c, roughness: 0.76, side: T.DoubleSide }),
  );
  stemMat = mat('#66734c', 0.85);
  soilMat = mat('#4b4234', 1);
  potMat = mat('#b8afa0', 0.85);
}
export function plant(x: number, y: number, z = 0, r = 5) {
  plantMats();
  mesh(
    new T.CylinderGeometry(r * S * 0.86, r * S * 0.66, 0.17 + r * 0.012, 32),
    potMat,
    x,
    y,
    z + (0.17 + r * 0.012) / 2,
  );
  const top = z + 0.17 + r * 0.012;
  cylinder(x, y, r * 0.79, top - 0.009, 0.008, soilMat);
  const ht = 0.23 + r * 0.042;
  for (let i = 0; i < 12; i++) {
    const a = i * 2.399 + 0.3,
      rr = r * (0.6 + rnd() * 1.1),
      end: [number, number, number] = [x + Math.cos(a) * rr, y + Math.sin(a) * rr, top + ht * (0.35 + rnd() * 0.68)];
    const base: [number, number, number] = [x, y, top];
    tube([base, [x + Math.cos(a) * rr * 0.3, y + Math.sin(a) * rr * 0.3, top + ht * 0.37], end], 0.0028, stemMat);
    const len = 0.085 + r * 0.013,
      wid = len * 0.38;
    const vertices: number[] = [],
      indices: number[] = [];
    for (let j = 0; j <= 10; j++) {
      const t = j / 10,
        ww = Math.sin(Math.PI * t) * wid;
      for (let k = 0; k <= 4; k++) {
        const v = k / 2 - 1;
        vertices.push(v * ww, Math.sin(t * Math.PI) * 0.021 * (1 - v * v) + t * 0.045, t * len);
      }
    }
    for (let j = 0; j < 10; j++)
      for (let k = 0; k < 4; k++) {
        const n = j * 5 + k;
        indices.push(n, n + 5, n + 1, n + 1, n + 5, n + 6);
      }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    const leaf = mesh(geo, leafMats[i % 4], ...end);
    leaf.rotation.y = Math.PI / 2 - a;
    leaf.rotation.x = -0.35 + rnd() * 0.75;
    leaf.castShadow = true;
  }
}
export function pendant(x: number, y: number, z = 2.05, r = 9) {
  ctx.group = upper;
  cylinder(x, y, 0.4, z + 0.17, H - z - 0.17, metal);
  cylinder(x, y, r, z, 0.17, beige);
  cylinder(x, y, r - 0.8, z - 0.008, 0.01, glow);
  ctx.group = furniture;
}

/**
 * Open bookcase with glowing shelf edges, a row of books per shelf and a small plant on top.
 */
export function bookcase(x: number, y: number, w: number, d: number, m: BookcaseMaterials = {}) {
  const frame = m.frame ?? oak,
    frameDark = m.frameDark ?? frame,
    accent = m.accent ?? metal;
  const books = m.books ?? ['#b5a58a', '#d7c8ae', '#554f42', '#6c7764', '#994f3d', '#ded8ca'].map((c) => mat(c, 0.92));
  obs.push([x, y, w, d]);
  const ht = 2.14;
  box(x, y, 1.3, d, 0, ht, frameDark);
  for (const yy of [y, y + d - 1.4]) box(x, yy, w, 1.4, 0, ht, frame);
  for (let i = 0; i < 6; i++) {
    const z = 0.12 + i * 0.39;
    box(x, y, w, d, z, 0.035, frame);
    if (i > 0) box(x + w - 1.5, y + 1.6, 0.5, d - 3.2, z - 0.01, 0.009, glow);
    for (let j = 0; j < Math.floor((d - 4) / 2.3); j++) {
      const yy = y + 2 + j * 2.3,
        hh = i === 0 ? 0.31 : 0.17 + rnd() * 0.12;
      box(x + 2, yy, w - 4, 2.1, z + 0.036, hh, books[(j + i * 3) % books.length]);
      box(x + w - 2.1, yy + 0.15, 0.12, 1.8, z + 0.055 + hh * 0.72, 0.008, accent);
    }
  }
  box(x, y, w, d, 2.14, 0.04, frame);
  if (m.plantOnTop ?? true) plant(x + w * 0.52, y + d * 0.5, 2.18, 2.1);
}

function diningChair(x: number, y: number, a: number) {
  const save = ctx.group;
  const ch = new T.Group();
  ch.position.copy(P(x, y, 0));
  ch.rotation.y = -a;
  ctx.group.add(ch);
  ctx.group = ch;
  for (const i of [-8, 6]) for (const j of [-8, 6]) box(i, j, 2, 2, 0, 0.44, oak);
  soft(-10, -10, 20, 20, 0.44, 0.08, fabric, 0.028);
  for (const i of [-9, 7]) box(i, 7, 2, 2, 0.44, 0.42, oak);
  soft(-10, 6, 20, 4, 0.65, 0.24, fabric, 0.03);
  ctx.group = save;
}

/**
 * Round dining table with chairs and a centrepiece, in two variants: closed (4 chairs) and extended into an oval
 * (6 chairs). Each variant is its own group; only the closed one is visible.
 * Returns [closed, extended]; toggle their `visible` flags to extend the table.
 */
export function diningTable(cx: number, cy: number, { radius = 26.3, extendedRy = 42, chairDistance = 39 } = {}): [T.Group, T.Group] {
  const groups: T.Group[] = [];
  for (let k = 0; k < 2; k++) {
    ctx.group = new T.Group();
    furniture.add(ctx.group);
    groups.push(ctx.group);
    const ry = k ? extendedRy : radius,
      c = chairDistance;
    cylinder(cx, cy, radius, 0.73, 0.045, oak, ry);
    cylinder(cx, cy, 5, 0, 0.73, oak);
    cylinder(cx, cy, 15, 0, 0.035, oak);
    const poses = k
      ? [
          [0, ry + 14, 0],
          [0, -ry - 14, Math.PI],
          [-c, -17, Math.PI / 2],
          [-c, 17, Math.PI / 2],
          [c, -17, -Math.PI / 2],
          [c, 17, -Math.PI / 2],
        ]
      : [
          [0, c, 0],
          [0, -c, Math.PI],
          [-c, 0, Math.PI / 2],
          [c, 0, -Math.PI / 2],
        ];
    for (const [a, b, ang] of poses) diningChair(cx + a, cy + b, ang);
    plant(cx, cy, 0.775, 4.5);
  }
  groups[1].visible = false;
  ctx.group = furniture;
  return groups as [T.Group, T.Group];
}

/**
 * Daybed with a pull-out trundle: a second mattress at the same level, in its own group (hidden by default) so it can
 * be toggled. Cushions are left to the caller.
 *  - 'walnut': turned legs and thick end boards (mid-century look)
 *  - 'oak': low outer rail and head panel on raised soft legs
 * Returns the trundle group and `obstacle`, the (initially parked) collision box of the trundle.
 */
export function daybed(x: number, y: number, w: number, d: number, style: 'walnut' | 'oak', m: DaybedMaterials): { trundle: T.Group; obstacle: Rect } {
  obs.push([x, y, w, d]);
  const walnut = style === 'walnut';
  const tx = x + w,
    ty = y,
    tw = w,
    td = d;
  const leg = (xx: number, yy: number, ex = 0) =>
    walnut
      ? mesh(new T.CylinderGeometry(0.022, 0.012, 0.27, 12), m.legs ?? m.frame, xx + 1, yy + 1, 0.135)
      : soft(xx, yy, 3, 3, 0.015, 0.31 - ex, m.frame, 0.008);
  const legXs = (x0: number) => (walnut ? [x0 + 3, x0 + w - 5] : [x0 + 2, x0 + w - 5]);
  const legYs = (y0: number) => (walnut ? [y0 + 4, y0 + d - 6] : [y0 + 2, y0 + d - 5]);

  for (const xx of legXs(x)) for (const yy of legYs(y)) leg(xx, yy);
  if (walnut) {
    box(x, y, w, d, 0.265, 0.07, m.frame);
    box(x + w - 2, y, 2, d, 0.16, 0.11, m.frame);
    for (const yy of [y, y + d - 1.6]) box(x, yy, w, 1.6, 0.24, 0.14, m.frame);
    pillow(x + 0.8, y + 1, w - 1.6, d - 2, 0.335, 0.15, m.cloth);
    seam(x + 2, y + 2, w - 4, d - 4, 0.486, m.seam);
  } else {
    box(x, y, w, d, 0.3, 0.058, m.frame);
    box(x, y, 2.1, d, 0.06, 0.4, m.frame); // head panel
    box(x + w - 2.1, y, 2.1, d, 0.06, 0.24, m.frame); // low outer rail
    for (const yy of [y, y + d - 1.8]) box(x, yy, w, 1.8, 0.06, 0.26, m.frame);
    pillow(x + 1.0, y + 1.3, w - 2.0, d - 2.6, 0.385, 0.145, m.cloth);
    seam(x + 2.2, y + 2.2, w - 4.4, d - 4.4, 0.53, m.seam);
  }

  const trundle = new T.Group();
  furniture.add(trundle);
  ctx.group = trundle;
  if (walnut) {
    box(tx, ty, tw, td, 0.265, 0.07, m.frame);
    pillow(tx + 0.8, ty + 1, tw - 1.6, td - 2, 0.335, 0.15, m.cloth);
    seam(tx + 2, ty + 2, tw - 4, td - 4, 0.486, m.seam);
    for (const xx of legXs(tx)) for (const yy of legYs(ty)) leg(xx, yy);
    box(tx + tw - 0.8, ty, 0.8, td, 0.21, 0.115, m.frame);
    box(tx + tw, ty + td / 2 - 2, 0.65, 4, 0.245, 0.023, m.accent);
  } else {
    box(tx, ty, tw, td, 0.3, 0.058, m.frame);
    pillow(tx + 1, ty + 1.3, tw - 2, td - 2.6, 0.385, 0.145, m.cloth);
    seam(tx + 2.2, ty + 2.2, tw - 4.4, td - 4.4, 0.53, m.seam);
    for (const xx of legXs(tx)) for (const yy of legYs(ty)) leg(xx, yy, 0.02);
    box(tx + tw - 2, ty, 2, td, 0.2, 0.09, m.frame);
    box(tx + tw - 0.25, ty + td / 2 - 2, 0.5, 4, 0.225, 0.025, m.accent);
  }
  trundle.visible = false;
  ctx.group = furniture;
  const obstacle: Rect = [-999, -999, 0, 0];
  obs.push(obstacle);
  return { trundle, obstacle };
}
