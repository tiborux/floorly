// Low-level geometry builders. Every mesh is added to `ctx.group`.
// Coordinates: x, y in plan units, z and heights in metres.
import * as T from 'three';
import { ctx, S, P, obs } from './ctx.js';
import { mapsByColor } from './materials.js';

export function mesh(geo, m, x, y, z, shadow = true) {
  const o = new T.Mesh(geo, m);
  o.position.copy(P(x, y, z));
  o.castShadow = shadow;
  o.receiveShadow = true;
  ctx.group.add(o);
  return o;
} // V26: bevel-focused topology concentrates polygons at curved edges instead of flat faces.
export function physicalUV(g, m) {
  const p = mapsByColor.get(m?.map);
  if (!p || p.k === 'wood') return g;
  const v = g.attributes.position,
    n = g.attributes.normal,
    u = g.attributes.uv;
  if (!u || !n) return g;
  g.computeBoundingBox();
  const b = g.boundingBox,
    sz = b.getSize(new T.Vector3()).toArray();
  const scale =
    p.k === 'cloth' ? 0.32 : p.k === 'leather' ? 0.4 : p.k === 'stone' ? 0.75 : p.k === 'metal' ? 0.65 : 1.1;
  for (let i = 0; i < v.count; i++) {
    const a = [v.getX(i), v.getY(i), v.getZ(i)],
      nn = [Math.abs(n.getX(i)), Math.abs(n.getY(i)), Math.abs(n.getZ(i))];
    let axis = nn.indexOf(Math.max(...nn)),
      j = (axis + 1) % 3,
      k = (axis + 2) % 3;
    if ((p.k === 'veneer' || p.k === 'metal') && sz[j] > sz[k]) {
      let tmp = j;
      j = k;
      k = tmp;
    }
    u.setXY(i, (a[j] + sz[j] * 0.5) / (p.k === 'veneer' ? 0.42 : scale), (a[k] + sz[k] * 0.5) / scale);
  }
  u.needsUpdate = true;
  return g;
}
export function box(x, y, w, d, z, h, m, solid = false) {
  let g = physicalUV(new T.BoxGeometry(w * S, h, d * S), m);
  let o = mesh(g, m, x + w / 2, y + d / 2, z + h / 2);
  if (solid) obs.push([x, y, w, d]);
  return o;
}
export function soft(x, y, w, d, z, h, m, r = 0.06, solid = false) {
  let B = [(w * S) / 2, h / 2, (d * S) / 2];
  r = Math.max(0, Math.min(r, ...B));
  const large = Math.max(...B) > 0.22 && r > 0.009,
    low = ctx.detail === 'low',
    seg = low ? (large ? 10 : 4) : large ? 24 : 12,
    edge = low ? (large ? 3 : 1) : large ? 8 : 4;
  let geo = new T.BoxGeometry(w * S, h, d * S, seg, seg, seg),
    p = geo.attributes.position,
    n = geo.attributes.normal;
  physicalUV(geo, m);
  function concentrated(a, b) {
    if (b <= r + 1e-7) return a;
    let f = (a / b + 1) * 0.5 * seg;
    if (f < edge) return -b + (r * f) / edge;
    if (f > seg - edge) return b - (r * (seg - f)) / edge;
    return -b + r + ((2 * b - 2 * r) * (f - edge)) / (seg - 2 * edge);
  }
  for (let i = 0; i < p.count; i++) {
    const a = [p.getX(i), p.getY(i), p.getZ(i)].map((v, j) => concentrated(v, B[j])),
      q = a.map((v, j) => T.MathUtils.clamp(v, -B[j] + r, B[j] - r)),
      normal = new T.Vector3(a[0] - q[0], a[1] - q[1], a[2] - q[2]);
    if (normal.lengthSq() < 1e-15) normal.set(n.getX(i), n.getY(i), n.getZ(i));
    else normal.normalize();
    p.setXYZ(i, q[0] + normal.x * r, q[1] + normal.y * r, q[2] + normal.z * r);
    n.setXYZ(i, normal.x, normal.y, normal.z);
  }
  p.needsUpdate = true;
  n.needsUpdate = true;
  geo.computeBoundingSphere();
  let o = mesh(geo, m, x + w / 2, y + d / 2, z + h / 2);
  if (solid) obs.push([x, y, w, d]);
  return o;
}
export function cylinder(x, y, r, z, h, m, ry = r) {
  let o = mesh(
    new T.CylinderGeometry(
      r * S,
      r * S,
      h,
      ctx.detail === 'low' ? (r >= 5 ? 32 : 12) : r >= 5 ? 96 : r >= 1.8 ? 64 : 32,
      ctx.detail === 'low' ? 1 : Math.max(1, Math.min(5, Math.ceil(h / 0.35))),
    ),
    m,
    x,
    y,
    z + h / 2,
  );
  o.scale.z = ry / r;
  return o;
}
export function line(x, y, X, Y, z, h, m, t = 8) {
  let L = Math.hypot(X - x, Y - y),
    o = mesh(new T.BoxGeometry(L * S, h, t * S), m, (x + X) / 2, (y + Y) / 2, z + h / 2);
  o.rotation.y = -Math.atan2(Y - y, X - x);
  return o;
}
export function tube(points, r, m) {
  const curve = new T.CatmullRomCurve3(points.map(([x, y, z]) => P(x, y, z)));
  return mesh(new T.TubeGeometry(curve, Math.max(24, points.length * 9), r, 12, false), m, 0, 0, 0);
}
export function seam(x, y, w, d, z, m) {
  let r = 2;
  const pts = [
    [x + r, y, z],
    [x + w - r, y, z],
    [x + w, y + r, z],
    [x + w, y + d - r, z],
    [x + w - r, y + d, z],
    [x + r, y + d, z],
    [x, y + d - r, z],
    [x, y + r, z],
    [x + r, y, z],
  ];
  return tube(pts, 0.0024, m);
}
export function vessel(x, y, w, d, z, h, m, oval = false) {
  const N = ctx.detail === 'low' ? 48 : 160,
    pos = [],
    inds = [];
  const profile = [
    [0.92, 0.93, 0],
    [0.975, 0.98, 0.035],
    [1, 1, 0.12],
    [1, 1, 0.82],
    [0.998, 0.998, 0.92],
    [0.985, 0.985, 1],
    [0.95, 0.96, 1],
    [0.89, 0.91, 1],
    [0.87, 0.89, 0.97],
    [0.86, 0.88, 0.9],
    [0.81, 0.85, 0.53],
    [0.76, 0.82, 0.34],
    [0.73, 0.8, 0.27],
    [0.7, 0.77, 0.2],
    [0.64, 0.72, 0.16],
    [0, 0, 0.16],
  ];
  const layers = profile.flatMap((a, i) =>
    i === profile.length - 1 ? [a] : [a, a.map((v, j) => (v + profile[i + 1][j]) / 2)],
  );
  const pow = oval ? 1 : 0.48;
  for (let [sx, sy, sz] of layers)
    for (let i = 0; i < N; i++) {
      const a = (i * 2 * Math.PI) / N,
        c = Math.cos(a),
        q = Math.sin(a);
      pos.push(
        Math.sign(c) * Math.pow(Math.abs(c), pow) * w * S * 0.5 * sx,
        h * sz,
        Math.sign(q) * Math.pow(Math.abs(q), pow) * d * S * 0.5 * sy,
      );
    }
  for (let j = 0; j < layers.length - 1; j++)
    for (let i = 0; i < N; i++) {
      const a = j * N + i,
        b = j * N + ((i + 1) % N),
        c = b + N,
        d = a + N;
      inds.push(a, d, b, b, d, c);
    }
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  geo.setIndex(inds);
  geo.computeVertexNormals();
  const material = m.clone();
  material.side = T.DoubleSide;
  return mesh(geo, material, x + w / 2, y + d / 2, z);
}
export function discRing(x, y, r, z, m) {
  const o = mesh(new T.TorusGeometry(r * S, 0.0025, 8, 56), m, x, y, z);
  o.rotation.x = -Math.PI / 2;
  return o;
}
export function contactShadow(x, y, w, d, strength = 0.19) {
  if (w < 9 || d < 9) return;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const a = c.getContext('2d'),
    g = a.createRadialGradient(32, 32, 8, 32, 32, 31);
  g.addColorStop(0, 'rgba(49,39,28,1)');
  g.addColorStop(0.55, 'rgba(49,39,28,.55)');
  g.addColorStop(1, 'rgba(49,39,28,0)');
  a.fillStyle = g;
  a.fillRect(0, 0, 64, 64);
  const t = new T.CanvasTexture(c);
  const o = mesh(
    new T.PlaneGeometry((w + 10) * S, (d + 10) * S),
    new T.MeshBasicMaterial({
      map: t,
      transparent: true,
      opacity: strength,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
    x + w / 2,
    y + d / 2,
    0.006,
    false,
  );
  o.rotation.x = -Math.PI / 2;
  o.receiveShadow = false;
}
export function pillow(x, y, w, d, z, h, m, tilt = 0) {
  const low = ctx.detail === 'low',
    g = new T.BoxGeometry(w * S, h, d * S, ...(low ? [16, 8, 16] : [48, 20, 48])),
    p = g.attributes.position;
  const B = [(w * S) / 2, h / 2, (d * S) / 2];
  const r = Math.min(h * 0.42, 0.09, B[0] * 0.4, B[2] * 0.4);
  physicalUV(g, m);
  for (let i = 0; i < p.count; i++) {
    let a = [p.getX(i), p.getY(i), p.getZ(i)],
      q = a.map((v, j) => T.MathUtils.clamp(v, -B[j] + r, B[j] - r)),
      n = new T.Vector3(a[0] - q[0], a[1] - q[1], a[2] - q[2]).normalize();
    let u = a[0] / B[0],
      v = a[2] / B[2];
    let edge = Math.pow(Math.max(Math.abs(u), Math.abs(v)), 5);
    let bulge = (1 - u * u) * (1 - v * v) * 0.014;
    let ripple = edge * 0.003 * Math.sin(u * 19 + v * 13);
    p.setXYZ(i, q[0] + n.x * r, q[1] + n.y * (r + bulge + ripple), q[2] + n.z * r);
  }
  g.computeVertexNormals();
  let o = mesh(g, m, x + w / 2, y + d / 2, z + h / 2);
  o.rotation.x = tilt;
  return o;
}
export function textileDrape(x, y, w, d, z, m, drop = 0.2) {
  const low = ctx.detail === 'low',
    nx = low ? 24 : 64,
    ny = low ? 28 : 76,
    positions = [],
    uv = [],
    idx = [];
  for (let i = 0; i <= nx; i++)
    for (let j = 0; j <= ny; j++) {
      let u = i / nx,
        v = j / ny;
      let edge = Math.max(0, (v - 0.78) / 0.22);
      let xx = u * w * S,
        zz = v * d * S;
      let ripple = 0.009 * Math.sin(u * 37 + v * 4) + 0.004 * Math.sin(u * 67 - v * 14);
      positions.push(xx, z + ripple * (0.25 + 0.75 * edge) - drop * edge * edge, zz);
      uv.push(u * 2, v * 2);
    }
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      let a = i * (ny + 1) + j,
        b = a + ny + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  const mm = m.clone();
  mm.side = T.DoubleSide;
  return mesh(g, mm, x, y, 0);
}
