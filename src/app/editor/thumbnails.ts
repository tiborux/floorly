// Pictures of catalog pieces for the catalog panel: each piece is built by the same code that places it in a flat, then drawn once
// from a three-quarter view by a small renderer of its own and kept as an image (so the panel costs nothing after the first time).
import * as T from 'three';
import { S, setScale } from '../../engine/ctx';
import { buildPlacedGroup } from '../../engine/catalogPieces';
import type { CatalogItem } from '../../types';

let renderer: T.WebGLRenderer | null = null;
let failed = false;
const cache = new Map<string, string>();
const scene = new T.Scene();
const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 50);
scene.add(new T.HemisphereLight(0xffffff, 0x8a8478, 1.5));
const sun = new T.DirectionalLight(0xffffff, 2.6);
sun.position.set(-2, 4, 3);
scene.add(sun);

function getRenderer(): T.WebGLRenderer | null {
  if (renderer || failed) return renderer;
  try {
    renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
  } catch {
    failed = true; // no WebGL: the panel keeps its plain colour swatch
  }
  return renderer;
}

/** The piece as one image (PNG data URL, `px` pixels square), or null when it cannot be drawn. */
export function pieceImage(def: CatalogItem, px = 192): string | null {
  const key = `${def.id}@${px}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const r = getRenderer();
  if (!r) return null;
  const prevScale = S;
  let group: T.Group;
  setScale(0.01); // plan units = centimetres, so the piece is built at its real size in metres
  try {
    group = buildPlacedGroup({ type: 'catalog', item: def.id, x: 0, y: 0, rot: 0 }, 1);
  } finally {
    setScale(prevScale);
  }
  scene.add(group);
  try {
    const box = new T.Box3().setFromObject(group), size = box.getSize(new T.Vector3()), mid = box.getCenter(new T.Vector3());
    // seen from the front-right and above, +y (the front of a piece) towards the viewer
    const dir = new T.Vector3(0.8, 0.75, 1.15).normalize();
    camera.position.copy(mid).addScaledVector(dir, 10);
    camera.lookAt(mid);
    camera.updateMatrixWorld();
    // fit: project the 8 corners on the camera's axes
    const inv = camera.matrixWorldInverse;
    let ext = 0;
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      const p = new T.Vector3(x, y, z).applyMatrix4(inv);
      ext = Math.max(ext, Math.abs(p.x), Math.abs(p.y));
    }
    ext = Math.max(ext, Math.hypot(size.x, size.z) * 0.1) * 1.12;
    camera.left = -ext; camera.right = ext; camera.top = ext; camera.bottom = -ext;
    camera.updateProjectionMatrix();
    r.setSize(px, px, false);
    r.render(scene, camera);
    const url = r.domElement.toDataURL('image/png');
    cache.set(key, url);
    return url;
  } finally {
    scene.remove(group);
    group.traverse((o) => { if (o instanceof T.Mesh) o.geometry.dispose(); }); // the materials are shared
  }
}
