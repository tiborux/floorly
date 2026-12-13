import * as T from 'three';
import { scene, walls, obs } from '../src/engine/ctx';

const f = (v: number) => Math.round(v * 1e4);
const hash = (strings: string[]) => {
  let h = 0;
  for (const s of strings) for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
};

/** Order-independent fingerprint of everything the player can see or bump into. */
export function fingerprint() {
  scene.updateMatrixWorld(true);
  const boxes: string[] = [];
  const total = new T.Box3();
  let triangles = 0;
  scene.traverse((o) => {
    if (!(o instanceof T.Mesh)) return;
    o.geometry.computeBoundingBox();
    const b = o.geometry.boundingBox!.clone().applyMatrix4(o.matrixWorld);
    total.union(b);
    boxes.push([b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].map(f).join(','));
    const g = o.geometry;
    triangles += (g.index ? g.index.count : g.attributes.position.count) / 3;
  });
  boxes.sort();
  const round = (a: number[]) => a.map((v) => Math.round(v * 1e4) / 1e4).join(',');
  const collision = walls.map(round).sort().concat(obs.map(round).sort());
  return {
    meshes: boxes.length,
    triangles,
    meshHash: hash(boxes),
    bounds: [total.min.x, total.min.y, total.min.z, total.max.x, total.max.y, total.max.z].map((v) => +v.toFixed(3)),
    walls: walls.length,
    obs: obs.length,
    collisionHash: hash(collision),
  };
}
