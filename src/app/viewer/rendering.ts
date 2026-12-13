// Everything that draws a frame: the WebGL renderer, quality settings (shadow size, pixel ratio, post-processing,
// mirrors), the adaptive resolution controller, context loss, and the per-frame render itself.
import * as T from 'three';
import { scene } from '../../engine/ctx';
import { cullDetail } from '../../engine/optimize';
import { $ } from '../ui/dom';
import { createPost } from './post';
import { AdaptiveResolution } from './resolution';
import { setMirrors, syncMirrors, dirtyMirrors } from './mirrors';
import { GlassOverlay } from './glass';
import type { Viewer } from './viewer';

const DETAIL_RADIUS = 7; // metres: small details farther than this are not drawn in first person

export function createRenderer() {
  const r = new T.WebGLRenderer({ antialias: true });
  r.setPixelRatio(Math.min(devicePixelRatio, 1.25));
  Object.assign(r.domElement.style, { position: 'absolute', inset: '0', zIndex: '1' });
  r.shadowMap.enabled = true;
  r.shadowMap.autoUpdate = false; // the room is static: shadows are recomputed only when something changes
  r.shadowMap.type = T.PCFSoftShadowMap;
  r.toneMapping = T.ACESFilmicToneMapping;
  r.toneMappingExposure = 0.92;
  r.outputColorSpace = T.SRGBColorSpace;
  $('stage').prepend(r.domElement);
  return r;
}

export class RenderPipeline {
  #appliedHigh: boolean | null = null;
  #post: Awaited<ReturnType<typeof createPost>> | null = null;
  #postBusy = false;
  #res = new AdaptiveResolution();
  #lastStats = 0;
  #lastCull = 0;
  /** The liquid glass over the pills (null while it is switched off). */
  #glass: GlassOverlay | null = null;

  constructor(private readonly v: Viewer) {
    this.#watchContext();
  }

  applyQuality() {
    const { v } = this, r = v.renderer;
    const high = v.hud.quality === 'high';
    // a plain rebuild (an edit in the editor) keeps what the controller learned; only a quality change starts over
    const max = Math.min(window.devicePixelRatio || 1, high ? 2 : 1.25);
    if (this.#appliedHigh !== high) { this.#appliedHigh = high; this.#res.reset(max, performance.now()); }
    r.setPixelRatio(this.#res.ratio);
    const size = Math.min(r.capabilities.maxTextureSize, high ? 4096 : 2048), sun = v.lighting.sun;
    if (sun.shadow.mapSize.x !== size) {
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      sun.shadow.mapSize.set(size, size);
    }
    v.shadowsDirty = true;
    this.#syncPost(high);
    this.#syncGlass();
    setMirrors(high).catch((e) => console.error('mirrors unavailable', e));
    this.resize();
    v.hud.setStats('Materiales HD · ' + (high ? 'sombras altas' : 'modo compatible'));
  }

  /** Creates or frees the liquid glass overlay to match the setting; while it runs the pills' CSS surface steps aside. */
  #syncGlass() {
    const want = this.v.hud.glass;
    if (want && !this.#glass) {
      this.#glass = new GlassOverlay(this.v.renderer);
      document.body.classList.add('glass-on');
    } else if (!want && this.#glass) {
      this.#dropGlass();
    }
  }

  #dropGlass() {
    this.#glass?.dispose();
    this.#glass = null;
    document.body.classList.remove('glass-on');
  }

  /** Turns the AO + bloom pipeline on for high quality and off (freeing its buffers) otherwise. */
  async #syncPost(high: boolean) {
    const { v } = this;
    if (!high) {
      this.#post?.dispose();
      this.#post = null;
      return;
    }
    if (this.#post || this.#postBusy) return;
    this.#postBusy = true;
    try {
      const post = await createPost(v.renderer, scene, v.camera);
      if (v.hud.quality === 'high') {
        this.#post = post;
        this.resize();
        v.shadowsDirty = true;
      } else post.dispose();
    } catch (e) {
      console.error('post-processing unavailable', e);
    } finally {
      this.#postBusy = false;
    }
  }

  resize() {
    const { v } = this;
    const stage = $('stage');
    const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
    v.renderer.setSize(w, h, false);
    this.#post?.resize(w, h);
    v.camera.aspect = w / h;
    v.camera.updateProjectionMatrix();
  }

  #watchContext() {
    const { v } = this;
    const canvas = v.renderer.domElement;
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      v.contextLost = true;
      v.hud.showMessage('Se ha perdido el contexto gráfico. Recarga la página para recuperar el visor.', true);
    });
    canvas.addEventListener('webglcontextrestored', () => {
      v.contextLost = false;
      v.hud.showMessage('');
      v.shadowsDirty = true;
      this.resize();
    });
  }

  /** Lets the adaptive resolution controller lower or raise the pixel ratio when frames run slow or fast. */
  adaptResolution(now: number) {
    const ratio = this.#res.tick(now, document.hidden);
    if (ratio != null) {
      this.v.renderer.setPixelRatio(ratio);
      this.resize();
      this.v.shadowsDirty = true;
    }
  }

  /** The glass is decoration: if it fails the pills simply go back to their CSS look. */
  #paintGlass() {
    try {
      this.#glass?.render();
    } catch (e) {
      console.error('liquid glass unavailable', e);
      this.#dropGlass();
    }
  }

  /** Draws one frame (small details are culled by distance; shadows are baked only when something changed). */
  render(now: number) {
    const { v } = this, r = v.renderer;
    try {
      const radius = v.st.aerial ? Infinity : DETAIL_RADIUS;
      if (v.shadowsDirty) {
        // shadows are baked with every small detail visible, then distance culling resumes
        cullDetail(v.detailMeshes, v.camera.position, Infinity);
        r.shadowMap.needsUpdate = true;
      } else if (now - this.#lastCull > 200) {
        cullDetail(v.detailMeshes, v.camera.position, radius);
        this.#lastCull = now;
      }
      r.setRenderTarget(null);
      r.setScissorTest(false);
      if (v.shadowsDirty) dirtyMirrors();
      syncMirrors(!v.st.aerial, v.camera.position);
      if (this.#post) this.#post.render();
      else r.render(scene, v.camera);
      if (v.shadowsDirty) {
        v.shadowsDirty = false;
        cullDetail(v.detailMeshes, v.camera.position, radius);
      }
      if (now - this.#lastStats > 1500) {
        this.#lastStats = now;
        const high = v.hud.quality === 'high';
        v.hud.setStats(`${high ? 'Alta' : 'Normal'} · ${r.info.render.triangles.toLocaleString('es-ES')} triángulos · ${r.info.render.calls} llamadas/frame`);
      }
      this.#paintGlass();
    } catch (e) {
      v.hud.showMessage('Error de renderizado: ' + ((e as Error).message || e), true);
      console.error(e);
    }
  }
}
