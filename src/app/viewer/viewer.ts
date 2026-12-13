// The viewer: owns the plan, the player state and the render loop. Drawing lives in rendering.ts, walking and the camera in player.ts.
import * as T from 'three';
import { ctx, scene, upper, exterior, furniture } from '../../engine/ctx';
import { initMaterials, initEnvironment } from '../../engine/materials';
import { createRenderer, RenderPipeline } from './rendering';
import { updateCamera, moveOutIfBlocked } from './player';
import { setScenery, showScenery, setSceneryNight } from './scenery';
import { buildScene } from '../../engine/loader';
import { optimizeStatic } from '../../engine/optimize';
import { touchLabels } from './touch';
import { allPlans, loadPlan, DEFAULT_PLAN } from '../../plans/index';
import { deleteFicha } from '../../plans/ficha';
import { PREFIX, store } from '../../plans/storage';
import { saveCustomPlan, deleteCustomPlan, isCustom, saveOverride, clearOverride, getOverride, hidePlan } from '../../plans/custom';
import { createHud } from '../ui/hud';
import { createMinimap } from '../ui/minimap';
import { createRoomLabels } from '../ui/labels';
import { lazyEditor } from '../editor/editorLoader';
import { attachInput } from './input';
import { setWindowMarks, showWindowMarks } from './windowMarks';
import type { Plan, PlanModule, RawPlan, Room } from '../../types';
import type { LoadedPlan, ViewerState } from '../../types/viewer';
import type { createLighting } from '../../engine/lighting';
import { $ } from '../ui/dom';

export class Viewer {
  plan!: Plan;
  plug: PlanModule = { actions: {} };
  lighting!: ReturnType<typeof createLighting>;
  pass!: (x: number, y: number) => boolean;
  roomAt!: (x: number, y: number) => number;
  rooms = new Map<number, Room>();
  planId = '';
  loaded!: LoadedPlan;
  /** The plan JSON being shown right now (the loaded one plus the edits of this session). */
  raw!: RawPlan;
  readonly renderer: T.WebGLRenderer;
  readonly camera: T.PerspectiveCamera;
  readonly scene: T.Scene;
  readonly keys = new Set<string>();
  /** Player / UI state. */
  readonly st: ViewerState = { x: 0, y: 0, yaw: 0, pitch: -0.07, aerial: false, night: false, lampsOn: false,
    currentRoom: 0, orbit: 0.45, dist: 18 };
  detailMeshes: T.Mesh[] = [];
  shadowsDirty = true;
  contextLost = false;
  detailChoice: string;
  readonly hud: ReturnType<typeof createHud>;
  readonly minimap: ReturnType<typeof createMinimap>;
  readonly labels: ReturnType<typeof createRoomLabels>;
  readonly editor: ReturnType<typeof lazyEditor>;
  private readonly pipeline: RenderPipeline;

  constructor() {
    this.renderer = createRenderer();
    this.camera = new T.PerspectiveCamera(65, 1, 0.045, 320);
    this.scene = scene;
    scene.background = new T.Color('#c7d7de');

    this.detailChoice = store.get(PREFIX + 'detail') ?? 'auto';

    this.hud = createHud(this);
    this.minimap = createMinimap($('map'), (x, y) => {
      const id = this.roomAt(x, y); // a tap on the enlarged map walks you to that room
      if (this.rooms.has(id)) this.go(id);
    });
    this.labels = createRoomLabels($('roomLabels'), this.camera);
    attachInput(this);
    this.editor = lazyEditor(this);
    this.pipeline = new RenderPipeline(this);
    new ResizeObserver(() => this.resize()).observe($('stage'));
  }

