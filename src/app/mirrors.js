// @ts-check
// Real mirrors: every mesh named "...mirror..." gets a planar reflection laid just in front of its room-facing side.
// The original mesh stays underneath as a fallback (and for the plan's own geometry), so nothing in the plan changes.
import * as T from 'three';
import { scene } from '../engine/ctx.js';

/** @type {{ reflector: any, source: T.Mesh }[]} */
let live = [];
/** @type {Promise<any> | null} */
let loader = null;
let serial = 0;
let epoch = 0;

/** The scene changed (furniture moved, lights, aerial view...): every mirror must redraw its reflection. */
export function dirtyMirrors() {
  epoch++;
}

/**
 * A planar reflection is a whole extra render of the scene, so it is only redrawn when something could have changed:
 * never in the depth/normal prepasses, not while the camera stands still, and every third frame while it moves.
 */
function throttle(/** @type {any} */ reflector) {
  const original = reflector.onBeforeRender, last = new T.Matrix4();
  let seen = -1, tick = 0;
  reflector.onBeforeRender = function (/** @type {any} */ renderer, /** @type {T.Scene} */ sc, /** @type {T.Camera} */ camera, /** @type {any[]} */ ...rest) {
    if (sc.overrideMaterial) return;
    const moved = !last.equals(camera.matrixWorld);
    if (!moved && seen === epoch) return;
    if (moved && seen === epoch && ++tick % 3) return;
    last.copy(camera.matrixWorld);
    seen = epoch;
    original.call(this, renderer, sc, camera, ...rest);
  };
}

const isVisible = (/** @type {T.Object3D | null} */ o) => {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
};

function mirrorMeshes() {
  /** @type {T.Mesh[]} */
  const out = [];
  scene.traverse((o) => {
    if (/** @type {T.Mesh} */ (o).isMesh && /mirror/i.test(o.name)) out.push(/** @type {T.Mesh} */ (o));
  });
  return out;
}

/** Without reflections (normal quality) the mirror at least reflects the environment strongly. */
function brighten(/** @type {T.Mesh[]} */ meshes) {
  for (const m of meshes) {
    if (m.userData.brightened) continue;
    const mat = /** @type {T.MeshStandardMaterial} */ (/** @type {any} */ (m.material)).clone();
    mat.envMap = scene.environment;
    mat.envMapIntensity = 2.4;
    mat.roughness = Math.min(mat.roughness, 0.05);
    m.material = mat;
    m.userData.brightened = true;
  }
}

/**
 * @param {boolean} enabled planar reflections on (high quality)
 */
export async function setMirrors(enabled) {
  const mine = ++serial;
  for (const { reflector } of live) {
    scene.remove(reflector);
    reflector.geometry.dispose();
    reflector.getRenderTarget().dispose();
  }
  live = [];
  const meshes = mirrorMeshes();
  brighten(meshes);
  if (!enabled || !meshes.length) return;
  loader ??= import('three/examples/jsm/objects/Reflector.js');
  const { Reflector } = await loader;
  if (mine !== serial) return; // a newer call (another plan or quality change) took over while loading

  scene.updateMatrixWorld(true);
  for (const src of meshes) {
    const box = new T.Box3().setFromObject(src), size = box.getSize(new T.Vector3()), c = box.getCenter(new T.Vector3());
    const alongX = size.x < size.z; // the thin horizontal axis is the mirror's normal
    const n = new T.Vector3(alongX ? 1 : 0, 0, alongX ? 0 : 1);
    // the room side is the one that sees open space (a far wall); behind the mirror there is the wall or a cabinet
    const free = (/** @type {number} */ k) => {
      const rc = new T.Raycaster(c, n.clone().multiplyScalar(k), (alongX ? size.x : size.z) / 2 + 0.01, 6);
      const hits = rc.intersectObjects(scene.children, true).filter((h) => !/mirror|reflector/i.test(h.object.name) && h.object.visible);
      // no hit means we are looking at the back of a wall (single-sided), i.e. the solid side of the mirror
      return hits.length && hits[0].distance > 0.3 ? hits[0].distance : 0;
    };
    const front = free(1), back = free(-1);
    if (Math.max(front, back) < 0.3) continue;
    if (back > front) n.negate();
    const w = alongX ? size.z : size.x, h = size.y, thin = alongX ? size.x : size.z;
    const oval = /** @type {T.Mesh} */ (src).geometry.type === 'SphereGeometry';
    const geo = oval ? new T.CircleGeometry(0.5, 48) : new T.PlaneGeometry(1, 1);
    geo.scale(w, h, 1);
    const res = 640, reflector = new Reflector(geo, {
      textureWidth: res, textureHeight: Math.max(64, Math.round((res * h) / w)), clipBias: 0.003, multisample: 2, color: 0xc4caca,
    });
    reflector.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), n);
    reflector.position.copy(c).addScaledVector(n, thin / 2 + 0.003);
    reflector.name = 'reflector';
    throttle(reflector);
    scene.add(reflector);
    live.push({ reflector, source: src });
  }
}

/** Per frame: a mirror disappears with its furniture (empty-house mode, aerial view). */
export function syncMirrors(/** @type {boolean} */ show, /** @type {T.Vector3} */ eye) {
  // far mirrors are not worth another render of the scene: they stay as the plain environment-lit surface
  for (const { reflector, source } of live) reflector.visible = show && isVisible(source) && reflector.position.distanceToSquared(eye) < 7 * 7;
}
