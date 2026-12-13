// The player and the camera: walking with collisions in first person, orbiting in the aerial view.
import * as T from 'three';
import { S, P } from '../../engine/ctx';
import type { Room } from '../../types';
import { touchInput } from './touch';
import type { Viewer } from './viewer';

const clamp = T.MathUtils.clamp;

/** Keeps `currentRoom` in step with where the player really stands. */
function syncActualRoom(v: Viewer) {
  const st = v.st;
  if (st.aerial) return;
  const id = v.roomAt(st.x, st.y);
  if (id !== st.currentRoom) {
    st.currentRoom = id;
    v.hud.setRoomText(v.rooms.get(id) as Room);
    v.hud.updateActions();
  }
}

/** After furniture moves (or a plan is edited) the player may be inside something: step out to the nearest free spot of the room. */
export function moveOutIfBlocked(v: Viewer) {
  const st = v.st;
  if (st.aerial || v.pass(st.x, st.y)) return;
  const u = 1.9 / v.plan.unitCm;
  for (let r = 5 * u; r <= 85 * u; r += 5 * u)
    for (let i = 0; i < 32; i++) {
      const a = (i * Math.PI) / 16, nx = st.x + r * Math.cos(a), ny = st.y + r * Math.sin(a);
      if (v.roomAt(nx, ny) === st.currentRoom && v.pass(nx, ny)) {
        st.x = nx;
        st.y = ny;
        return;
      }
    }
}

/** Applies keyboard and stick input for this frame and points the camera. */
export function updateCamera(v: Viewer, dt: number) {
  const { st, keys, camera, plan } = v;
  if (st.aerial) {
    const { min, max } = plan.overview, [cx, cy] = plan.overview.center.map((n) => n * S);
    st.orbit += (-touchInput.move.x + touchInput.look.x) * dt * 1.35;
    st.dist = clamp(st.dist + (touchInput.move.y + touchInput.look.y) * dt * 6, min, max);
    if (keys.has('a') || keys.has('q')) st.orbit += dt;
    if (keys.has('d') || keys.has('e')) st.orbit -= dt;
    if (keys.has('w')) st.dist = Math.max(min, st.dist - dt * 6);
    if (keys.has('s')) st.dist = Math.min(max, st.dist + dt * 6);
    camera.position.set(cx + Math.sin(st.orbit) * st.dist * 0.45, st.dist * 0.92, cy + Math.cos(st.orbit) * st.dist * 0.45);
    camera.lookAt(cx, 0.15, cy);
    return;
  }
  const u = 1.9 / plan.unitCm; // speed was tuned in original 1.9 cm units
  st.yaw -= touchInput.look.x * dt * 1.85;
  st.pitch = clamp(st.pitch - touchInput.look.y * dt * 1.25, -1.1, 1.1);
  if (keys.has('q') || keys.has('arrowleft')) st.yaw += dt * 1.65;
  if (keys.has('e') || keys.has('arrowright')) st.yaw -= dt * 1.65;
  const f = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - touchInput.move.y;
  const r = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0) + touchInput.move.x;
  const speed = (65 * u * dt) / Math.max(1, Math.hypot(f, r));
  const dx = (Math.sin(st.yaw) * f - Math.cos(st.yaw) * r) * speed, dy = (Math.cos(st.yaw) * f + Math.sin(st.yaw) * r) * speed;
  if (v.pass(st.x + dx, st.y)) st.x += dx;
  if (v.pass(st.x, st.y + dy)) st.y += dy;
  syncActualRoom(v);
  camera.position.copy(P(st.x, st.y, 1.65));
  camera.lookAt(camera.position.clone().add(new T.Vector3(Math.sin(st.yaw) * Math.cos(st.pitch), Math.sin(st.pitch), Math.cos(st.yaw) * Math.cos(st.pitch))));
}
