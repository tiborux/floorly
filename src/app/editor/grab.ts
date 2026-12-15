// First person: look at a catalog piece, F (or a click) picks it up, it follows the pointer (R turns it), F puts it down.
// The editor owns the plan and its history; this module only reads the plan and asks the editor to commit changes.
import * as T from 'three';
import { scene } from '../../engine/ctx';
import { buildPlacedGroup } from '../../engine/catalogPieces';
import type { CatalogItem, Placed, RawPlan } from '../../types';
import type { PlacedPiece, PlacementIssue } from '../../types/editor';
import type { Viewer } from '../viewer/viewer';
import { footprint, snapToWalls, quarter, sightLimit } from '../../furniture/index';
import { $ } from '../ui/dom';

const REACH = 3.5; // metres

export interface GrabContext {
  /** The aerial editor is open (grabbing is for first person only). */
  isActive: () => boolean;
  /** The plan as it stands. */
  planNow: () => RawPlan;
  /** Plan units → cm. */
  unit: () => number;
  piece: (i: number) => PlacedPiece | null;
  setHover: (i: number, cursor?: boolean) => void;
  showFurn: (i: number, pos?: { x: number; y: number } | null, extra?: PlacedPiece | null) => PlacementIssue | null;
  /** Opens / closes the furniture catalog panel. */
  toggleCatalog: () => void;
  /** Closes it unless the editor is using it. */
  closeCatalog: () => void;
  catalogOpen: () => boolean;
  /** Puts the marks back into the scene (opening a plan clears it). */
  ensureMarks: () => void;
  furnMark: T.Object3D;
  /** Edits a copy of the live plan and commits it. */
  walkCommit: (change: (plan: RawPlan) => void) => void;
  /** Placement problem → message. */
  issues: Record<PlacementIssue, string>;
}

/** The piece being carried. */
interface Held extends PlacedPiece {
  /** Index in the plan, or -1 for a new piece from the catalog that is not in the plan until it is put down. */
  i: number;
  planId: string;
  pos: { x: number; y: number; rot: number; flip: boolean };
  orig: { x: number; y: number };
  group: T.Group;
  issue: PlacementIssue | null;
  msg: string;
}

