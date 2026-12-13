// @ts-check
// Static-scene optimisation: merges the thousands of small meshes into a few hundred draw calls.
//
// Only meshes that sit directly under one of the root groups are merged. Everything that can move or toggle
// (beds, desks, chairs, the dining table...) lives in its own sub-group, so it is left alone automatically.
// Merging is done per material, per ~2.5 m grid cell (so frustum culling still works) and per "tier":
// `detail` meshes (books, keys, handles, grout lines...) can be hidden by distance, `major` ones never are.
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { architecture, upper, furniture, exterior, sharedMaterials } from './ctx.js';

const CELL = 2.5; // metres
const DETAIL_SIZE = 0.3; // metres: meshes smaller than this in every direction are "detail"
const ROOTS = [architecture, upper, furniture, exterior];

/** Two materials with the same key render identically and can share one. */
/** @param {any} m */
function materialKey(m) {
  if (sharedMaterials.has(m)) return m.uuid;
  if (!m.isMeshStandardMaterial || m.isMeshPhysicalMaterial || m.transparent) return null;
  return [
    m.color.getHex(), m.roughness, m.metalness, m.map?.uuid, m.bumpMap?.uuid, m.roughnessMap?.uuid, m.bumpScale,
    m.emissive.getHex(), m.emissiveIntensity, m.side, m.envMapIntensity, m.flatShading,
  ].join('|');
}

/** @param {T.BufferGeometry} g */
const attributeKey = (g) => Object.keys(g.attributes).sort().join(',') + (g.index ? ':i' : ':n');

/** Every group that directly holds meshes: the roots and all nested groups (beds, desks, chairs...). */
function containers() {
  /** @type {[T.Group, number][]} */
  const out = [];
  const visit = (/** @type {T.Group} */ g, /** @type {number} */ rootIndex) => {
    out.push([g, rootIndex]);
    for (const c of /** @type {any[]} */ (g.children)) if (c.isGroup) visit(c, rootIndex);
  };
  ROOTS.forEach((r, i) => visit(r, i));
  return out;
}

/**
 * Merges the direct mesh children of every group, in that group's local space, so groups that move or toggle
 * keep working as a unit.
 * @returns {{detail: T.Mesh[], before: number, after: number}} `detail` meshes may be hidden by distance.
 */
export function optimizeStatic() {
  const canonical = new Map(); // material key -> representative material
  const box = new T.Box3(), size = new T.Vector3(), center = new T.Vector3();
  /** @type {T.Mesh[]} */
  const detail = [];
  let before = 0, after = 0;

  for (const [container] of containers()) {
    /** @type {Map<string, {tier: string, meshes: T.Mesh[]}>} */
    const groups = new Map();
    for (const o of /** @type {T.Mesh[]} */ (container.children)) {
      if (!o.isMesh) continue;
      before++;
      if (!o.visible || o.name || Array.isArray(o.material) || o.userData.noMerge) continue;
      o.updateMatrix();
      if (o.matrix.determinant() <= 0) continue;
      const mk = materialKey(o.material);
      if (mk === null) continue;
      if (!canonical.has(mk)) canonical.set(mk, o.material);
      o.geometry.computeBoundingBox();
      box.copy(/** @type {T.Box3} */ (o.geometry.boundingBox)).applyMatrix4(o.matrix);
      box.getSize(size);
      box.getCenter(center);
      const tier = Math.max(size.x, size.y, size.z) < DETAIL_SIZE ? 'detail' : 'major';
      const key = [mk, o.castShadow, o.receiveShadow, attributeKey(o.geometry), tier,
        Math.floor(center.x / CELL), Math.floor(center.z / CELL)].join('#');
      if (!groups.has(key)) groups.set(key, { tier, meshes: [] });
      /** @type {{meshes: T.Mesh[]}} */ (groups.get(key)).meshes.push(o);
    }

    /** @type {[T.Mesh, T.Mesh[]][]} */
    const merged = [];
    for (const { tier, meshes } of groups.values()) {
      if (meshes.length < 2) continue;
      const geos = meshes.map((o) => o.geometry.clone().applyMatrix4(o.matrix));
      const geometry = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!geometry) continue;
      const out = new T.Mesh(geometry, canonical.get(materialKey(meshes[0].material)));
      out.castShadow = meshes[0].castShadow;
      out.receiveShadow = meshes[0].receiveShadow;
      out.userData.tier = tier;
      geometry.computeBoundingSphere();
      merged.push([out, meshes]);
      if (tier === 'detail') detail.push(out);
    }
    for (const [out, meshes] of merged) {
      for (const o of meshes) {
        container.remove(o);
        o.geometry.dispose();
        if (o.material !== out.material && !sharedMaterials.has(o.material)) /** @type {T.Material} */ (o.material).dispose();
      }
      container.add(out);
    }
    after += /** @type {T.Mesh[]} */ (container.children).filter((o) => o.isMesh).length;
  }
  return { detail, before, after };
}

/** Hides small detail meshes that are far from the camera. Pass `radius = Infinity` to show everything. */
/** @param {T.Mesh[]} detail @param {T.Vector3} cameraPosition @param {number} radius */
export function cullDetail(detail, cameraPosition, radius) {
  const c = new T.Vector3();
  for (const m of detail) {
    const s = /** @type {T.Sphere} */ (m.geometry.boundingSphere);
    m.localToWorld(c.copy(s.center));
    m.visible = cameraPosition.distanceTo(c) - s.radius < radius;
  }
}
