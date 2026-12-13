// Live wall editor, available in the aerial view: click a wall to select it, drag it sideways, delete it, undo,
// reset, or export the edited plan.json. Every change rebuilds the scene from a modified copy of the plan JSON.
import * as T from 'three';
import type { Placed, Point, RawPlan, Rect } from '../../types';
import type { PlacedPiece, PlacementIssue } from '../../types/editor';
import type { Viewer } from '../viewer/viewer';
import { byId } from '../ui/dom';
import { scene, P } from '../../engine/ctx';
import { createGrab } from './grab';
import { createCatalogPanel } from './catalogPanel';
import { catalogItem, footprint, placementIssue, snapToWalls, newPiece, quarter } from '../../furniture/index';
import { hitWall, wallFrame, moveWall, deleteWall, addWall, snapPoint, isExterior, splitWalls, cornerPoints } from '../../engine/edit';

const fmtCm = (n: number) => `${n > 0 ? '+' : ''}${Math.round(n)} cm`;

/** A catalog piece being dragged in the aerial view. */
interface FurnDrag {
  start: Point;
  at: Point;
  pos: { x: number; y: number };
  issue: PlacementIssue | null;
}

export function createEditor(viewer: Viewer) {
  const canvas = viewer.renderer.domElement;
  const panel = byId('editPanel'), info = byId('editInfo');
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
  let hovered = -1;
  /** Index in the working plan's furniture of the selected catalog piece (-1 = none), and the drag in progress. */
  let fsel = -1;
  let fdrag: FurnDrag | null = null;

  /** The plan JSON being edited (null until the editor is started); read it through `edited()`. */
  let work: RawPlan | null = null;
  const edited = (): RawPlan => work!;
  /** Earlier states of the plan, as JSON, for undo. */
  let history: string[] = [];
  let selected = -1;
  let drag: { start: Point; offCm: number } | null = null;
  let active = false;
  /** Demolition tool: hovering a wall marks it red, a click tears it down. */
  let demolish = false;
  const HAMMER = `url("data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><text y="26" font-size="26">🔨</text></svg>')}") 4 28, crosshair`;
  /** Wall-drawing tool: `start` is the first corner once it has been placed. */
  const adding: { on: boolean; start: Point | null; end: Point | null; down: number } = { on: false, start: null, end: null, down: 0 };
  const ray = new T.Raycaster(), plane = new T.Plane(new T.Vector3(0, 1, 0), -0.2), hit = new T.Vector3();

  /** The plan as it stands: the working copy while editing, the live one when just walking around. */
  const planNow = () => (active ? edited() : viewer.raw);
  const unit = () => (planNow()?.unitCm ?? 1);

  /** Rebuilds the scene; `clearScene()` drops every non-root child, so the highlight is put back afterwards. */
  function rebuild() {
    viewer.rebuild(edited());
    viewer.persist(edited()); // plans created by the user are saved as they are edited
    if (!highlight.parent) scene.add(highlight);
    if (!marker.parent) scene.add(marker);
    if (!furnMark.parent) scene.add(furnMark);
    if (!hoverMark.parent) scene.add(hoverMark);
    hoverMark.visible = false; // indexes may have changed
    hovered = -1;
  }

  /** Pointer → plan coordinates (on the wall-top plane). */
  function toPlan(e: PointerEvent): Point | null {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), viewer.camera);
    if (!ray.ray.intersectPlane(plane, hit)) return null;
    const S = unit() / 100;
    return [hit.x / S, hit.z / S];
  }

  function showHighlight(offCm = 0) {
    const w = work?.walls[selected];
    if (!w) { highlight.visible = false; return; }
    const { L, u, n } = wallFrame(w);
    const off = offCm / unit();
    const mx = (w.from[0] + w.to[0]) / 2 + n[0] * off, my = (w.from[1] + w.to[1]) / 2 + n[1] * off;
    highlight.position.copy(P(mx, my, 0.3));
    const S = unit() / 100;
    highlight.scale.set(L * S, 0.4, (w.thickness + 6 / unit()) * S);
    highlight.rotation.set(0, -Math.atan2(u[1], u[0]), 0);
    highlightMat.color.set('#ff7a2f');
    highlight.visible = true;
  }

  const ISSUES: Record<PlacementIssue, string> = { outside: 'fuera del plano', wall: 'atraviesa un muro', overlap: 'se solapa con otro mueble' };
  const piece = (i: number): PlacedPiece | null => {
    const it = planNow()?.furniture?.[i];
    if (it?.type !== 'catalog') return null;
    const def = catalogItem(it.item);
    return def ? { it, def } : null;
  };

  function placeMark(mark: T.Group, rect: Rect, h: number) {
    const S = unit() / 100;
    mark.position.set((rect[0] + rect[2] / 2) * S, h / 2 + 0.01, (rect[1] + rect[3] / 2) * S);
    mark.scale.set(rect[2] * S, h, rect[3] * S);
  }

  /** Lights up the piece under the pointer (and shows a grab cursor) so it is clear it can be moved. */
  function setHover(i: number, cursor = true) {
    if (i === hovered) return;
    hovered = i;
    const q = i >= 0 && i !== fsel ? piece(i) : null;
    if (q) { placeMark(hoverMark, footprint(q.it, q.def, unit()), q.def.h / 100); hoverMark.visible = true; }
    else hoverMark.visible = false;
    if (cursor && !demolish && !adding.on) canvas.style.cursor = i >= 0 ? (fdrag ? 'grabbing' : 'grab') : '';
  }

  /** Draws the selection around piece `i` (at `pos` while dragging) and returns why it does not fit, if so. */
  function showFurn(i: number, pos: { x: number; y: number } | null = null, extra: PlacedPiece | null = null): PlacementIssue | null {
    const p = extra ?? piece(i); // `extra`: a piece still in hand that is not in the plan yet
    if (!p) { furnMark.visible = false; return null; }
    const at = { ...p.it, ...(pos ?? {}) };
    const rect = footprint(at, p.def, unit());
    const issue = placementIssue(planNow(), rect, i, p.def.kind === 'rug');
    placeMark(furnMark, rect, p.def.h / 100);
    for (const m of markMats) m.color.set(issue ? '#ff3b30' : '#4aa8ff');
    furnMark.visible = true;
    return issue;
  }

  /** Topmost catalog piece under a plan point (rugs only when nothing else is there). */
  function hitFurn(p: Point) {
    for (const rugs of [false, true])
      for (let i = (planNow().furniture?.length ?? 0) - 1; i >= 0; i--) {
        const q = piece(i);
        if (!q || (q.def.kind === 'rug') !== rugs) continue;
        const [x, y, w, d] = footprint(q.it, q.def, unit());
        if (p[0] >= x && p[0] <= x + w && p[1] >= y && p[1] <= y + d) return i;
      }
    return -1;
  }

  function selectFurn(i: number) {
    fsel = i;
    if (i >= 0) { selected = -1; showHighlight(); }
    showFurn(i);
    describe();
    refreshButtons();
  }

  function describe() {
    const w = work?.walls[selected];
    const fp = piece(fsel);
    const tool = demolish || adding.on;
    byId<HTMLButtonElement>('editBearing').disabled = !w || tool;
    byId<HTMLButtonElement>('editBearing').hidden = !w || tool; // only the buttons that apply to what is selected
    byId<HTMLButtonElement>('editRotate').hidden = byId<HTMLButtonElement>('editRemove').hidden = !fp || tool;
    viewer.labels.setFurnishing(active && (catalog.open || !!fp)); // name tags would cover the furniture
    byId<HTMLButtonElement>('editRotate').disabled = byId<HTMLButtonElement>('editRemove').disabled = !fp || demolish || adding.on;
    if (fp && !demolish && !adding.on) {
      const issue = showFurn(fsel, fdrag?.pos ?? null);
      const warn = issue ? ` · ⚠ ${ISSUES[issue]}` : '';
      info.textContent = `${fp.def.brand} ${fp.def.name} · ${fp.def.w}×${fp.def.d}×${fp.def.h} cm${warn} · R gira · Supr quita`;
      return;
    }
    byId<HTMLButtonElement>('editBearing').classList.toggle('on', !!w?.loadBearing);
    if (demolish) { info.textContent = 'Clic en un muro (en rojo) para tirarlo · los exteriores no · Esc sale'; return; }
    if (adding.on) { info.textContent = 'Clic en el inicio y en el final · Alt = ángulo libre · Esc cancela'; return; }
    if (!w) { info.textContent = 'Arrastra un muro para moverlo · clic en un nombre para renombrar'; return; }
    const { L } = wallFrame(w);
    const n = (w.openings ?? []).length;
    info.textContent = `${isExterior(edited(), selected) ? 'Muro exterior (no se puede eliminar)' : 'Muro'}${w.loadBearing ? ' de carga' : ''} de ${((L * unit()) / 100).toFixed(2).replace('.', ',')} m · ${Math.round(w.thickness * unit())} cm de grosor${n ? ` · ${n} hueco${n > 1 ? 's' : ''}` : ''}`;
  }

  /** Puts the marker at plan point p (null hides it). */
  function showMarker(p: Point | null) {
    if (!p || !adding.on) { marker.visible = false; return; }
    if (!marker.parent) scene.add(marker);
    const corner = cornerPoints(edited()).some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 0.5);
    marker.position.copy(P(p[0], p[1], 0.33));
    marker.scale.setScalar(0.1); // radius in metres (the ring is 1.6x bigger)
    ring.visible = corner;
    marker.visible = true;
  }

  /** Draws the wall that would be added (green) between the placed corner and the current end. */
  function showPreview() {
    const { start, end } = adding;
    if (!start || !end) { highlight.visible = false; return; }
    const dx = end[0] - start[0], dy = end[1] - start[1], L = Math.hypot(dx, dy) || 1e-6, S = unit() / 100;
    const t = typicalThickness();
    highlight.position.copy(P((start[0] + end[0]) / 2, (start[1] + end[1]) / 2, 0.3));
    highlight.scale.set(L * S, 0.4, (t + 6 / unit()) * S);
    highlight.rotation.set(0, -Math.atan2(dy, dx), 0);
    highlightMat.color.set('#3ddc84');
    highlight.visible = true;
    info.textContent = `Nuevo muro de ${((L * unit()) / 100).toFixed(2).replace('.', ',')} m · clic para fijarlo · Esc cancela`;
  }

  const typicalThickness = () => {
    const ts = edited().walls.map((w) => w.thickness).sort((a, b) => a - b);
    return ts.length ? ts[Math.floor(ts.length / 2)] : 10 / unit();
  };

  /** Pointer position snapped to corners / wall lines / a 5 cm grid, with the axis locked unless Alt is held. */
  function snapped(e: PointerEvent) {
    const p = toPlan(e);
    if (!p) return null;
    return snapPoint(edited(), p, { grid: 5 / unit(), reach: 12 / unit(), from: adding.start, free: e.altKey });
  }

  viewer.labels.setRenameHandler((id, name) => {
    const room = edited().rooms.find((r) => String(r.id) === String(id));
    if (!room || room.name === name) { viewer.rebuild(edited()); if (!highlight.parent) scene.add(highlight); return; }
    const next = structuredClone(edited());
    next.rooms.find((r) => String(r.id) === String(id))!.name = name;
    commit(next);
  });

  viewer.labels.setStartHandler((id) => {
    const room = edited().rooms.find((r) => String(r.id) === String(id));
    if (!room || edited().startRoom === room.id) return;
    const next = structuredClone(edited());
    next.startRoom = room.id;
    commit(next);
  });

  const syncLabels = () => viewer.labels.setEditing(active && !adding.on && !demolish); // labels would cover the walls

  /** Marks a wall in red (can be torn down) or grey (exterior, protected) while hovering in demolition mode. */
  function markWall(i: number) {
    selected = i;
    showHighlight();
    selected = -1;
    if (i >= 0) highlightMat.color.set(isExterior(edited(), i) ? '#9aa0a6' : '#ff3b30');
    canvas.style.cursor = i >= 0 && isExterior(edited(), i) ? 'not-allowed' : HAMMER;
  }

  function setDemolish(on: boolean) {
    if (on) setAdding(false);
    demolish = on;
    if (on) { fsel = -1; furnMark.visible = false; }
    byId('editDemolish').classList.toggle('on', on);
    canvas.style.cursor = on ? HAMMER : '';
    selected = -1;
    highlight.visible = false;
    syncLabels();
    describe();
    refreshButtons();
  }

  function setAdding(on: boolean) {
    if (on) { demolish = false; byId('editDemolish').classList.remove('on'); canvas.style.cursor = ''; }
    adding.on = on;
    if (on) { fsel = -1; furnMark.visible = false; }
    syncLabels();
    adding.start = adding.end = null;
    marker.visible = false;
    byId('editAdd').classList.toggle('on', on);
    selected = -1;
    highlightMat.color.set('#ff7a2f');
    highlight.visible = false;
    describe();
    refreshButtons();
  }

  function refreshButtons() {
    byId<HTMLButtonElement>('editUndo').disabled = history.length === 0;
    byId<HTMLButtonElement>('editReset').disabled = history.length === 0 && !viewer.hasSavedChanges();
  }

  /** Commits `next` as the working plan and rebuilds the scene. */
  function commit(next: RawPlan, keepSelection = false) {
    history.push(JSON.stringify(edited()));
    work = next;
    if (!keepSelection) { selected = -1; fsel = -1; }
    rebuild();
    showHighlight();
    describe();
    refreshButtons();
  }

  function undo() {
    adding.start = adding.end = null;
    const prev = history.pop();
    if (!prev) return;
    work = JSON.parse(prev);
    selected = -1;
    fsel = piece(fsel) ? fsel : -1;
    rebuild();
    showHighlight();
    describe();
    refreshButtons();
  }

  function onDown(e: PointerEvent) {
    if (!active || !viewer.st.aerial || e.button !== 0) return;
    if (demolish) {
      const p = toPlan(e);
      const i = p ? hitWall(edited(), p, 10 / unit()) : -1;
      if (i < 0) return;
      e.stopImmediatePropagation();
      if (!isExterior(edited(), i)) { commit(deleteWall(edited(), i)); markWall(-1); }
      return;
    }
    if (adding.on) {
      const p = snapped(e);
      if (!p) return;
      e.stopImmediatePropagation();
      if (adding.start) finishWall(p);
      else { adding.start = p; adding.end = p; adding.down = performance.now(); showPreview(); }
      return;
    }
    const p = toPlan(e);
    const fi = p ? hitFurn(p) : -1;
    if (fi >= 0 && p) { // a catalog piece: select it and start dragging
      e.stopImmediatePropagation();
      setHover(-1);
      canvas.style.cursor = 'grabbing';
      const it = edited().furniture![fi];
      fdrag = { start: p, at: [it.x, it.y], pos: { x: it.x, y: it.y }, issue: null };
      try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
      selectFurn(fi);
      return;
    }
    const i = p ? hitWall(edited(), p, 10 / unit()) : -1;
    if (i < 0) { // empty space: deselect, and let the click through so the view can still be orbited
      if (selected >= 0 || fsel >= 0) { selected = -1; fsel = -1; furnMark.visible = false; showHighlight(); describe(); refreshButtons(); }
      return;
    }
    e.stopImmediatePropagation();
    fsel = -1;
    furnMark.visible = false;
    selected = i;
    drag = { start: p!, offCm: 0 };
    try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
    showHighlight();
    describe();
    refreshButtons();
  }

  function finishWall(end: Point) {
    const start = adding.start;
    adding.start = adding.end = null;
    highlight.visible = false;
    showMarker(null);
    if (!start || Math.hypot(end[0] - start[0], end[1] - start[1]) * unit() < 10) { describe(); return; } // too short: ignored
    commit(addWall(edited(), start, end, typicalThickness()));
    selected = edited().walls.length - 1;
    highlightMat.color.set('#3ddc84');
    describe();
  }

  function onMove(e: PointerEvent) {
    if (demolish) {
      const p = toPlan(e);
      markWall(p ? hitWall(edited(), p, 10 / unit()) : -1);
      return;
    }
    if (adding.on) {
      const p = snapped(e);
      showMarker(p);
      if (adding.start && p) { adding.end = p; showPreview(); }
      return;
    }
    if (fdrag) {
      e.stopImmediatePropagation();
      const p = toPlan(e), q = piece(fsel);
      if (!p || !q) return;
      const grid = (e.shiftKey ? 1 : 5) / unit();
      let pos = { x: fdrag.at[0] + p[0] - fdrag.start[0], y: fdrag.at[1] + p[1] - fdrag.start[1] };
      pos = { x: Math.round(pos.x / grid) * grid, y: Math.round(pos.y / grid) * grid };
      if (!e.altKey) {
        const [, , w, d] = footprint({ ...q.it, x: 0, y: 0 }, q.def, unit());
        pos = snapToWalls(edited(), pos, [w, d]); // flush against wall faces (Alt = no snapping)
      }
      fdrag.pos = pos;
      describe();
      return;
    }
    if (!drag) { // idle pointer: light up the piece it is over
      if (active && viewer.st.aerial) { const q = toPlan(e); setHover(q ? hitFurn(q) : -1); }
      return;
    }
    if (selected < 0) return;
    e.stopImmediatePropagation();
    const p = toPlan(e);
    if (!p) return;
    const { n } = wallFrame(edited().walls[selected]);
    const raw = ((p[0] - drag.start[0]) * n[0] + (p[1] - drag.start[1]) * n[1]) * unit();
    const step = e.shiftKey ? 1 : 5;
    drag.offCm = Math.round(raw / step) * step;
    showHighlight(drag.offCm);
    info.textContent = `Moviendo ${fmtCm(drag.offCm)} (Mayús = ajuste fino de 1 cm)`;
  }

  function onUp(e: PointerEvent) {
    if (adding.on) { // dragging out a wall: releasing far from the start finishes it; a plain click keeps the first corner
      const p = adding.start && performance.now() - adding.down > 150 ? snapped(e) : null;
      if (p && adding.start && Math.hypot(p[0] - adding.start[0], p[1] - adding.start[1]) * unit() >= 15) finishWall(p);
      return;
    }
    if (fdrag) {
      e.stopImmediatePropagation();
      const { pos, at } = fdrag, q = piece(fsel);
      fdrag = null;
      canvas.style.cursor = '';
      const moved = Math.hypot(pos.x - at[0], pos.y - at[1]) * unit() >= 1;
      if (q && moved) {
        const issue = placementIssue(edited(), footprint({ ...q.it, ...pos }, q.def, unit()), fsel, q.def.kind === 'rug');
        if (issue) { describe(); info.textContent = `No se puede dejar ahí: ${ISSUES[issue]}`; showFurn(fsel); return; }
        const next = structuredClone(edited());
        Object.assign(next.furniture![fsel], pos);
        commit(next, true);
      } else describe();
      return;
    }
    if (!drag) return;
    e.stopImmediatePropagation();
    const { offCm } = drag;
    drag = null;
    if (Math.abs(offCm) >= 1) commit(moveWall(edited(), selected, offCm / unit()), true);
    else { showHighlight(); describe(); }
  }

  canvas.addEventListener('pointerdown', onDown, true);
  canvas.addEventListener('pointermove', onMove, true);
  canvas.addEventListener('pointerup', onUp, true);
  canvas.addEventListener('pointercancel', onUp, true);
  canvas.addEventListener('pointerleave', () => setHover(-1));

  window.addEventListener('keydown', (e) => {
    if (!active) return;
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'SELECT' || tag === 'INPUT') return;
    if ((e.key === 'Delete' || e.key === 'Backspace') && piece(fsel)) { e.preventDefault(); removeFurn(); }
    else if (e.key.toLowerCase() === 'r' && !e.metaKey && !e.ctrlKey && piece(fsel)) { e.preventDefault(); rotateFurn(); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && selected >= 0) { e.preventDefault(); if (!isExterior(edited(), selected)) commit(deleteWall(edited(), selected)); }
    else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); }
    else if (e.key === 'Escape') { if (adding.on && adding.start) { adding.start = adding.end = null; highlight.visible = false; describe(); } else if (adding.on) setAdding(false); else if (demolish) setDemolish(false); else if (fsel >= 0) selectFurn(-1); else if (catalog.open) { catalog.show(false); syncCatalogBtn(); } else api.stop(); }
  });

  function rotateFurn() {
    const q = piece(fsel);
    if (!q) return;
    const next = structuredClone(edited());
    (next.furniture![fsel] as Placed).rot = ((quarter(q.it.rot) + 1) % 4) * 90; // `q` says it is a catalog piece
    commit(next, true);
  }
  function removeFurn() {
    if (!piece(fsel)) return;
    const next = structuredClone(edited());
    next.furniture!.splice(fsel, 1);
    commit(next);
    describe();
  }
  const catalog = createCatalogPanel(byId('catalogPanel'), (def) => {
    if (!active && !viewer.st.aerial) { // first person: the piece goes straight into the hand
      catalog.show(false);
      syncCatalogBtn();
      grab.carryNew(def);
      return;
    }
    if (adding.on) setAdding(false);
    if (demolish) setDemolish(false);
    const next = structuredClone(edited());
    next.furniture ??= [];
    next.furniture.push(newPiece(edited(), def));
    commit(next);
    selectFurn(next.furniture.length - 1);
    if (innerWidth <= 700) { catalog.show(false); syncCatalogBtn(); } // on phones the panel would cover the plan
  });
  const syncCatalogBtn = () => { byId('editFurnish').classList.toggle('on', catalog.open); describe(); };
  catalog.onClose(() => { catalog.show(false); syncCatalogBtn(); });
  byId('editFurnish').onclick = () => { catalog.show(!catalog.open); syncCatalogBtn(); };
  byId<HTMLButtonElement>('editRotate').onclick = rotateFurn;
  byId<HTMLButtonElement>('editRemove').onclick = removeFurn;
  byId('editDemolish').onclick = () => setDemolish(!demolish);
  byId<HTMLButtonElement>('editBearing').onclick = () => {
    if (selected < 0 || !edited()) return;
    const next = structuredClone(edited());
    if (next.walls[selected].loadBearing) delete next.walls[selected].loadBearing;
    else next.walls[selected].loadBearing = true;
    commit(next, true);
  };
  byId('editAdd').onclick = () => setAdding(!adding.on);
  byId<HTMLButtonElement>('editUndo').onclick = undo;
  byId<HTMLButtonElement>('editReset').onclick = () => {
    if (!history.length && !viewer.hasSavedChanges()) return;
    adding.start = adding.end = null;
    history = [];
    work = splitWalls(viewer.loaded.original);
    selected = -1;
    fsel = -1;
    furnMark.visible = false;
    rebuild();
    viewer.forgetChanges(); // shipped plans: the saved edits are dropped as well
    showHighlight();
    describe();
    refreshButtons();
  };
  byId('editExit').onclick = () => api.stop();
  byId('editExport').onclick = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(edited(), null, 1)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${viewer.planId}-editado.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };


  // First person: picking furniture up and moving it around lives in grab.ts.
  const grab = createGrab(viewer, {
    isActive: () => active,
    planNow, unit, piece, setHover, showFurn, furnMark, issues: ISSUES,
    toggleCatalog() { catalog.show(!catalog.open); syncCatalogBtn(); },
    closeCatalog() { if (!active && catalog.open) { catalog.show(false); syncCatalogBtn(); } },
    catalogOpen: () => catalog.open,
    ensureMarks() { // opening a plan clears the scene, marks included
      if (!furnMark.parent) scene.add(furnMark);
      if (!hoverMark.parent) scene.add(hoverMark);
    },
    /** Plan modified from first person: the live plan is the base, and it is saved like any other edit. */
    walkCommit(change) {
      work = structuredClone(viewer.raw);
      const next = structuredClone(edited());
      change(next);
      commit(next);
    },
  });

  const api = {
    get active() { return active; },
    /** Called every frame: lights up / carries the furniture in first person. */
    tick: grab.tick,
    /** For debugging/tests: the placement marker and the highlight mesh. */
    get overlays() { return { marker, highlight }; },
    start() {
      if (active) return;
      active = true;
      if (!highlight.parent) scene.add(highlight);
      if (!furnMark.parent) scene.add(furnMark);
      if (!hoverMark.parent) scene.add(hoverMark);
      if (!marker.parent) scene.add(marker); // building a scene clears everything that is not part of the plan
      grab.release(); // a piece still in hand goes back first
      work = splitWalls(viewer.raw); // keeps what was already edited, also across leaving and re-entering the editor
      history = [];
      selected = -1;
      fsel = -1;
      if (!viewer.st.aerial) viewer.toggleAerial();
      panel.hidden = false;
      viewer.labels.setEditing(true);
      byId('hint').style.display = 'none';
      byId('edit').classList.add('on');
      describe();
      refreshButtons();
    },
    /** Leaves edit mode; the edited geometry stays in the viewer until the plan is reopened. */
    stop() {
      if (!active) return;
      active = false;
      setAdding(false);
      setDemolish(false);
      viewer.labels.setEditing(false);
      drag = null;
      fdrag = null;
      selected = -1;
      fsel = -1;
      furnMark.visible = false;
      hovered = -1;
      hoverMark.visible = false;
      canvas.style.cursor = '';
      catalog.show(false);
      syncCatalogBtn();
      viewer.labels.setFurnishing(false);
      highlight.visible = false;
      panel.hidden = true;
      byId('hint').style.display = '';
      byId('edit').classList.remove('on');
    },
    toggle() { active ? api.stop() : api.start(); },
  };
  return api;
}
