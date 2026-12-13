// The state every editor tool shares, and what changes it as a whole: the plan being edited, its undo history and the
// selection. Tools (walls, furniture) read and write it, and call back into each other through `tools`.
import * as T from 'three';
import type { Point, RawPlan } from '../../types';
import type { PlacementIssue } from '../../types/editor';
import type { Viewer } from '../viewer/viewer';
import { scene } from '../../engine/ctx';
import { $ } from '../ui/dom';
import type { createOverlays } from './overlays';
import type { WallTool } from './wallTool';
import type { FurnitureTool } from './furnitureTool';

export type Overlays = ReturnType<typeof createOverlays>;

/** A catalog piece being dragged in the aerial view. */
export interface FurnDrag {
  start: Point;
  at: Point;
  pos: { x: number; y: number };
  issue: PlacementIssue | null;
}

export class EditSession {
  readonly canvas: HTMLCanvasElement;
  readonly info = $('editInfo');
  readonly ray = new T.Raycaster();
  readonly plane = new T.Plane(new T.Vector3(0, 1, 0), -0.2);
  readonly hit = new T.Vector3();

  /** The editor is open (aerial view). */
  active = false;
  /** The plan JSON being edited. `viewer.raw` does not exist yet when the editor is created, hence null until `start()`; read it through `edited()`. */
  work: RawPlan | null = null;
  /** Earlier states of the plan, as JSON, for undo. */
  history: string[] = [];
  /** Selected wall (-1 = none) and the drag in progress. */
  selected = -1;
  drag: { start: Point; offCm: number } | null = null;
  /** Index in the working plan's furniture of the selected catalog piece (-1 = none), the one under the pointer, and the drag in progress. */
  fsel = -1;
  hovered = -1;
  fdrag: FurnDrag | null = null;
  /** Demolition tool: hovering a wall marks it red, a click tears it down. */
  demolish = false;
  /** Wall-drawing tool: `start` is the first corner once it has been placed. */
  adding: { on: boolean; start: Point | null; end: Point | null; down: number } = { on: false, start: null, end: null, down: 0 };

  /** The tools and the info panel, set once by `createEditor`. */
  tools!: { walls: WallTool; furniture: FurnitureTool };
  describe!: () => void;

  constructor(readonly viewer: Viewer, readonly overlays: Overlays) {
    this.canvas = viewer.renderer.domElement;
  }

  edited = (): RawPlan => this.work!;
  /** The plan as it stands: the working copy while editing, the live one when just walking around. */
  planNow = () => (this.active ? this.edited() : this.viewer.raw);
  /** Plan units → cm. */
  unit = () => this.planNow()?.unitCm ?? 1;

  /** Pointer → plan coordinates (on the wall-top plane). */
  toPlan(e: PointerEvent): Point | null {
    const r = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new T.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.viewer.camera);
    if (!this.ray.ray.intersectPlane(this.plane, this.hit)) return null;
    const S = this.unit() / 100;
    return [this.hit.x / S, this.hit.z / S];
  }

  /** Rebuilds the scene; `clearScene()` drops every non-root child, so the overlays are put back afterwards. */
  rebuild() {
    const { highlight, marker, furnMark, hoverMark } = this.overlays;
    this.viewer.rebuild(this.edited());
    this.viewer.persist(this.edited()); // plans created by the user are saved as they are edited
    if (!highlight.parent) scene.add(highlight);
    if (!marker.parent) scene.add(marker);
    if (!furnMark.parent) scene.add(furnMark);
    if (!hoverMark.parent) scene.add(hoverMark);
    hoverMark.visible = false; // indexes may have changed
    this.hovered = -1;
  }

  refreshButtons() {
    $('editUndo').disabled = this.history.length === 0;
    $('editReset').disabled = this.history.length === 0 && !this.viewer.hasSavedChanges();
  }

  /** Commits `next` as the working plan and rebuilds the scene. */
  commit(next: RawPlan, keepSelection = false) {
    this.history.push(JSON.stringify(this.edited()));
    this.work = next;
    if (!keepSelection) { this.selected = -1; this.fsel = -1; }
    this.rebuild();
    this.tools.walls.showHighlight();
    this.describe();
    this.refreshButtons();
  }

  undo() {
    this.adding.start = this.adding.end = null;
    const prev = this.history.pop();
    if (!prev) return;
    this.work = JSON.parse(prev);
    this.selected = -1;
    this.fsel = this.tools.furniture.piece(this.fsel) ? this.fsel : -1;
    this.rebuild();
    this.tools.walls.showHighlight();
    this.describe();
    this.refreshButtons();
  }
}
