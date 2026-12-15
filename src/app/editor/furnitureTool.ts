// The furniture tools of the editor: pick catalog pieces, drag them around the plan, rotate, remove, and the catalog panel.
import type * as T from 'three';
import type { CatalogItem, Placed, Point, Rect } from '../../types';
import type { PlacedPiece, PlacementIssue } from '../../types/editor';
import { scene } from '../../engine/ctx';
import { catalogItem, footprint, offFloor, placementIssue, snapToWalls, newPiece, quarter } from '../../furniture/index';
import { $ } from '../ui/dom';
import { createCatalogPanel } from './catalogPanel';
import type { EditSession } from './session';

export const ISSUES: Record<PlacementIssue, string> = { outside: 'fuera del plano', wall: 'atraviesa un muro', overlap: 'se solapa con otro mueble' };

export type FurnitureTool = ReturnType<typeof createFurnitureTool>;

export function createFurnitureTool(s: EditSession) {
  const { canvas, info } = s;
  const { furnMark, markMats, hoverMark } = s.overlays;

  const piece = (i: number): PlacedPiece | null => {
    const it = s.planNow()?.furniture?.[i];
    if (it?.type !== 'catalog') return null;
    const def = catalogItem(it.item);
    return def ? { it, def } : null;
  };

  function placeMark(mark: T.Group, rect: Rect, h: number) {
    const S = s.unit() / 100;
    mark.position.set((rect[0] + rect[2] / 2) * S, h / 2 + 0.01, (rect[1] + rect[3] / 2) * S);
    mark.scale.set(rect[2] * S, h, rect[3] * S);
  }

  /** Lights up the piece under the pointer (and shows a grab cursor) so it is clear it can be moved. */
  function setHover(i: number, cursor = true) {
    if (i === s.hovered) return;
    s.hovered = i;
    const q = i >= 0 && i !== s.fsel ? piece(i) : null;
    if (q) { placeMark(hoverMark, footprint(q.it, q.def, s.unit()), q.def.h / 100); hoverMark.visible = true; }
    else hoverMark.visible = false;
    if (cursor && !s.demolish && !s.adding.on) canvas.style.cursor = i >= 0 ? (s.fdrag ? 'grabbing' : 'grab') : '';
  }

  /** Draws the selection around piece `i` (at `pos` while dragging) and returns why it does not fit, if so. */
  function showFurn(i: number, pos: { x: number; y: number } | null = null, extra: PlacedPiece | null = null): PlacementIssue | null {
    const p = extra ?? piece(i); // `extra`: a piece still in hand that is not in the plan yet
    if (!p) { furnMark.visible = false; return null; }
    const at = { ...p.it, ...(pos ?? {}) };
    const rect = footprint(at, p.def, s.unit());
    const issue = placementIssue(s.planNow(), rect, i, offFloor(p.def));
    placeMark(furnMark, rect, p.def.h / 100);
    for (const m of markMats) m.color.set(issue ? '#ff3b30' : '#4aa8ff'); // red = it does not fit
    furnMark.visible = true;
    return issue;
  }

  /** Topmost catalog piece under a plan point (rugs and wall units only when nothing else is there). */
  function hitFurn(p: Point) {
    for (const rugs of [false, true])
      for (let i = (s.planNow().furniture?.length ?? 0) - 1; i >= 0; i--) {
        const q = piece(i);
        if (!q || offFloor(q.def) !== rugs) continue;
        const [x, y, w, d] = footprint(q.it, q.def, s.unit());
        if (p[0] >= x && p[0] <= x + w && p[1] >= y && p[1] <= y + d) return i;
      }
    return -1;
  }

  function selectFurn(i: number) {
    s.fsel = i;
    if (i >= 0) { s.selected = -1; s.tools.walls.showHighlight(); }
    showFurn(i);
    s.describe();
    s.refreshButtons();
  }

  function rotate() {
    const q = piece(s.fsel);
    if (!q) return;
    const next = structuredClone(s.edited());
    (next.furniture![s.fsel] as Placed).rot = ((quarter(q.it.rot) + 1) % 4) * 90; // `q` says it is a catalog piece
    s.commit(next, true);
  }

  /** Turns the selected piece over (upside down), or back. */
  function flip() {
    const q = piece(s.fsel);
    if (!q) return;
    const next = structuredClone(s.edited());
    const f = next.furniture![s.fsel] as Placed;
    if (q.it.flip) delete f.flip; else f.flip = true;
    s.commit(next, true);
  }

  function remove() {
    if (!piece(s.fsel)) return;
    const next = structuredClone(s.edited());
    next.furniture!.splice(s.fsel, 1);
    s.commit(next);
    s.describe();
  }

  /** Set by the editor: puts a new piece straight into the hand in first person. */
  let carryNew: (def: CatalogItem) => void = () => {};

  const catalog = createCatalogPanel($('catalogPanel'), (def) => {
    if (!s.active && !s.viewer.st.aerial) { // first person: the piece goes straight into the hand
      catalog.show(false);
      syncCatalogBtn();
      carryNew(def);
      return;
    }
    if (s.adding.on) s.tools.walls.setAdding(false);
    if (s.demolish) s.tools.walls.setDemolish(false);
    const next = structuredClone(s.edited());
    next.furniture ??= [];
    next.furniture.push(newPiece(s.edited(), def));
    s.commit(next);
    selectFurn(next.furniture.length - 1);
    if (innerWidth <= 700) { catalog.show(false); syncCatalogBtn(); } // on phones the panel would cover the plan
  });
  function syncCatalogBtn() { $('editFurnish').classList.toggle('on', catalog.open); s.describe(); }
  catalog.onClose(() => { catalog.show(false); syncCatalogBtn(); });
  const toggleCatalog = () => { catalog.show(!catalog.open); syncCatalogBtn(); };

  // ---- pointer events (see wallTool): a handler returns true when it took the event ----

  /** A press on a catalog piece selects it and starts dragging it. */
  function down(e: PointerEvent) {
    const p = s.toPlan(e);
    const fi = p ? hitFurn(p) : -1;
    if (fi < 0 || !p) return false;
    e.stopImmediatePropagation();
    setHover(-1);
    canvas.style.cursor = 'grabbing';
    const it = s.edited().furniture![fi];
    s.fdrag = { start: p, at: [it.x, it.y], pos: { x: it.x, y: it.y }, issue: null };
    try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    selectFurn(fi);
    return true;
  }

  /** Dragging a piece, or (with no wall being dragged) lighting up the piece under an idle pointer. */
  function move(e: PointerEvent) {
    const { fdrag } = s;
    if (fdrag) {
      e.stopImmediatePropagation();
      const p = s.toPlan(e), q = piece(s.fsel);
      if (!p || !q) return true;
      const unit = s.unit();
      const grid = (e.shiftKey ? 1 : 5) / unit;
      let pos = { x: fdrag.at[0] + p[0] - fdrag.start[0], y: fdrag.at[1] + p[1] - fdrag.start[1] };
      pos = { x: Math.round(pos.x / grid) * grid, y: Math.round(pos.y / grid) * grid };
      if (!e.altKey) {
        const [, , w, d] = footprint({ ...q.it, x: 0, y: 0 }, q.def, unit);
        pos = snapToWalls(s.edited(), pos, [w, d]); // flush against wall faces (Alt = no snapping)
      }
      fdrag.pos = pos;
      s.describe();
      return true;
    }
    if (!s.drag) { // idle pointer
      if (s.active && s.viewer.st.aerial) { const q = s.toPlan(e); setHover(q ? hitFurn(q) : -1); }
      return true;
    }
    return false;
  }

  function up(e: PointerEvent) {
    const { fdrag } = s;
    if (!fdrag) return false;
    e.stopImmediatePropagation();
    const { pos, at } = fdrag, q = piece(s.fsel);
    s.fdrag = null;
    canvas.style.cursor = '';
    const unit = s.unit();
    const moved = Math.hypot(pos.x - at[0], pos.y - at[1]) * unit >= 1;
    if (q && moved) {
      const issue = placementIssue(s.edited(), footprint({ ...q.it, ...pos }, q.def, unit), s.fsel, offFloor(q.def));
      if (issue) { s.describe(); info.textContent = `No se puede dejar ahí: ${ISSUES[issue]}`; showFurn(s.fsel); return true; }
      const next = structuredClone(s.edited());
      Object.assign(next.furniture![s.fsel], pos);
      s.commit(next, true);
    } else s.describe();
    return true;
  }

  /** Opening a plan clears the scene, marks included. */
  function ensureMarks() {
    if (!furnMark.parent) scene.add(furnMark);
    if (!hoverMark.parent) scene.add(hoverMark);
  }

  return { piece, setHover, showFurn, hitFurn, selectFurn, rotate, flip, remove, catalog, syncCatalogBtn, toggleCatalog, down, move, up, ensureMarks, setCarry: (fn: typeof carryNew) => { carryNew = fn; } };
}
