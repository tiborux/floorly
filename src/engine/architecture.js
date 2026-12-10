// Builds floor, ceilings, walls, doors and windows from the plan.
import * as T from 'three';
import { ctx, architecture, upper, furniture, walls as collisionWalls, S, H } from './ctx.js';
import { box, line } from './primitives.js';
import { mat, woodtex, white, beige, oak, ceramic, glass } from './materials.js';

function wall(x, y, X, Y, t = 8) {
  ctx.group = architecture; line(x, y, X, Y, 0, 0.2, white, t);
  ctx.group = upper; line(x, y, X, Y, 0.2, H - 0.2, white, t);
  const dx = X - x, dy = Y - y, L = Math.hypot(dx, dy);
  if (L > 1.2) { // skirting board
    const a = 0.18 / L;
    line(x + dx * a, y + dy * a, X - dx * a, Y - dy * a, 0, 0.075, beige, t + 0.64);
  }
  ctx.group = furniture;
  collisionWalls.push([x, y, X, Y, t]);
}

// Jambs are recessed slightly into their host walls and sized to the actual partition thickness.
function door(x, y, X, Y, t = 8) {
  ctx.group = upper;
  const dx = X - x, dy = Y - y, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
  line(x - ux * 0.16, y - uy * 0.16, X + ux * 0.16, Y + uy * 0.16, 2.08, H - 2.08, white, t);
  line(x, y, X, Y, 2.04, 0.04, oak, t + 0.4);
  line(x - ux * 0.16, y - uy * 0.16, x + ux * 0.72, y + uy * 0.72, 0, 2.04, white, t + 0.4);
  line(X - ux * 0.72, Y - uy * 0.72, X + ux * 0.16, Y + uy * 0.16, 0, 2.04, white, t + 0.4);
  ctx.group = furniture;
}

function win(x, y, X, Y, rx = 0, ry = 0) {
  ctx.group = architecture; line(x, y, X, Y, 0, 0.2, white, 11);
  ctx.group = upper;
  line(x, y, X, Y, 0.2, 0.64, white, 11); line(x, y, X, Y, 2.15, 0.4, white, 11);
  line(x, y, X, Y, 0.84, 0.05, oak, 13); line(x, y, X, Y, 2.1, 0.05, oak, 12);
  const dx = X - x, dy = Y - y, L = Math.hypot(dx, dy);
  for (let i = 0; i <= 3; i++) { // mullions
    const k = i / 3;
    line(x + dx * k - dx * 0.01, y + dy * k - dy * 0.01, x + dx * k + dx * 0.01, y + dy * k + dy * 0.01, 0.89, 1.21, oak, 3);
  }
  line(x, y, X, Y, 0.9, 1.2, glass, 0.35).castShadow = false;
  ctx.group = furniture;
  collisionWalls.push([x, y, X, Y, 11]);
  if (rx || ry) // radiator under the window
    for (let i = 5; i < L - 3; i += 4) {
      const a = x + (dx * i) / L + rx, b = y + (dy * i) / L + ry;
      line(a - dx / L, b - dy / L, a + dx / L, b + dy / L, 0.12, 0.55, ceramic, 4);
    }
}

/** Roller-blind housing above a window, on the room side. */
function blind(s) {
  const mx = (s.x + s.X) / 2;
  const ox = (mx < 200 ? 1 : 0) * 7, oy = (mx >= 200 ? 1 : 0) * 7;
  line(s.x + ox, s.y + oy, s.X + ox, s.Y + oy, 2.18, 0.13, white, 5);
}

function shapeFromOutline(outline) {
  const shape = new T.Shape();
  outline.forEach(([x, y], i) => (i ? shape.lineTo(x * S, -y * S) : shape.moveTo(x * S, -y * S)));
  shape.closePath();
  return shape;
}

export function buildArchitecture(plan) {
  // One continuous wood coordinate system, fitted to the outline.
  const floorGeo = new T.ShapeGeometry(shapeFromOutline(plan.outline));
  const uv = floorGeo.attributes.uv, pp = floorGeo.attributes.position;
  const [su, sv] = plan.floor?.uvScale ?? [1.76, 2.4];
  for (let i = 0; i < uv.count; i++) uv.setXY(i, pp.getX(i) / su, pp.getY(i) / sv);
  const floor = new T.Mesh(floorGeo, mat('#ffffff', 0.65, 0, woodtex));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  architecture.add(floor);

  ctx.group = upper;
  if (plan.ceilings?.length) for (const [x, y, w, d] of plan.ceilings) box(x, y, w, d, H, 0.09, white);
  else { // no explicit ceiling slabs: one flat ceiling following the outline
    const m = white.clone();
    m.side = T.DoubleSide;
    const ceil = new T.Mesh(new T.ShapeGeometry(shapeFromOutline(plan.outline)), m);
    ceil.rotation.x = -Math.PI / 2;
    ceil.position.y = H;
    ceil.castShadow = ceil.receiveShadow = true;
    upper.add(ceil);
  }
  ctx.group = furniture;

  for (const s of plan.segments) {
    if (s.type === 'wall') wall(s.x, s.y, s.X, s.Y, s.t);
    else if (s.type === 'door') door(s.x, s.y, s.X, s.Y, s.t);
    else {
      const [rx, ry] = s.radiator ?? [0, 0];
      win(s.x, s.y, s.X, s.Y, rx, ry);
    }
  }
  for (const s of plan.segments) if (s.type === 'window' && s.blind) blind(s);
}
