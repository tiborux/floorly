// The viewer: renderer, camera, player state and render loop. A plan can be (re)opened at any time.
import * as T from 'three';
import { ctx, scene, upper, exterior, furniture, S, P } from '../../engine/ctx';
import { initMaterials, initEnvironment } from '../../engine/materials';
import { createPost } from './post';
import { AdaptiveResolution } from './resolution';
import { setScenery, showScenery, setSceneryNight } from './scenery';
import { setMirrors, syncMirrors, dirtyMirrors } from './mirrors';
import { buildScene } from '../../engine/loader';
import { optimizeStatic, cullDetail } from '../../engine/optimize';
import { touchInput, touchLabels } from '../../engine/touch';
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

const clamp = T.MathUtils.clamp;
const DETAIL_RADIUS = 7; // metres: small details farther than this are not drawn in first person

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

  constructor() {
    this.renderer = new T.WebGLRenderer({ antialias: true });
    const r = this.renderer;
    r.setPixelRatio(Math.min(devicePixelRatio, 1.25));
    Object.assign(r.domElement.style, { position: 'absolute', inset: '0', zIndex: '1' });
    r.shadowMap.enabled = true;
    r.shadowMap.autoUpdate = false; // the room is static: shadows are recomputed only when something changes
    r.shadowMap.type = T.PCFSoftShadowMap;
    r.toneMapping = T.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.92;
    r.outputColorSpace = T.SRGBColorSpace;
    document.getElementById('stage')!.prepend(r.domElement);
    this.camera = new T.PerspectiveCamera(65, 1, 0.045, 320);
    this.scene = scene;
    scene.background = new T.Color('#c7d7de');

    this.detailChoice = store.get(PREFIX + 'detail') ?? 'auto';

    this.hud = createHud(this);
    this.minimap = createMinimap(document.getElementById('map') as HTMLCanvasElement, (x, y) => {
      const id = this.roomAt(x, y); // a tap on the enlarged map walks you to that room
      if (this.rooms.has(id)) this.go(id);
    });
    this.labels = createRoomLabels(document.getElementById('roomLabels')!, this.camera);
    attachInput(this);
    this.editor = lazyEditor(this);
    this.#watchContext();
    new ResizeObserver(() => this.resize()).observe(document.getElementById('stage')!);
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
    this.#moveOutIfBlocked();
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
    this.#moveOutIfBlocked();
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

  #appliedHigh: boolean | null = null;

  applyQuality() {
    const high = this.hud.quality === 'high', r = this.renderer;
    // a plain rebuild (an edit in the editor) keeps what the controller learned; only a quality change starts over
    const max = Math.min(window.devicePixelRatio || 1, high ? 2 : 1.25);
    if (this.#appliedHigh !== high) { this.#appliedHigh = high; this.#res.reset(max, performance.now()); }
    r.setPixelRatio(this.#res.ratio);
    const size = Math.min(r.capabilities.maxTextureSize, high ? 4096 : 2048), sun = this.lighting.sun;
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      sun.shadow.mapSize.set(size, size);
    }
    this.shadowsDirty = true;
    this.#syncPost(high);
    setMirrors(high).catch((e) => console.error('mirrors unavailable', e));
    this.resize();
    this.hud.setStats('Materiales HD · ' + (high ? 'sombras altas' : 'modo compatible'));
  }

  #post: Awaited<ReturnType<typeof createPost>> | null = null;
  #postBusy = false;

  /** Turns the AO + bloom pipeline on for high quality and off (freeing its buffers) otherwise. */
  async #syncPost(high: boolean) {
    if (!high) {
      this.#post?.dispose();
      this.#post = null;
      return;
    }
    if (this.#post || this.#postBusy) return;
    this.#postBusy = true;
    try {
      const post = await createPost(this.renderer, scene, this.camera);
      if (this.hud.quality === 'high') {
        this.#post = post;
        this.resize();
        this.shadowsDirty = true;
      } else post.dispose();
    } catch (e) {
      console.error('post-processing unavailable', e);
    } finally {
      this.#postBusy = false;
    }
  }

  resize() {
    const stage = document.getElementById('stage')!;
    const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
    this.renderer.setSize(w, h, false);
    this.#post?.resize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  #watchContext() {
    const canvas = this.renderer.domElement;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.contextLost = true;
      this.hud.showMessage('Se ha perdido el contexto gráfico. Recarga la página para recuperar el visor.', true);
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.contextLost = false;
      this.hud.showMessage('');
      this.shadowsDirty = true;
      this.resize();
    });
  }

  #syncActualRoom() {
    const st = this.st;
    if (st.aerial) return;
    const id = this.roomAt(st.x, st.y);
    if (id !== st.currentRoom) {
      st.currentRoom = id;
      this.hud.setRoomText(this.rooms.get(id) as Room);
      this.hud.updateActions();
    }
  }

  #moveOutIfBlocked() {
    const st = this.st;
    if (st.aerial || this.pass(st.x, st.y)) return;
    const u = 1.9 / this.plan.unitCm;
    for (let r = 5 * u; r <= 85 * u; r += 5 * u)
      for (let i = 0; i < 32; i++) {
        const a = (i * Math.PI) / 16, nx = st.x + r * Math.cos(a), ny = st.y + r * Math.sin(a);
        if (this.roomAt(nx, ny) === st.currentRoom && this.pass(nx, ny)) {
          st.x = nx;
          st.y = ny;
          return;
        }
      }
  }

  #updateCamera(dt: number) {
    const { st, keys, camera, plan } = this;
    if (st.aerial) {
      const { min, max } = plan.overview, [cx, cy] = plan.overview.center.map((v) => v * S);
      st.orbit += (-touchInput.move.x + touchInput.look.x) * dt * 1.35;
      st.dist = clamp(st.dist + (touchInput.move.y + touchInput.look.y) * dt * 6, min, max);
      if (keys.has('a') || keys.has('q')) st.orbit += dt;
      if (keys.has('d') || keys.has('e')) st.orbit -= dt;
      if (keys.has('w')) st.dist = Math.max(min, st.dist - dt * 6);
      if (keys.has('s')) st.dist = Math.min(max, st.dist + dt * 6);
      camera.position.set(cx + Math.sin(st.orbit) * st.dist * 0.45, st.dist * 0.92, cy + Math.cos(st.orbit) * st.dist * 0.45);
      camera.lookAt(cx, 0.15, cy);
      return;
    }
    const u = 1.9 / plan.unitCm; // speed was tuned in original 1.9 cm units
    st.yaw -= touchInput.look.x * dt * 1.85;
    st.pitch = clamp(st.pitch - touchInput.look.y * dt * 1.25, -1.1, 1.1);
    if (keys.has('q') || keys.has('arrowleft')) st.yaw += dt * 1.65;
    if (keys.has('e') || keys.has('arrowright')) st.yaw -= dt * 1.65;
    const f = (keys.has('w') || keys.has('arrowup') ? 1 : 0) - (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - touchInput.move.y;
    const r = (keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0) + touchInput.move.x;
    const v = (65 * u * dt) / Math.max(1, Math.hypot(f, r));
    const dx = (Math.sin(st.yaw) * f - Math.cos(st.yaw) * r) * v, dy = (Math.cos(st.yaw) * f + Math.sin(st.yaw) * r) * v;
    if (this.pass(st.x + dx, st.y)) st.x += dx;
    if (this.pass(st.x, st.y + dy)) st.y += dy;
    this.#syncActualRoom();
    camera.position.copy(P(st.x, st.y, 1.65));
    camera.lookAt(camera.position.clone().add(new T.Vector3(Math.sin(st.yaw) * Math.cos(st.pitch), Math.sin(st.pitch), Math.cos(st.yaw) * Math.cos(st.pitch))));
  }

  #prev = performance.now();
  #lastStats = 0;
  #lastCull = 0;
  #res = new AdaptiveResolution();

  #frame(now: number) {
    const dt = Math.min(0.05, (now - this.#prev) / 1000);
    const ratio = this.#res.tick(now, document.hidden);
    if (ratio != null) {
      this.renderer.setPixelRatio(ratio);
      this.resize();
      this.shadowsDirty = true;
    }
    this.#prev = now;
    this.#updateCamera(dt);
    this.editor.tick(); // first-person furniture grab follows the camera of this frame
    if (this.contextLost) return;
    const r = this.renderer;
    try {
      const radius = this.st.aerial ? Infinity : DETAIL_RADIUS;
      if (this.shadowsDirty) {
        // shadows are baked with every small detail visible, then distance culling resumes
        cullDetail(this.detailMeshes, this.camera.position, Infinity);
        r.shadowMap.needsUpdate = true;
      } else if (now - this.#lastCull > 200) {
        cullDetail(this.detailMeshes, this.camera.position, radius);
        this.#lastCull = now;
      }
      r.setRenderTarget(null);
      r.setScissorTest(false);
      if (this.shadowsDirty) dirtyMirrors();
      syncMirrors(!this.st.aerial, this.camera.position);
      if (this.#post) this.#post.render();
      else r.render(scene, this.camera);
      if (this.shadowsDirty) {
        this.shadowsDirty = false;
        cullDetail(this.detailMeshes, this.camera.position, radius);
      }
      if (now - this.#lastStats > 1500) {
        this.#lastStats = now;
        const high = this.hud.quality === 'high';
        this.hud.setStats(`${high ? 'Alta' : 'Normal'} · ${r.info.render.triangles.toLocaleString('es-ES')} triángulos · ${r.info.render.calls} llamadas/frame`);
      }
    } catch (e) {
      this.hud.showMessage('Error de renderizado: ' + ((e as Error).message || e), true);
      console.error(e);
    }
    this.minimap.draw(this.st, this.plug);
    this.labels.update(this.st.aerial);
  }
}
