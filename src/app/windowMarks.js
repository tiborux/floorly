// @ts-check
// Aerial-view markers: blue bars on top of every window, orange ones on load-bearing walls.
import * as T from 'three';
import { scene, S } from '../engine/ctx.js';

const material = new T.MeshBasicMaterial({ color: 0x2f9bff, transparent: true, opacity: 0.95, depthTest: false });
const bearingMaterial = new T.MeshBasicMaterial({ color: 0xff7a2f, transparent: true, opacity: 0.9, depthTest: false });
/** @type {T.Group | null} */
let group = null;

/** Rebuilds the markers for a plan (call after every scene build) */
export function setWindowMarks(/** @type {import('../engine/types.js').Plan} */ plan, /** @type {boolean} */ visible) {
  if (group) {
    scene.remove(group);
    group.children.forEach((m) => /** @type {T.Mesh} */ (m).geometry.dispose());
  }
  group = new T.Group();
  for (const s of plan.segments) {
    const bearing = s.type === 'wall' && s.bearing;
    if (s.type !== 'window' && !bearing) continue;
    const len = Math.hypot(s.X - s.x, s.Y - s.y) * S;
    const bar = new T.Mesh(new T.BoxGeometry(len, 0.04, (s.t ?? 13) * S * 0.9), bearing ? bearingMaterial : material);
    bar.position.set(((s.x + s.X) / 2) * S, 0.24, ((s.y + s.Y) / 2) * S);
    bar.rotation.y = -Math.atan2(s.Y - s.y, s.X - s.x);
    bar.renderOrder = 10;
    group.add(bar);
  }
  group.visible = visible;
  scene.add(group);
}

export function showWindowMarks(/** @type {boolean} */ visible) {
  if (group) group.visible = visible;
}
