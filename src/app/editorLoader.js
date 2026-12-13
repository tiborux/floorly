// @ts-check
// The editor (walls, catalog, first-person furniture grab) is only needed once someone edits or moves furniture, so its code
// loads as a separate chunk after the viewer has painted. Until it arrives every call is a harmless no-op.

/** @param {import('./viewer.js').Viewer} viewer */
export function lazyEditor(viewer) {
  /** @type {ReturnType<typeof import('./editor.js').createEditor> | null} */ let real = null;
  /** @type {Promise<ReturnType<typeof import('./editor.js').createEditor>> | null} */ let loading = null;
  const load = () => (loading ??= import('./editor.js').then((m) => (real = m.createEditor(viewer))));
  return {
    get active() { return real?.active ?? false; },
    tick() { real?.tick(); },
    stop() { real?.stop(); },
    async start() { (await load()).start(); },
    async toggle() { (await load()).toggle(); },
    /** Starts loading in the background (when the browser is idle). */
    preload() {
      const go = () => load().catch((e) => console.error('editor unavailable', e));
      if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 4000 });
      else setTimeout(go, 1500);
    },
  };
}