  async start() {
    const hud = this.hud;
    hud.setPlanList(allPlans());
    hud.detail = this.detailChoice;
    hud.showMessage('Preparando materiales de alta resolución…');
    await initMaterials(this.renderer, import.meta.env.BASE_URL);
    initEnvironment(this.renderer);
    await this.open(new URLSearchParams(location.search).get('plan') ?? DEFAULT_PLAN);
    this.renderer.setAnimationLoop((now) => this.#frame(now));
    this.editor.preload();
  }

  /** Builds (or rebuilds) a plan and puts the player in its start room. */
  async open(id: string) {
    this.hud.showMessage('Construyendo vivienda…');
    const loaded = await loadPlan(id);
    this.loaded = loaded;
    this.raw = loaded.raw;
    this.editor?.stop();
    this.#install(loaded.raw);
    const st = this.st;
    Object.assign(st, { aerial: false, night: false, lampsOn: false, orbit: 0.45, dist: this.plan.overview.distance });
    upper.visible = exterior.visible = true;
    this.hud.updateAerialButton();
    this.go(this.plan.startRoom);
    this.refreshLighting();
    this.hud.showMessage('');
    history.replaceState(null, '', `?plan=${loaded.id}`);
  }

  /** Stores a new (or imported) plan, lists it in the selector, opens it and goes straight into edit mode. */
  async createPlan(raw: RawPlan) {
    saveCustomPlan(raw);
    this.hud.setPlanList(allPlans());
    await this.open(raw.id);
    await this.editor.start();
  }

  /** Deletes the open plan (own plans) or hides it from the list (shipped plans), and opens another one. */
  async deletePlan() {
    if (isCustom(this.planId)) { deleteCustomPlan(this.planId); deleteFicha(this.planId); }
    else if (allPlans().length > 1) hidePlan(this.planId); // shipped plans are only hidden from the list
    else return;
    this.hud.setPlanList(allPlans());
    const rest = allPlans();
    await this.open((rest.find((p) => p.id === DEFAULT_PLAN) ?? rest[0]).id);
  }

  /** Keeps the user's own plans up to date while they are being edited. */
  persist(raw: RawPlan) {
    if (isCustom(this.planId)) saveCustomPlan(raw);
    else saveOverride(this.planId, raw);
    this.hud.updateDeleteButton(this.planId);
  }

  /** True when the open plan is a shipped one with saved edits. */
  hasSavedChanges() {
    return !isCustom(this.planId) && !!getOverride(this.planId);
  }

  /** Drops the saved edits of a shipped plan without reopening it (the scene already shows the original). */
  forgetChanges() {
    if (!isCustom(this.planId)) clearOverride(this.planId);
    this.hud.updateDeleteButton(this.planId);
  }

  /** Throws away the saved edits of a shipped plan and shows the original again. */
  async discardChanges() {
    clearOverride(this.planId);
    await this.open(this.planId);
  }

  /** Rebuilds the scene from an edited copy of the plan JSON, keeping camera, aerial view, day/night and empty-house state. */
  rebuild(raw: RawPlan) {
    this.raw = raw;
    this.#install(raw);
    upper.visible = exterior.visible = !this.st.aerial;
    this.hud.setRoomText((this.rooms.get(this.st.currentRoom) ?? this.rooms.get(this.plan.startRoom)) as Room);
    moveOutIfBlocked(this);
    this.refreshLighting();
  }

  /** Common part of opening and rebuilding: scene, collisions, UI lists. */
  #install(raw: RawPlan) {
    const detail = this.detailChoice === 'auto' ? undefined : (this.detailChoice as 'high' | 'low');
    const built = buildScene({ raw, module: this.loaded.module }, { detail, changed: () => this.changed() });
    Object.assign(this, built);
    this.detailMeshes = optimizeStatic().detail;
    this.rooms = new Map(this.plan.rooms.map((r) => [r.id, r]));
    this.planId = this.loaded.id;
    furniture.visible = !ctx.empty;
    this.hud.setPlan(this.plan, this.plug, this.loaded.id);
    this.hud.updateEmptyButton(ctx.empty);
    this.minimap.setPlan(this.plan);
    this.labels.setPlan(this.plan);
    setWindowMarks(this.plan, this.st.aerial);
    setScenery(this.plan, this.loaded.id, !this.st.aerial, this.st.night);
    this.applyQuality();
    this.shadowsDirty = true;
  }

  go(id: number) {
    const st = this.st, room = this.rooms.get(id) as Room;
    st.currentRoom = id;
    ({ x: st.x, y: st.y, yaw: st.yaw } = room.spawn);
    st.pitch = -0.07;
    if (st.aerial) this.toggleAerial();
    this.hud.setRoomText(room);
    touchLabels(st.aerial);
    this.hud.updateActions();
    this.minimap.invalidate();
  }

  toggleAerial() {
    const st = this.st;
    st.aerial = !st.aerial;
    if (!st.aerial) this.editor.stop();
    upper.visible = exterior.visible = !st.aerial;
    showWindowMarks(st.aerial);
    showScenery(!st.aerial);
    this.hud.updateAerialButton();
    this.hud.setRoomText(this.rooms.get(st.currentRoom) as Room);
    touchLabels(st.aerial);
    this.hud.updateActions();
    this.shadowsDirty = true; // the roof casts shadows only in first person
  }

  /** Empties the flat (hides all furniture and its collisions) or puts everything back. */
  setEmpty(on: boolean) {
    ctx.empty = on;
    furniture.visible = !on;
    this.hud.updateEmptyButton(on);
    this.changed();
  }

  /** Something that moves collision boxes or changes what is drawn has been toggled. */
  changed() {
    moveOutIfBlocked(this);
    this.hud.updateActions();
    this.minimap.invalidate();
    this.shadowsDirty = true;
  }

  refreshLighting() {
    this.lighting.update(this.st.night, this.st.lampsOn);
    setSceneryNight(this.st.night);
    this.hud.updateLightingLabels();
    this.shadowsDirty = true;
  }

  async setDetail(choice: string) {
    this.detailChoice = choice;
    store.set(PREFIX + 'detail', choice);
    await this.open(this.planId);
  }

  applyQuality() { this.pipeline.applyQuality(); }

  resize() { this.pipeline.resize(); }

  #prev = performance.now();

  #frame(now: number) {
    const dt = Math.min(0.05, (now - this.#prev) / 1000);
    this.pipeline.adaptResolution(now);
    this.#prev = now;
    updateCamera(this, dt);
    this.editor.tick(); // first-person furniture grab follows the camera of this frame
    if (this.contextLost) return;
    this.pipeline.render(now);
    this.minimap.draw(this.st, this.plug);
    this.labels.update(this.st.aerial);
  }
}