export function createGrab(viewer: Viewer, ctx: GrabContext) {
  const { piece, unit, planNow, furnMark, issues: ISSUES } = ctx;
  const canvas = viewer.renderer.domElement;
  const grabHint = $('grabHint');
  const aimRay = new T.Raycaster();
  /** Where the mouse is over the canvas, in normalised device coordinates (the screen centre until it moves; touch has no pointer). */
  const pointer = new T.Vector2(0, 0);
  const setPointer = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  };
  canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') setPointer(e); }, true);
  const floorPlane = new T.Plane(new T.Vector3(0, 1, 0), 0);
  let held: Held | null = null;
  let aimed = -1;
  const walking = () => !ctx.isActive() && !viewer.st.aerial && !!viewer.raw;

  /** Nearest catalog piece the pointer aims at, within reach (-1 = none). */
  function aim() {
    const plan = planNow();
    if (!plan?.furniture?.length) return -1;
    viewer.camera.updateMatrixWorld(); // this frame's pose, not the one last rendered
    aimRay.setFromCamera(pointer, viewer.camera);
    const S = unit() / 100, hit = new T.Vector3(), box = new T.Box3();
    let best = -1, bestDist = REACH;
    for (let i = 0; i < plan.furniture.length; i++) {
      const q = piece(i);
      if (!q) continue;
      const [x, y, w, d] = footprint(q.it, q.def, unit());
      box.set(new T.Vector3(x * S, 0, y * S), new T.Vector3((x + w) * S, q.def.h / 100, (y + d) * S));
      if (!aimRay.ray.intersectBox(box, hit)) continue;
      const dist = aimRay.ray.origin.distanceTo(hit);
      if (dist >= bestDist) continue;
      const o = aimRay.ray.origin;
      if (sightLimit(plan, [o.x / S, o.z / S], [hit.x / S, hit.z / S]) < 1) continue; // a wall is in the way
      bestDist = dist;
      best = i;
    }
    return best;
  }

  /** Floor point under the pointer in plan units (3 m ahead when it points at the horizon or too far). */
  function floorPoint(): [number, number] {
    viewer.camera.updateMatrixWorld(); // this frame's pose, not the one last rendered
    aimRay.setFromCamera(pointer, viewer.camera);
    const S = unit() / 100, p = new T.Vector3(), o = aimRay.ray.origin, d = aimRay.ray.direction;
    if (!aimRay.ray.intersectPlane(floorPlane, p) || o.distanceTo(p) > 4) {
      const h = Math.hypot(d.x, d.z) || 1;
      p.set(o.x + (d.x / h) * 3, 0, o.z + (d.z / h) * 3);
    }
    const to: [number, number] = [p.x / S, p.z / S], t = sightLimit(planNow(), [o.x / S, o.z / S], to);
    if (t < 1) { // a wall in the way: the piece stops against it instead of going through
      const stop = Math.max(0, t - 2 / (unit() * Math.hypot(to[0] - o.x / S, to[1] - o.z / S) || 1));
      return [o.x / S + (to[0] - o.x / S) * stop, o.z / S + (to[1] - o.z / S) * stop];
    }
    return to;
  }

  /** The keys that work right now, each drawn as a key cap, and an optional warning. Redrawn only when it changes (it is called every frame). */
  let hintKey = '';
  function setHint(keys: { keys: string[]; text: string }[], warn = '') {
    const key = JSON.stringify([keys, warn]);
    grabHint.hidden = !keys.length && !warn;
    if (key === hintKey) return;
    hintKey = key;
    const el = (tag: string, cls: string, text: string) => Object.assign(document.createElement(tag), { className: cls, textContent: text });
    grabHint.replaceChildren(
      ...keys.map(({ keys: caps, text }) => {
        const item = el('span', 'hint-item', '');
        caps.forEach((c, i) => item.append(...(i ? [el('span', 'hint-or', 'o')] : []), el('kbd', '', c)));
        item.append(el('span', 'hint-text', text));
        return item;
      }),
      ...(warn ? [el('span', 'hint-warn', `⚠ ${warn}`)] : []),
    );
  }

  const disposeGroup = (g: T.Group) => {
    g.removeFromParent();
    g.traverse((o) => { if ((o as T.Mesh).isMesh) (o as T.Mesh).geometry.dispose(); }); // materials are shared
  };

  /** The piece in hand, drawn on its own (the scene is built without it while it is carried). */
  function carried(it: Placed, rot: number, flip: boolean) {
    const g = buildPlacedGroup({ ...it, rot, flip }, unit());
    scene.add(g);
    return g;
  }

  /** Puts a carried piece back where it was (or just drops the hand if the plan changed meanwhile). */
  function release() {
    furnMark.visible = false;
    if (!held) return;
    const h = held;
    held = null;
    disposeGroup(h.group);
    if (h.i >= 0 && h.planId === viewer.planId && viewer.raw.furniture?.[h.i]?.hidden) {
      const clean = structuredClone(viewer.raw);
      delete clean.furniture![h.i].hidden;
      viewer.rebuild(clean);
    }
  }

  const furnishBtn = $('furnish3d');
  let grabCursor = false;
  /** Called every frame: lights up / carries the furniture. */
  function tick() {
    furnishBtn.hidden = !walking();
    if (!walking()) {
      if (grabCursor) { canvas.style.cursor = ''; grabCursor = false; }
      if (held) release();
      ctx.closeCatalog();
      if (aimed >= 0) { aimed = -1; ctx.setHover(-1, false); }
      if (!grabHint.hidden) setHint([]);
      return;
    }
    ctx.ensureMarks();
    if (held) {
      const q = held.i >= 0 ? piece(held.i) : { it: held.it, def: held.def };
      if (!q || held.planId !== viewer.planId) { release(); return; }
      const grid = 5 / unit(), [fx, fy] = floorPoint();
      const [, , w, d] = footprint({ x: 0, y: 0, rot: held.pos.rot }, q.def, unit());
      const snapped = snapToWalls(planNow(), { x: Math.round(fx / grid) * grid, y: Math.round(fy / grid) * grid }, [w, d]);
      held.pos = { ...snapped, rot: held.pos.rot, flip: held.pos.flip };
      held.issue = ctx.showFurn(held.i, held.pos, held.i < 0 ? q : null);
      held.group.position.set((held.pos.x - held.orig.x) * (unit() / 100), 0, (held.pos.y - held.orig.y) * (unit() / 100));
      canvas.style.cursor = 'grabbing';
      grabCursor = true;
      setHint(
        [{ keys: ['Clic', 'F'], text: held.i < 0 ? 'colocar' : 'soltar' }, { keys: ['R'], text: 'girar' }, { keys: ['V'], text: 'voltear' }, { keys: ['Esc'], text: 'cancelar' }],
        held.msg || (held.issue ? ISSUES[held.issue] : ''),
      );
      return;
    }
    const i = aim();
    if (i !== aimed) { aimed = i; ctx.setHover(i, false); }
    const q = piece(i);
    canvas.style.cursor = q ? 'grab' : '';
    grabCursor = !!q;
    setHint(q ? [{ keys: ['Clic', 'F'], text: `coger ${q.def.name}` }, { keys: ['Supr'], text: 'quitar' }] : []);
  }

  /** Picks up the piece under the pointer: the scene is rebuilt without it and a loose copy follows the pointer. */
  function grab() {
    const q = piece(aimed);
    if (!q || held) return;
    const i = aimed, rot = quarter(q.it.rot) * 90, flip = !!q.it.flip, orig = { x: q.it.x, y: q.it.y };
    const group = carried(q.it, rot, flip); // built from the plan as it is, then the plan is rebuilt without the piece
    const bare = structuredClone(viewer.raw);
    bare.furniture![i].hidden = true;
    viewer.rebuild(bare);
    scene.add(group);
    held = { i, it: q.it, def: q.def, planId: viewer.planId, pos: { ...orig, rot, flip }, orig, group, issue: null, msg: '' };
    aimed = -1;
    ctx.setHover(-1, false);
    tick();
  }

  /** A piece from the catalog goes into the hand, ready to be put down where the pointer points. */
  function carryNew(def: CatalogItem) {
    if (!walking() || held) return;
    const [x, y] = floorPoint();
    const it: Placed = { type: 'catalog', item: def.id, x, y, rot: 0 };
    const group = carried(it, 0, false);
    held = { i: -1, it, def, planId: viewer.planId, pos: { x, y, rot: 0, flip: false }, orig: { x, y }, group, issue: null, msg: '' };
    aimed = -1;
    ctx.setHover(-1, false);
    tick();
  }

  function drop() {
    if (!held) return;
    if (held.issue) { // stays in hand: show why for a moment
      held.msg = `No se puede dejar ahí: ${ISSUES[held.issue]}`;
      const h = held;
      setTimeout(() => { h.msg = ''; }, 1500);
      return;
    }
    const { i, pos, group, it: it0 } = held;
    held = null;
    furnMark.visible = false;
    disposeGroup(group);
    ctx.walkCommit((next) => {
      const { flip, ...place } = pos; // `flip` is only written when it is on
      if (i < 0) (next.furniture ??= []).push({ ...it0, ...place, ...(flip ? { flip } : {}) }); // a new piece joins the plan
      else {
        const f = next.furniture![i] as Placed;
        delete f.hidden;
        Object.assign(f, place);
        if (flip) f.flip = true; else delete f.flip;
      }
    });
  }

  // With a mouse, a click on a piece picks it up (instead of starting to look around) and a click puts it down.
  canvas.addEventListener('pointerdown', (e) => {
    if (!walking() || e.pointerType !== 'mouse' || e.button !== 0) return;
    setPointer(e);
    if (held) { e.stopImmediatePropagation(); drop(); return; }
    aimed = aim();
    if (aimed >= 0) { e.stopImmediatePropagation(); grab(); }
  }, true);

  window.addEventListener('keydown', (e) => {
    if (!walking() || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'SELECT' || tag === 'INPUT') return;
    const k = e.key.toLowerCase();
    if (k === 'b' && !held) ctx.toggleCatalog();
    else if (k === 'escape' && !held && ctx.catalogOpen()) ctx.closeCatalog();
    else if (k === 'f') {
      e.preventDefault();
      if (held) drop();
      else grab();
    } else if (k === 'r' && held) {
      held.pos.rot = ((quarter(held.pos.rot) + 1) % 4) * 90;
      disposeGroup(held.group);
      held.group = carried(held.it, held.pos.rot, held.pos.flip);
      tick();
    } else if (k === 'v' && held) { // turned over, upside down
      held.pos.flip = !held.pos.flip;
      disposeGroup(held.group);
      held.group = carried(held.it, held.pos.rot, held.pos.flip);
      tick();
    } else if (k === 'escape' && held) release();
    else if ((k === 'delete' || k === 'backspace') && !held && aimed >= 0) {
      const i = aimed;
      aimed = -1;
      setHint([]);
      ctx.walkCommit((next) => next.furniture!.splice(i, 1));
    }
  });

  furnishBtn.onclick = () => { if (!held) ctx.toggleCatalog(); furnishBtn.blur(); };
  return { tick, release, carryNew };
}
