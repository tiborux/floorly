// Static-scene optimisation: merges the thousands of small meshes into a few hundred draw calls.
//
// Only meshes that sit directly under one of the root groups are merged. Everything that can move or toggle
// (beds, desks, chairs, the dining table...) lives in its own sub-group, so it is left alone automatically.
// Merging is done per material, per ~2.5 m grid cell (so frustum culling still works) and per "tier":
// `detail` meshes (books, keys, handles, grout lines...) can be hidden by distance, `major` ones never are.
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { architecture, upper, furniture, exterior, sharedMaterials } from './ctx';

const CELL = 2.5; // metres
const DETAIL_SIZE = 0.3; // metres: meshes smaller than this in every direction are "detail"
const ROOTS = [architecture, upper, furniture, exterior];

/** Two materials with the same key render identically and can share one. */
function materialKey(m: T.Material) {
  if (sharedMaterials.has(m)) return m.uuid;
  if (!(m instanceof T.MeshStandardMaterial) || m instanceof T.MeshPhysicalMaterial || m.transparent) return null;
  return [
    m.color.getHex(), m.roughness, m.metalness, m.map?.uuid, m.bumpMap?.uuid, m.roughnessMap?.uuid, m.bumpScale,
    m.emissive.getHex(), m.emissiveIntensity, m.side, m.envMapIntensity, m.flatShading,
  ].join('|');
}

const attributeKey = (g: T.BufferGeometry) => Object.keys(g.attributes).sort().join(',') + (g.index ? ':i' : ':n');

/** Every group that directly holds meshes: the roots and all nested groups (beds, desks, chairs...). */
function containers() {
  const out: [T.Group, number][] = [];
  const visit = (g: T.Group, rootIndex: number) => {
    out.push([g, rootIndex]);
    for (const c of g.children) if (c instanceof T.Group) visit(c, rootIndex);
  };
  ROOTS.forEach((r, i) => visit(r, i));
  return out;
}

/**
 * Merges the direct mesh children of every group, in that group's local space, so groups that move or toggle
 * keep working as a unit.
 * Returns `detail` meshes (which may be hidden by distance) and the mesh counts before and after.
 */
export function optimizeStatic(): { detail: T.Mesh[]; before: number; after: number } {
  const canonical = new Map<string, T.Material>(); // material key -> representative material
  const box = new T.Box3(), size = new T.Vector3(), center = new T.Vector3();
  const detail: T.Mesh[] = [];
  let before = 0, after = 0;

  for (const [container] of containers()) {
    const groups = new Map<string, { tier: string; meshes: T.Mesh[] }>();
    for (const o of container.children) {
      if (!(o instanceof T.Mesh)) continue;
      before++;
      if (!o.visible || o.name || Array.isArray(o.material) || o.userData.noMerge) continue;
      o.updateMatrix();
      if (o.matrix.determinant() <= 0) continue;
      const mk = materialKey(o.material);
      if (mk === null) continue;
      if (!canonical.has(mk)) canonical.set(mk, o.material);
      o.geometry.computeBoundingBox();
      box.copy(o.geometry.boundingBox!).applyMatrix4(o.matrix);
      box.getSize(size);
      box.getCenter(center);
      const tier = Math.max(size.x, size.y, size.z) < DETAIL_SIZE ? 'detail' : 'major';
      const key = [mk, o.castShadow, o.receiveShadow, attributeKey(o.geometry), tier,
        Math.floor(center.x / CELL), Math.floor(center.z / CELL)].join('#');
      if (!groups.has(key)) groups.set(key, { tier, meshes: [] });
      groups.get(key)!.meshes.push(o);
    }

    const merged: [T.Mesh, T.Mesh[]][] = [];
    for (const { tier, meshes } of groups.values()) {
      if (meshes.length < 2) continue;
      const geos = meshes.map((o) => o.geometry.clone().applyMatrix4(o.matrix));
      const geometry = mergeGeometries(geos, false);
      for (const g of geos) g.dispose();
      if (!geometry) continue;
      const out = new T.Mesh(geometry, canonical.get(materialKey(meshes[0].material as T.Material)!));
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
        if (o.material !== out.material && !sharedMaterials.has(o.material as T.Material)) (o.material as T.Material).dispose();
      }
      container.add(out);
    }
    after += container.children.filter((o) => o instanceof T.Mesh).length;
  }
  return { detail, before, after };
}

/** Hides small detail meshes that are far from the camera. Pass `radius = Infinity` to show everything. */
export function cullDetail(detail: T.Mesh[], cameraPosition: T.Vector3, radius: number) {
  const c = new T.Vector3();
  for (const m of detail) {
    const s = m.geometry.boundingSphere!;
    m.localToWorld(c.copy(s.center));
    m.visible = cameraPosition.distanceTo(c) - s.radius < radius;
  }
}
