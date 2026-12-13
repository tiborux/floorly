// The wall tools of the editor: select and drag a wall sideways, tear walls down, and draw new ones.
import type { Point } from '../../types';
import { scene, P } from '../../engine/ctx';
import { hitWall, wallFrame, moveWall, deleteWall, addWall, snapPoint, isExterior, cornerPoints } from '../../engine/edit';
import { $ } from '../ui/dom';
import type { EditSession } from './session';

const fmtCm = (n: number) => `${n > 0 ? '+' : ''}${Math.round(n)} cm`;
const metres = (plan: number, unit: number) => ((plan * unit) / 100).toFixed(2).replace('.', ',');
const HAMMER = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><text y="26" font-size="26">🔨</text></svg>')}") 4 28, crosshair`;

export type WallTool = ReturnType<typeof createWallTool>;

export function createWallTool(s: EditSession) {
  const { viewer, canvas, info, adding } = s;
  const { highlight, highlightMat, marker, ring, furnMark } = s.overlays;

  function showHighlight(offCm = 0) {
    const w = s.work?.walls[s.selected];
    if (!w) { highlight.visible = false; return; }
    const { L, u, n } = wallFrame(w);
    const unit = s.unit();
    const off = offCm / unit;
    const mx = (w.from[0] + w.to[0]) / 2 + n[0] * off, my = (w.from[1] + w.to[1]) / 2 + n[1] * off;
    highlight.position.copy(P(mx, my, 0.3));
    const S = unit / 100;
    highlight.scale.set(L * S, 0.4, (w.thickness + 6 / unit) * S);
    highlight.rotation.set(0, -Math.atan2(u[1], u[0]), 0);
    highlightMat.color.set('#ff7a2f');
    highlight.visible = true;
  }

  /** Marks a wall in red (can be torn down) or grey (exterior, protected) while hovering in demolition mode. */
  function markWall(i: number) {
    s.selected = i;
    showHighlight();
    s.selected = -1;
    if (i >= 0) highlightMat.color.set(isExterior(s.edited(), i) ? '#9aa0a6' : '#ff3b30');
    canvas.style.cursor = i >= 0 && isExterior(s.edited(), i) ? 'not-allowed' : HAMMER;
  }

  /** Name tags would cover the walls, so they are only shown when no wall tool is active. */
  const syncLabels = () => viewer.labels.setEditing(s.active && !adding.on && !s.demolish);

  function setDemolish(on: boolean) {
    if (on) setAdding(false);
    s.demolish = on;
    if (on) { s.fsel = -1; furnMark.visible = false; }
    $('editDemolish').classList.toggle('on', on);
    canvas.style.cursor = on ? HAMMER : '';
    s.selected = -1;
    highlight.visible = false;
    syncLabels();
    s.describe();
    s.refreshButtons();
  }

  function setAdding(on: boolean) {
    if (on) { s.demolish = false; $('editDemolish').classList.remove('on'); canvas.style.cursor = ''; }
    adding.on = on;
    if (on) { s.fsel = -1; furnMark.visible = false; }
    syncLabels();
    adding.start = adding.end = null;
    marker.visible = false;
    $('editAdd').classList.toggle('on', on);
    s.selected = -1;
    highlightMat.color.set('#ff7a2f');
    highlight.visible = false;
    s.describe();
    s.refreshButtons();
  }

  /** Puts the marker at plan point p (null hides it). */
  function showMarker(p: Point | null) {
    if (!p || !adding.on) { marker.visible = false; return; }
    if (!marker.parent) scene.add(marker);
    const corner = cornerPoints(s.edited()).some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.5);
    marker.position.copy(P(p[0], p[1], 0.33));
    marker.scale.setScalar(0.1); // radius in metres (the ring is 1.6x bigger)
    ring.visible = corner;
    marker.visible = true;
  }

  const typicalThickness = () => {
    const ts = s.edited().walls.map((w) => w.thickness).sort((a, b) => a - b);
    return ts.length ? ts[Math.floor(ts.length / 2)] : 10 / s.unit();
  };

  /** Draws the wall that would be added (green) between the placed corner and the current end. */
  function showPreview() {
    const { start, end } = adding;
    if (!start || !end) { highlight.visible = false; return; }
    const unit = s.unit();
    const dx = end[0] - start[0], dy = end[1] - start[1], L = Math.hypot(dx, dy) || 1e-6, S = unit / 100;
    const t = typicalThickness();
    highlight.position.copy(P((start[0] + end[0]) / 2, (start[1] + end[1]) / 2, 0.3));
    highlight.scale.set(L * S, 0.4, (t + 6 / unit) * S);
    highlight.rotation.set(0, -Math.atan2(dy, dx), 0);
    highlightMat.color.set('#3ddc84');
    highlight.visible = true;
    info.textContent = `Nuevo muro de ${metres(L, unit)} m · clic para fijarlo · Esc cancela`;
  }

  /** Pointer position snapped to corners / wall lines / a 5 cm grid, with the axis locked unless Alt is held. */
  function snapped(e: PointerEvent) {
    const p = s.toPlan(e);
    if (!p) return null;
    const unit = s.unit();
    return snapPoint(s.edited(), p, { grid: 5 / unit, reach: 12 / unit, from: adding.start, free: e.altKey });
  }

  function finishWall(end: Point) {
    const start = adding.start;
    adding.start = adding.end = null;
    highlight.visible = false;
    showMarker(null);
    if (!start || Math.hypot(end[0] - start[0], end[1] - start[1]) * s.unit() < 10) { s.describe(); return; } // too short: ignored
    s.commit(addWall(s.edited(), start, end, typicalThickness()));
    s.selected = s.edited().walls.length - 1;
    highlightMat.color.set('#3ddc84');
    s.describe();
  }

  /** Toggles the load-bearing mark of the selected wall. */
  function toggleBearing() {
    if (s.selected < 0 || !s.work) return;
    const next = structuredClone(s.edited());
    if (next.walls[s.selected].loadBearing) delete next.walls[s.selected].loadBearing;
    else next.walls[s.selected].loadBearing = true;
    s.commit(next, true);
  }

  /** Deletes the selected wall (exterior ones are protected). */
  function deleteSelected() {
    if (!isExterior(s.edited(), s.selected)) s.commit(deleteWall(s.edited(), s.selected));
  }

  // ---- pointer events. The editor offers each event to the tools in turn; a handler returns true when it took it. ----

  /** Demolishing and drawing own every press while they are on. */
  function modalDown(e: PointerEvent) {
    if (s.demolish) {
      const p = s.toPlan(e);
      const i = p ? hitWall(s.edited(), p, 10 / s.unit()) : -1;
      if (i < 0) return true;
      e.stopImmediatePropagation();
      if (!isExterior(s.edited(), i)) { s.commit(deleteWall(s.edited(), i)); markWall(-1); }
      return true;
    }
    if (adding.on) {
      const p = snapped(e);
      if (!p) return true;
      e.stopImmediatePropagation();
      if (adding.start) finishWall(p);
      else { adding.start = p; adding.end = p; adding.down = performance.now(); showPreview(); }
      return true;
    }
    return false;
  }

  function modalMove(e: PointerEvent) {
    if (s.demolish) {
      const p = s.toPlan(e);
      markWall(p ? hitWall(s.edited(), p, 10 / s.unit()) : -1);
      return true;
    }
    if (adding.on) {
      const p = snapped(e);
      showMarker(p);
      if (adding.start && p) { adding.end = p; showPreview(); }
      return true;
    }
    return false;
  }

  /** Dragging out a wall: releasing far from the start finishes it; a plain click keeps the first corner. */
  function modalUp(e: PointerEvent) {
    if (!adding.on) return false;
    const p = adding.start && performance.now() - adding.down > 150 ? snapped(e) : null;
    if (p && adding.start && Math.hypot(p[0] - adding.start[0], p[1] - adding.start[1]) * s.unit() >= 15) finishWall(p);
    return true;
  }

  /** A press that is not on a catalog piece: pick a wall to drag, or deselect on empty space. */
  function selectDown(e: PointerEvent) {
    const p = s.toPlan(e);
    const i = p ? hitWall(s.edited(), p, 10 / s.unit()) : -1;
    if (i < 0) { // empty space: deselect, and let the click through so the view can still be orbited
      if (s.selected >= 0 || s.fsel >= 0) { s.selected = -1; s.fsel = -1; furnMark.visible = false; showHighlight(); s.describe(); s.refreshButtons(); }
      return;
    }
    e.stopImmediatePropagation();
    s.fsel = -1;
    furnMark.visible = false;
    s.selected = i;
    s.drag = { start: p!, offCm: 0 };
    try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    showHighlight();
    s.describe();
    s.refreshButtons();
  }

  function dragMove(e: PointerEvent) {
    if (!s.drag || s.selected < 0) return;
    e.stopImmediatePropagation();
    const p = s.toPlan(e);
    if (!p) return;
    const { n } = wallFrame(s.edited().walls[s.selected]);
    const raw = ((p[0] - s.drag.start[0]) * n[0] + (p[1] - s.drag.start[1]) * n[1]) * s.unit();
    const step = e.shiftKey ? 1 : 5;
    s.drag.offCm = Math.round(raw / step) * step;
    showHighlight(s.drag.offCm);
    info.textContent = `Moviendo ${fmtCm(s.drag.offCm)} (Mayús = ajuste fino de 1 cm)`;
  }

  function dragUp(e: PointerEvent) {
    if (!s.drag) return;
    e.stopImmediatePropagation();
    const { offCm } = s.drag;
    s.drag = null;
    if (Math.abs(offCm) >= 1) s.commit(moveWall(s.edited(), s.selected, offCm / s.unit()), true);
    else { showHighlight(); s.describe(); }
  }

  return { showHighlight, setDemolish, setAdding, syncLabels, toggleBearing, deleteSelected, modalDown, modalMove, modalUp, selectDown, dragMove, dragUp, finishWall, showPreview, showMarker };
}
