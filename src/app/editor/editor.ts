// Live editor, available in the aerial view: click a wall to select it, drag it sideways, delete it, draw new ones,
// place and move catalog furniture, undo, reset, or export the edited plan.json. Every change rebuilds the scene from
// a modified copy of the plan JSON.
//
//   session.ts        the shared state: plan being edited, undo history, selection
//   wallTool.ts       select/drag, demolish and draw walls
//   furnitureTool.ts  catalog pieces and their panel
//   overlays.ts       the 3D highlights drawn over the plan
//   grab.ts           first-person furniture grabbing (not part of edit mode)
// This file wires them together: buttons, keyboard, pointer dispatch, and start/stop.
import { scene } from '../../engine/ctx';
import { wallFrame, isExterior, splitWalls } from '../../engine/edit';
import type { Viewer } from '../viewer/viewer';
import { $ } from '../ui/dom';
import { createOverlays } from './overlays';
import { EditSession } from './session';
import { createWallTool } from './wallTool';
import { createFurnitureTool, ISSUES } from './furnitureTool';
import { createGrab } from './grab';
import { createMineTab } from './mineTab';

export function createEditor(viewer: Viewer) {
  const s = new EditSession(viewer, createOverlays());
  const { canvas, info, adding } = s;
  const { highlight, marker, furnMark, hoverMark } = s.overlays;
  const panel = $('editPanel');
  const walls = createWallTool(s);
  const furn = createFurnitureTool(s);
  s.tools = { walls, furniture: furn };
  const { catalog } = furn;
  const mine = createMineTab(s, furn);
  catalog.addTab('mine', 'Mi piso', mine.view, mine.refresh);

  /** The side panel text and which buttons apply to what is selected. */
  s.describe = function describe() {
    mine.refresh();
    const w = s.work?.walls[s.selected];
    const fp = furn.piece(s.fsel);
    const tool = s.demolish || adding.on;
    $('editBearing').disabled = !w || tool;
    $('editBearing').hidden = !w || tool; // only the buttons that apply to what is selected
    $('editRotate').hidden = $('editFlip').hidden = $('editRemove').hidden = !fp || tool;
    viewer.labels.setFurnishing(s.active && (catalog.open || !!fp)); // name tags would cover the furniture
    $('editRotate').disabled = $('editFlip').disabled = $('editRemove').disabled = !fp || s.demolish || adding.on;
    if (fp && !s.demolish && !adding.on) {
      const issue = furn.showFurn(s.fsel, s.fdrag?.pos ?? null);
      const warn = issue ? ` · ⚠ ${ISSUES[issue]}` : '';
      info.textContent = `${[fp.def.brand, fp.def.name].filter(Boolean).join(' ')} · ${fp.def.w}×${fp.def.d}×${fp.def.h} cm${warn} · R gira · V voltea · Supr quita`;
      return;
    }
    $('editBearing').classList.toggle('on', !!w?.loadBearing);
    if (s.demolish) { info.textContent = 'Clic en un muro (en rojo) para tirarlo · los exteriores no · Esc sale'; return; }
    if (adding.on) { info.textContent = 'Clic en el inicio y en el final · Alt = ángulo libre · Esc cancela'; return; }
    if (!w) { info.textContent = 'Arrastra un muro para moverlo · clic en un nombre para renombrar'; return; }
    const { L } = wallFrame(w);
    const n = (w.openings ?? []).length;
    info.textContent = `${isExterior(s.edited(), s.selected) ? 'Muro exterior (no se puede eliminar)' : 'Muro'}${w.loadBearing ? ' de carga' : ''} de ${((L * s.unit()) / 100).toFixed(2).replace('.', ',')} m · ${Math.round(w.thickness * s.unit())} cm de grosor${n ? ` · ${n} hueco${n > 1 ? 's' : ''}` : ''}`;
  };

  viewer.labels.setRenameHandler((id, name) => {
    const room = s.edited().rooms.find((r) => String(r.id) === String(id));
    if (!room || room.name === name) { viewer.rebuild(s.edited()); if (!highlight.parent) scene.add(highlight); return; }
    const next = structuredClone(s.edited());
    next.rooms.find((r) => String(r.id) === String(id))!.name = name;
    s.commit(next);
  });

  viewer.labels.setStartHandler((id) => {
    const room = s.edited().rooms.find((r) => String(r.id) === String(id));
    if (!room || s.edited().startRoom === room.id) return;
    const next = structuredClone(s.edited());
    next.startRoom = room.id;
    s.commit(next);
  });

  // Pointer events reach the tools in turn: the wall tools that take over every press (demolish, draw), then catalog
  // pieces, then plain wall selection. The first one that handles an event ends it.
  function onDown(e: PointerEvent) {
    if (!s.active || !viewer.st.aerial || e.button !== 0) return;
    if (walls.modalDown(e) || furn.down(e)) return;
    walls.selectDown(e);
  }
  function onMove(e: PointerEvent) {
    if (walls.modalMove(e) || furn.move(e)) return;
    walls.dragMove(e);
  }
  function onUp(e: PointerEvent) {
    if (walls.modalUp(e) || furn.up(e)) return;
    walls.dragUp(e);
  }
  canvas.addEventListener('pointerdown', onDown, true);
  canvas.addEventListener('pointermove', onMove, true);
  canvas.addEventListener('pointerup', onUp, true);
  canvas.addEventListener('pointercancel', onUp, true);
  canvas.addEventListener('pointerleave', () => furn.setHover(-1));

  window.addEventListener('keydown', (e) => {
    if (!s.active) return;
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'SELECT' || tag === 'INPUT') return;
    const del = e.key === 'Delete' || e.key === 'Backspace';
    if (del && furn.piece(s.fsel)) { e.preventDefault(); furn.remove(); }
    else if (e.key.toLowerCase() === 'r' && !e.metaKey && !e.ctrlKey && furn.piece(s.fsel)) { e.preventDefault(); furn.rotate(); }
    else if (e.key.toLowerCase() === 'v' && !e.metaKey && !e.ctrlKey && furn.piece(s.fsel)) { e.preventDefault(); furn.flip(); }
    else if (del && s.selected >= 0) { e.preventDefault(); walls.deleteSelected(); }
    else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); s.undo(); }
    else if (e.key === 'Escape') {
      if (adding.on && adding.start) { adding.start = adding.end = null; highlight.visible = false; s.describe(); }
      else if (adding.on) walls.setAdding(false);
      else if (s.demolish) walls.setDemolish(false);
      else if (s.fsel >= 0) furn.selectFurn(-1);
      else if (catalog.open) { catalog.show(false); furn.syncCatalogBtn(); }
      else api.stop();
    }
  });

  $('editFurnish').onclick = furn.toggleCatalog;
  $('editRotate').onclick = furn.rotate;
  $('editFlip').onclick = furn.flip;
  $('editRemove').onclick = furn.remove;
  $('editDemolish').onclick = () => walls.setDemolish(!s.demolish);
  $('editBearing').onclick = walls.toggleBearing;
  $('editAdd').onclick = () => walls.setAdding(!adding.on);
  $('editUndo').onclick = () => s.undo();
  $('editReset').onclick = () => {
    if (!s.history.length && !viewer.hasSavedChanges()) return;
    adding.start = adding.end = null;
    s.history = [];
    s.work = splitWalls(viewer.loaded.original);
    s.selected = -1;
    s.fsel = -1;
    furnMark.visible = false;
    s.rebuild();
    viewer.forgetChanges(); // shipped plans: the saved edits are dropped as well
    walls.showHighlight();
    s.describe();
    s.refreshButtons();
  };
  $('editExit').onclick = () => api.stop();
  $('editExport').onclick = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(s.edited(), null, 1)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `${viewer.planId}-editado.json` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  // First person: picking furniture up and moving it around lives in grab.ts.
  const grab = createGrab(viewer, {
    isActive: () => s.active,
    planNow: s.planNow,
    unit: s.unit,
    piece: furn.piece,
    setHover: furn.setHover,
    showFurn: furn.showFurn,
    furnMark,
    issues: ISSUES,
    toggleCatalog: furn.toggleCatalog,
    closeCatalog() { if (!s.active && catalog.open) { catalog.show(false); furn.syncCatalogBtn(); } },
    catalogOpen: () => catalog.open,
    ensureMarks: furn.ensureMarks,
    /** Plan modified from first person: the live plan is the base, and it is saved like any other edit. */
    walkCommit(change) {
      s.work = structuredClone(viewer.raw);
      const next = structuredClone(s.edited());
      change(next);
      s.commit(next);
    },
  });
  furn.setCarry((def) => grab.carryNew(def));

  const api = {
    get active() { return s.active; },
    /** Called every frame: lights up / carries the furniture in first person. */
    tick: grab.tick,
    /** For debugging/tests: the placement marker and the highlight mesh. */
    get overlays() { return { marker, highlight }; },
    start() {
      if (s.active) return;
      s.active = true;
      if (!highlight.parent) scene.add(highlight);
      if (!furnMark.parent) scene.add(furnMark);
      if (!hoverMark.parent) scene.add(hoverMark);
      if (!marker.parent) scene.add(marker); // building a scene clears everything that is not part of the plan
      grab.release(); // a piece still in hand goes back first
      s.work = splitWalls(viewer.raw); // keeps what was already edited, also across leaving and re-entering the editor
      s.history = [];
      s.selected = -1;
      s.fsel = -1;
      mine.reset();
      catalog.setTabs(true);
      if (!viewer.st.aerial) viewer.toggleAerial();
      panel.hidden = false;
      viewer.labels.setEditing(true);
      $('hint').style.display = 'none';
      $('edit').classList.add('on');
      s.describe();
      s.refreshButtons();
    },
    /** Leaves edit mode; the edited geometry stays in the viewer until the plan is reopened. */
    stop() {
      if (!s.active) return;
      s.active = false;
      walls.setAdding(false);
      walls.setDemolish(false);
      viewer.labels.setEditing(false);
      s.drag = null;
      s.fdrag = null;
      s.selected = -1;
      s.fsel = -1;
      furnMark.visible = false;
      s.hovered = -1;
      hoverMark.visible = false;
      canvas.style.cursor = '';
      catalog.show(false);
      catalog.setTabs(false);
      furn.syncCatalogBtn();
      viewer.labels.setFurnishing(false);
      highlight.visible = false;
      panel.hidden = true;
      $('hint').style.display = '';
      $('edit').classList.remove('on');
    },
    toggle() { s.active ? api.stop() : api.start(); },
  };
  return api;
}
