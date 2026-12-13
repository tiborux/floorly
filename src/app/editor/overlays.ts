// The 3D helpers the wall/furniture editor draws over the plan: the wall highlight, the placement marker and the
// selection / hover boxes of catalog pieces. They are plain scene objects, with no editor state of their own.
import * as T from 'three';
import { scene } from '../../engine/ctx';

export function createOverlays() {
  const highlightMat = new T.MeshBasicMaterial({ color: '#ff7a2f', transparent: true, opacity: 0.85, depthTest: false });
  const highlight = new T.Mesh(new T.BoxGeometry(1, 1, 1), highlightMat);
  highlight.renderOrder = 999;
  highlight.visible = false;
  highlight.castShadow = highlight.receiveShadow = false;
  scene.add(highlight);
  // Round marker that shows where the next wall would start / end (bigger ring when it snaps to a corner or a door edge).
  const marker = new T.Group();
  const dotMat = new T.MeshBasicMaterial({ color: '#3ddc84', depthTest: false, transparent: true });
  const dot = new T.Mesh(new T.CircleGeometry(1, 24), dotMat);
  const ring = new T.Mesh(new T.RingGeometry(1.6, 2.1, 32), dotMat);
  for (const m of [dot, ring]) { m.rotation.x = -Math.PI / 2; m.renderOrder = 1000; marker.add(m); }
  marker.visible = false;
  scene.add(marker);

  // Catalog pieces: a wire box + tinted footprint around a piece. Blue = selected and fits, red = selected and does not,
  // amber = under the pointer (it can be grabbed).
  function makeMark(color: string, fill: number) {
    const group = new T.Group();
    const mats = [new T.LineBasicMaterial({ color, depthTest: false, transparent: true }), new T.MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: fill })];
    const plane = new T.Mesh(new T.PlaneGeometry(1, 1), mats[1]);
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = -0.5;
    group.add(new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(1, 1, 1)), mats[0]), plane);
    for (const c of group.children) { c.renderOrder = 999; c.castShadow = c.receiveShadow = false; }
    group.visible = false;
    scene.add(group);
    return { group, mats };
  }
  const sel = makeMark('#4aa8ff', 0.22), hov = makeMark('#ffd166', 0.2);
  const furnMark = sel.group, markMats = sel.mats, hoverMark = hov.group;
    return { highlight, highlightMat, marker, ring, furnMark, markMats, hoverMark };
}
