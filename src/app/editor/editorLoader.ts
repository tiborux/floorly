// The editor (walls, catalog, first-person furniture grab) is only needed once someone edits or moves furniture, so its code
// loads as a separate chunk after the viewer has painted. Until it arrives every call is a harmless no-op.
import type { Viewer } from '../viewer/viewer';
import type { createEditor } from './editor';

export function lazyEditor(viewer: Viewer) {
  let real: ReturnType<typeof createEditor> | null = null;
  let loading: Promise<ReturnType<typeof createEditor>> | null = null;
  const load = () => (loading ??= import('./editor').then((m) => (real = m.createEditor(viewer))));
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
